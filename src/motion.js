import { Vector3, MathUtils } from 'three';
import { ground, pisteCenter } from './snow.js';
import { atSlideFeature, parkRise } from './park.js';
import { wallHeight, nearWallLip } from './quarterpipe.js';
import { BASE_Z, SIDE_LIMIT, blackAt, redAt, needleAt, powderAt, smooth } from './resort.js';

const { clamp, lerp, degToRad } = MathUtils;
const response = (rate, dt) => 1 - Math.exp(-rate * dt);
const gravity = 8.15;
const contactGravity = 9.81;
const bailDuration = 1.55;
const contactProbe = 0.85;

function rideHeight(x,z) {
  return ground(x,z) + wallHeight(x,z);
}

// Central differences keep the stance and gravity coupled to the actual piste,
// including its rollers and banked shoulders.
function slopeAt(x, z, heading) {
  const dx = Math.sin(heading) * 0.44;
  const dz = -Math.cos(heading) * 0.44;
  return Math.atan2(rideHeight(x - dx, z - dz) - rideHeight(x + dx, z + dz), 0.88);
}

export function createMotion(camera) {
  const state = {};
  const eye = new Vector3();
  const target = new Vector3();
  const focus = new Vector3();
  let trackHeading, powderWeight, brakeAmount, fallTime, brakeSide, verticalSpeed, surfaceSpeed;
  let wallFlight = false;
  let popBuffer=0, grabDuration=0;
  let orbitYaw, orbitPitch, lookIdle, cameraYaw, lastMode, cameraTime;

  function placeOnPiste(z, speed) {
    const x = pisteCenter(z);
    trackHeading = Math.atan2(pisteCenter(z - 2) - pisteCenter(z + 2), 4);
    powderWeight = brakeAmount = fallTime = verticalSpeed = surfaceSpeed = 0;
    brakeSide = 1;
    wallFlight = false;
    popBuffer=grabDuration=0;
    Object.assign(state, {
      x, z, y: ground(x, z), speed, heading: trackHeading, travelHeading: trackHeading,
      pitch: slopeAt(x, z, trackHeading), roll: -slopeAt(x, z, trackHeading + Math.PI / 2),
      edge: 0, turnLean: 0, slip: 0, brake: 0, bump: 0,
      crash: 0, powder: false, finished: false, blackRun: false, redRun: false, needleRun: false, riding: true, airborne: false, onFeature: false, landing: 0, grab: 0,
    });
  }

  function reset(startSpeed = 0) {
    state.time = state.distance = state.trickPoints = 0;
    placeOnPiste(0, startSpeed);
    orbitYaw = orbitPitch = cameraTime = 0;
    cameraYaw = trackHeading * 0.76;
    lookIdle = 4;
    lastMode = '';
  }
  reset();

  function step(dt, turn, brake, grab, collides) {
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

    popBuffer = Math.max(0, popBuffer-dt);
    const blackRun = blackAt(state.x, state.z);
    const needleRun = needleAt(state.x, state.z);
    const redRun = redAt(state.x, state.z);
    const expert = Math.max(blackRun, needleRun);
    powderWeight = powderAt(state.x, state.z);
    state.powder = powderWeight > 0.45;
    state.blackRun = blackRun > 0.55;
    state.redRun = redRun > 0.55;
    state.needleRun = needleRun > 0.55;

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
    const grip = 14.5 - 4.5 * powderWeight;
    const skid = clamp((requestedG - grip) / 16, 0, 1);
    const lateralAccel = Math.min(requestedG, grip) * Math.sign(state.edge);
    const yawRate = lateralAccel / Math.max(2.5, speed) * (1 - 0.48 * brakeAmount);
    const rightSlope = slopeAt(state.x, state.z, trackHeading + Math.PI / 2);
    const fallLine = gravity * Math.sin(rightSlope) / Math.max(speed, 4)
      - 0.28 * Math.sin(trackHeading) * (1 - edge);
    const sideBank = smooth(SIDE_LIMIT - 12, SIDE_LIMIT, Math.abs(state.x));
    if (!state.airborne) {
      trackHeading = clamp(trackHeading + (yawRate + fallLine - 1.5 * sideBank * Math.sign(state.x)) * dt,
        -1.47, 1.47);
    } else if (wallFlight) {
      // Air input changes the exit line; the wall itself never picks a direction.
      trackHeading = clamp(trackHeading + turn * 2.65 * dt, -1.47, 1.47);
    }
    state.travelHeading = trackHeading;
    state.slip = lerp(state.slip, skid * state.edge + brakeSide * brakeAmount * 0.92,
      response(5.2, dt));
    state.turnLean = lerp(state.turnLean, Math.atan2(lateralAccel, gravity) * 0.86,
      response(4.6, dt));
    state.heading = trackHeading + state.slip * 0.72 * clamp(speed / 3, 0, 1);

    const pitch = slopeAt(state.x, state.z, trackHeading);
    const drag = (0.0032 - 0.0015 * expert - 0.00044 * redRun + 0.0069 * powderWeight) * speed * speed;
    const baseFriction = 0.10 + 0.49 * powderWeight;
    const carveFriction = edge * edge * speed * 0.055 + skid * speed * 0.074;
    const skidBrake = brakeAmount * (7.3 + speed * 0.14);
    const acceleration = state.airborne ? -0.0018 * speed * speed
      : (1.12 + 0.22 * expert) * gravity * Math.sin(pitch) - drag - baseFriction - carveFriction - skidBrake;
    const remaining = state.z - BASE_Z;
    const baseSpeed = Math.sqrt(Math.max(16, 8.4 * remaining));
    state.speed = clamp(speed + acceleration * dt, 0, Math.min(31.5 + 5.5 * expert + 3.5 * needleRun + 2.8 * redRun, baseSpeed));

    const path = (state.speed + speed) * 0.5 * dt;
    const horizontalSpeed = state.airborne ? path / dt : path * Math.cos(pitch) / dt;
    const forwardX = Math.sin(trackHeading), forwardZ = -Math.cos(trackHeading);
    const priorX = state.x, priorZ = state.z;
    state.x = clamp(priorX + horizontalSpeed * dt * forwardX, -SIDE_LIMIT, SIDE_LIMIT);
    state.z = Math.max(BASE_Z, priorZ + horizontalSpeed * dt * forwardZ);
    const rise = parkRise(state.x, state.z);
    const surface = rideHeight(state.x, state.z) + rise;
    state.landing = Math.max(0, state.landing - dt);
    let trickReward=0;
    if (!state.airborne) {
      const canPop = popBuffer > 0 && horizontalSpeed > 3.3 && brakeAmount < .6;
      const offLip = state.onFeature && state.y - surface > Math.max(0.12, speed * dt * 0.40);
      if (canPop) {
        popBuffer=0;
        state.airborne=true;
        wallFlight = forwardX < -0.18 && nearWallLip(state.x,state.z);
        const tangent = state.onFeature ? surfaceSpeed : -Math.tan(pitch)*horizontalSpeed;
        verticalSpeed = 2.5+clamp(tangent*.65,-.85,3.4);
      } else if (offLip) {
        verticalSpeed = clamp(surfaceSpeed, -4, 9);
        state.airborne = true;
      } else if (horizontalSpeed > 8 && !atSlideFeature(priorX,priorZ)) {
        // Contact can push the board up, but cannot pull it down over a crest.
        const probeX = forwardX * contactProbe, probeZ = forwardZ * contactProbe;
        const upX = priorX-probeX, upZ = priorZ-probeZ;
        const downX = priorX+probeX, downZ = priorZ+probeZ;
        const uphill = rideHeight(upX,upZ) + parkRise(upX,upZ);
        const downhill = rideHeight(downX,downZ) + parkRise(downX,downZ);
        const curvature = (uphill + downhill - 2 * state.y) / (contactProbe * contactProbe);
        const leavingWall = forwardX < -0.18 && nearWallLip(state.x,state.z);
        const onWallFace = wallHeight(priorX,priorZ) > 0.28;
        const contactAcceleration = -contactGravity * (1.22 + 0.48 * powderWeight);
        const tangentSpeed = (downhill - uphill) * horizontalSpeed / (2 * contactProbe);
        const lookAhead = 2.1;
        const travelTime = lookAhead / horizontalSpeed;
        const aheadX = priorX + forwardX * lookAhead, aheadZ = priorZ + forwardZ * lookAhead;
        const aheadHeight = rideHeight(aheadX,aheadZ) + parkRise(aheadX,aheadZ);
        const visibleClearance = state.y + (tangentSpeed - contactGravity * travelTime * 0.5) * travelTime - aheadHeight;
        if ((leavingWall || (!onWallFace && visibleClearance > 0.035 + 0.055 * powderWeight)) &&
            curvature * horizontalSpeed ** 2 < contactAcceleration &&
            state.y + (tangentSpeed - gravity * dt * 0.5) * dt > surface) {
          wallFlight = leavingWall;
          verticalSpeed = Math.min(tangentSpeed, wallFlight ? 7 : 2.35);
          state.airborne = true;
        }
      }
      if (state.airborne) state.speed = horizontalSpeed;
    }
    if (state.airborne) {
      if (grab) grabDuration+=dt;
      state.y += (verticalSpeed - gravity * dt * 0.5) * dt;
      verticalSpeed -= gravity * dt;
      if (state.y <= surface) {
        state.airborne = false;
        wallFlight = false;
        if (grabDuration >= .16) trickReward = Math.round(100+150*Math.min(1.5,grabDuration));
        grabDuration=0;
        const surfacePitch = slopeAt(state.x, state.z, trackHeading);
        const impact = Math.max(0, -verticalSpeed * Math.cos(surfacePitch) - state.speed * Math.sin(surfacePitch));
        if (impact > 0.9) state.landing = clamp(impact * 0.069, 0.10, 0.34);
        state.y = surface;
        surfaceSpeed = -state.speed * Math.sin(surfacePitch);
      }
    } else {
      surfaceSpeed = clamp((surface - state.y) / dt, -12, 12);
      state.y = surface;
    }
    state.grab = lerp(state.grab, state.airborne && grab ? 1 : 0, response(16,dt));
    state.onFeature = !state.airborne && rise > 0.04;
    state.distance += path;

    const boardPitch = state.airborne ? -Math.atan2(verticalSpeed, Math.max(4,speed)) * 0.63
      : state.onFeature && Math.abs(surfaceSpeed) < speed * 0.8
        ? -Math.atan2(surfaceSpeed, Math.max(4,speed))
        : slopeAt(state.x, state.z, state.heading);
    state.bump = lerp(state.bump, clamp((boardPitch - state.pitch) * 3.2, -0.18, 0.18),
      response(6, dt));
    state.pitch = lerp(state.pitch, boardPitch, response(13, dt));
    const boardRoll = state.airborne ? 0 : -slopeAt(state.x, state.z, state.heading + Math.PI / 2);
    state.roll = lerp(state.roll, boardRoll, response(state.airborne ? 8 : 10, dt));

    if (state.z <= BASE_Z) {
      state.y = surface;
      state.speed = 0;
      state.finished = true;
      state.riding = false;
      state.airborne = false;
    } else if ((!state.airborne || state.y - surface < 1) && collides?.(state.x, state.z)) {
      fallTime = 0.0001;
      state.crash = fallTime / bailDuration;
      state.riding = false;
      grabDuration=0;
    }
    if (!state.crash) state.trickPoints+=trickReward;
  }

  function update(dt, input = {}, collides) {
    const elapsed = clamp(dt, 0, 0.15);
    if (!elapsed) return;
    const turn = clamp(Number(input.turn) || 0, -1, 1);
    if (input.pop && state.riding && !state.airborne) popBuffer=.13;
    const count = Math.ceil(elapsed * 90);
    const interval = elapsed / count;
    for (let i = 0; i < count; i++) step(interval, turn, !!input.brake, !!input.grab, collides);
  }

  function look(dx, dy) {
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
    orbitYaw = clamp(orbitYaw + dx * 0.0032, -1.66, 1.66);
    orbitPitch = clamp(orbitPitch + dy * 0.0024, -0.19, 0.52);
    lookIdle = 0;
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
      if (lookIdle > 1.05) {
        const center = response(2.35, tick);
        orbitYaw = lerp(orbitYaw, 0, center);
        orbitPitch = lerp(orbitPitch, 0, center);
      }
      cameraYaw = lerp(cameraYaw, trackHeading * 0.76, response(3.7, tick));
      const yaw = cameraYaw + orbitYaw;
      const pace = clamp(s.speed / 34, 0, 1);
      const dx = Math.sin(yaw), dz = -Math.cos(yaw);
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

    if (!lastMode) {
      camera.position.copy(eye);
      focus.copy(target);
      camera.fov = fov;
    } else {
      const rate = lastMode === 'title' || mode === 'title' ? 4.5 : 15;
      camera.position.lerp(eye, response(rate, tick));
      focus.lerp(target, response(rate, tick));
      camera.fov = lerp(camera.fov, fov, response(3.5, tick));
    }
    const cameraX = camera.position.x, cameraZ = camera.position.z;
    const cameraFloor = rideHeight(cameraX,cameraZ) + parkRise(cameraX,cameraZ);
    camera.position.y = Math.max(camera.position.y, cameraFloor + 0.49);
    camera.lookAt(focus);
    camera.updateProjectionMatrix();
    lastMode = mode;
  }

  return { state, reset, update, look, updateCamera };
}
