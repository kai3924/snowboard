import { Vector3, MathUtils } from 'three';
import { ground, pisteCenter } from './snow.js';
import { parkRise } from './park.js';

const { clamp, lerp, degToRad } = MathUtils;
const response = (rate, dt) => 1 - Math.exp(-rate * dt);
const gravity = 9.81;
const bailDuration = 1.55;

// Central differences keep the stance and gravity coupled to the actual piste,
// including its rollers and banked shoulders.
function slopeAt(x, z, heading) {
  const dx = Math.sin(heading) * 0.44;
  const dz = -Math.cos(heading) * 0.44;
  return Math.atan2(ground(x - dx, z - dz) - ground(x + dx, z + dz), 0.88);
}

export function createMotion(camera) {
  const state = {};
  const eye = new Vector3();
  const target = new Vector3();
  const focus = new Vector3();
  let trackHeading, powderWeight, brakeAmount, fallTime, brakeSide, verticalSpeed, surfaceSpeed;
  let firstPerson = false;
  let orbitYaw, orbitPitch, lookIdle, cameraYaw, lastMode, cameraTime;

  function placeOnPiste(z, speed) {
    const x = pisteCenter(z);
    trackHeading = Math.atan2(pisteCenter(z - 2) - pisteCenter(z + 2), 4);
    powderWeight = brakeAmount = fallTime = verticalSpeed = surfaceSpeed = 0;
    brakeSide = 1;
    Object.assign(state, {
      x, z, y: ground(x, z), speed, heading: trackHeading, travelHeading: trackHeading,
      pitch: slopeAt(x, z, trackHeading), roll: -slopeAt(x, z, trackHeading + Math.PI / 2),
      edge: 0, turnLean: 0, slip: 0, brake: 0, bump: 0,
      crash: 0, powder: false, riding: true, airborne: false, onFeature: false, landing: 0,
    });
  }

  function reset(startSpeed = 0) {
    state.time = state.distance = 0;
    placeOnPiste(0, startSpeed);
    orbitYaw = orbitPitch = cameraTime = 0;
    cameraYaw = trackHeading * 0.76;
    lookIdle = 4;
    lastMode = '';
  }
  reset();

  function step(dt, turn, brake, collides) {
    state.time += dt;
    if (fallTime > 0) {
      fallTime += dt;
      state.crash = Math.min(1, fallTime / bailDuration);
      state.speed *= Math.exp(-5.2 * dt);
      if (fallTime >= bailDuration) {
        placeOnPiste(state.z + 1.5, 5);
        // A hard cut on recovery prevents sweeping the camera through the forest.
        lastMode = '';
        cameraYaw = trackHeading * 0.76;
        orbitYaw = orbitPitch = 0;
      }
      return;
    }
    if (!state.riding) return;

    const lateral = Math.abs(state.x - pisteCenter(state.z));
    // Soft transition at the shoulder keeps a short excursion into fresh snow rideable.
    const margin = clamp((lateral - 14) / 2.8, 0, 1);
    powderWeight = margin * margin * (3 - 2 * margin);
    state.powder = powderWeight > 0.45;

    brakeAmount = lerp(brakeAmount, brake ? 1 : 0, response(brake ? 5.8 : 3.7, dt));
    state.brake = brakeAmount;
    state.edge = lerp(state.edge, turn, response(turn === 0 ? 4.6 : 3.9, dt));
    if (Math.abs(state.edge) > 0.15) brakeSide = Math.sign(state.edge);

    const edge = Math.abs(state.edge);
    const speed = state.speed;
    // Sidecut sets the requested turn. Above the snow's grip limit the board
    // yaws farther than its actual trajectory and sheds speed across the fall line.
    const radius = 10.5 + 0.34 * speed;
    const requestedG = (speed * speed / radius) * Math.pow(edge, 1.22);
    const grip = 14.5 - 3.5 * powderWeight;
    const skid = clamp((requestedG - grip) / 16, 0, 1);
    const lateralAccel = Math.min(requestedG, grip) * Math.sign(state.edge);
    const yawRate = lateralAccel / Math.max(2.5, speed) * (1 - 0.48 * brakeAmount);
    const rightSlope = slopeAt(state.x, state.z, trackHeading + Math.PI / 2);
    const fallLine = gravity * Math.sin(rightSlope) / Math.max(speed, 4)
      - 0.28 * Math.sin(trackHeading) * (1 - edge);
    if (!state.airborne) trackHeading = clamp(trackHeading + (yawRate + fallLine) * dt, -1.32, 1.32);
    state.travelHeading = trackHeading;
    state.slip = lerp(state.slip, skid * state.edge + brakeSide * brakeAmount * 0.92,
      response(5.2, dt));
    state.turnLean = lerp(state.turnLean, Math.atan2(lateralAccel, gravity) * 0.86,
      response(4.6, dt));
    state.heading = trackHeading + state.slip * 0.72 * clamp(speed / 3, 0, 1);

    const pitch = slopeAt(state.x, state.z, trackHeading);
    const drag = (0.0022 + 0.006 * powderWeight) * speed * speed;
    const baseFriction = 0.10 + 0.60 * powderWeight;
    const carveFriction = edge * edge * speed * 0.055 + skid * speed * 0.074;
    const skidBrake = brakeAmount * (7.3 + speed * 0.14);
    const acceleration = state.airborne ? -0.002 * speed * speed
      : 1.62 * gravity * Math.sin(pitch) - drag - baseFriction - carveFriction - skidBrake;
    state.speed = clamp(speed + acceleration * dt, 0, 38);

    const path = (state.speed + speed) * 0.5 * dt;
    const planar = state.airborne ? path : path * Math.cos(pitch);
    state.x += planar * Math.sin(trackHeading);
    state.z -= planar * Math.cos(trackHeading);
    const rise = parkRise(state.x, state.z);
    const surface = ground(state.x, state.z) + rise;
    state.landing = Math.max(0, state.landing - dt);
    if (!state.airborne && state.onFeature && state.y - surface > Math.max(0.12, speed * dt * 0.40)) {
      state.airborne = true;
      verticalSpeed = clamp(surfaceSpeed, -4, 9);
    }
    if (state.airborne) {
      verticalSpeed -= gravity * dt;
      state.y += verticalSpeed * dt;
      if (state.y <= surface) {
        state.airborne = false;
        if (verticalSpeed < -1.5) state.landing = 0.28;
        state.y = surface;
        surfaceSpeed = 0;
      }
    } else {
      surfaceSpeed = clamp((surface - state.y) / dt, -12, 12);
      state.y = surface;
    }
    state.onFeature = !state.airborne && rise > 0.04;
    state.distance += path;

    const boardPitch = state.airborne ? -Math.atan2(verticalSpeed, Math.max(4,speed)) * 0.63
      : state.onFeature && Math.abs(surfaceSpeed) < speed * 0.8
        ? -Math.atan2(surfaceSpeed, Math.max(4,speed))
        : slopeAt(state.x, state.z, state.heading);
    state.bump = lerp(state.bump, clamp((boardPitch - state.pitch) * 3.2, -0.18, 0.18),
      response(6, dt));
    state.pitch = lerp(state.pitch, boardPitch, response(13, dt));
    state.roll = lerp(state.roll, -slopeAt(state.x, state.z, state.heading + Math.PI / 2),
      response(10, dt));

    if ((!state.airborne || state.y - surface < 1) && collides?.(state.x, state.z)) {
      fallTime = 0.0001;
      state.crash = fallTime / bailDuration;
      state.riding = false;
    }
  }

  function update(dt, input = {}, collides) {
    const elapsed = clamp(dt, 0, 0.15);
    if (!elapsed) return;
    const turn = clamp(Number(input.turn) || 0, -1, 1);
    const count = Math.ceil(elapsed * 90);
    const interval = elapsed / count;
    for (let i = 0; i < count; i++) step(interval, turn, !!input.brake, collides);
  }

  function look(dx, dy) {
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
    orbitYaw = clamp(orbitYaw + dx * 0.0032, -1.66, 1.66);
    orbitPitch = firstPerson
      ? clamp(orbitPitch - dy * 0.0024, -0.88, 0.78)
      : clamp(orbitPitch + dy * 0.0024, -0.19, 0.52);
    lookIdle = 0;
  }

  function toggleCamera() {
    firstPerson = !firstPerson;
    lastMode = '';
    cameraYaw = trackHeading;
    orbitYaw = orbitPitch = 0;
    return firstPerson;
  }

  function updateCamera(dt, mode = 'playing') {
    const tick = clamp(dt, 0, 0.15);
    if (mode === 'paused' && lastMode) return;
    cameraTime += tick;
    const s = state;
    let fov;
    if (mode === 'title') {
      const yaw = 0.51 + Math.sin(cameraTime * 0.12) * 0.065;
      const aspect = clamp(camera.aspect || 1.7, 0.4, 3);
      const distance = aspect < 1 ? 4.6 : 3.8;
      eye.set(s.x + Math.sin(yaw) * distance, 0, s.z + Math.cos(yaw) * distance);
      eye.y = ground(eye.x, eye.z) + 1.05;
      fov = 50;
      // Shift the optical axis far enough that the title column keeps clear of the rider.
      const widthFraction = aspect < 1 ? 0.61 : 0.71;
      const offset = Math.atan((widthFraction * 2 - 1) * Math.tan(degToRad(fov * 0.5)) * aspect);
      const aimYaw = yaw + offset;
      target.set(eye.x - Math.sin(aimYaw) * distance, s.y + 1.08,
        eye.z - Math.cos(aimYaw) * distance);
    } else {
      lookIdle += tick;
      if (lookIdle > (firstPerson ? 2.5 : 1.05)) {
        const center = response(firstPerson ? 1.6 : 2.35, tick);
        orbitYaw = lerp(orbitYaw, 0, center);
        orbitPitch = lerp(orbitPitch, 0, center);
      }
      cameraYaw = lerp(cameraYaw, trackHeading * (firstPerson ? 0.95 : 0.76),
        response(firstPerson ? 7 : 3.7, tick));
      const yaw = cameraYaw + orbitYaw;
      const pace = clamp(s.speed / 34, 0, 1);
      const dx = Math.sin(yaw), dz = -Math.cos(yaw);
      if (firstPerson) {
        // Keep the rider's viewpoint attached to the stance at every speed.
        const forward = 0.19;
        const toeside = 0.33;
        eye.set(s.x + Math.sin(s.heading) * forward + Math.cos(s.heading) * toeside,
          s.y + 1.42 - pace * 0.08 - s.landing * 0.20 - (s.crash ? 0.35 : 0),
          s.z - Math.cos(s.heading) * forward + Math.sin(s.heading) * toeside);
        const aimPitch = clamp(-0.68 + orbitPitch - s.pitch * 0.23, -1.45, 0.30);
        target.set(eye.x + dx * 14, eye.y + Math.tan(aimPitch) * 14, eye.z + dz * 14);
        fov = 86 + pace * 4;
      } else {
        const reach = 3.65 + pace * 0.65 + (s.crash ? 0.32 : 0);
        eye.set(s.x - dx * reach, 0, s.z - dz * reach);
        const vibration = Math.pow(pace, 3);
        const rumble = Math.sin(s.time * 35.2) + 0.36 * Math.sin(s.time * 52.7);
        eye.y = ground(eye.x, eye.z) + 1.15 + pace * 0.23 + Math.sin(orbitPitch) * reach
          + vibration * rumble * 0.009;
        eye.y = Math.max(eye.y, ground(eye.x, eye.z) + 0.58);
        const lead = 0.9 + pace * 0.85;
        target.set(s.x + dx * lead, s.y + 1.15 + pace * 0.16, s.z + dz * lead);
        eye.y += (s.y - ground(s.x, s.z)) * 0.72;
        fov = 56 + pace * 13;
      }
    }

    if (!lastMode || (firstPerson && mode !== 'title')) {
      camera.position.copy(eye);
      focus.copy(target);
      camera.fov = fov;
    } else {
      const rate = lastMode === 'title' || mode === 'title' ? 4.5 : 15;
      camera.position.lerp(eye, response(rate, tick));
      focus.lerp(target, response(rate, tick));
      camera.fov = lerp(camera.fov, fov, response(3.5, tick));
    }
    camera.position.y = Math.max(camera.position.y, ground(camera.position.x, camera.position.z) + 0.49);
    camera.lookAt(focus);
    camera.updateProjectionMatrix();
    lastMode = mode;
  }

  return { state, reset, update, look, updateCamera, toggleCamera, get firstPerson() { return firstPerson; } };
}
