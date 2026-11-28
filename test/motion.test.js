import test from 'node:test';
import assert from 'node:assert/strict';
import { Euler, PerspectiveCamera, Vector3 } from 'three';
import { createMotion } from '../src/motion.js';
import { parkFeature, parkRise } from '../src/park.js';
import { ground, pisteCenter } from '../src/snow.js';

function run(motion, seconds, input = {}, hz = 60) {
  for (let i = 0; i < Math.round(seconds * hz); i++) {
    motion.update(1 / hz, input);
  }
}

function createRun() {
  const camera = new PerspectiveCamera(53, 16 / 9, 0.1, 2000);
  return { camera, motion: createMotion(camera) };
}

test('gravity advances the board along the live terrain at comparable rates across displays', () => {
  const low = createRun().motion;
  const high = createRun().motion;
  run(low, 12, {}, 30);
  run(high, 12, {}, 144);
  assert.ok(low.state.speed > 8 && low.state.z < -50);
  assert.ok(Math.abs(low.state.y - ground(low.state.x, low.state.z)) < 1e-6);
  assert.ok(Math.abs(low.state.z - high.state.z) < 0.25);
  assert.ok(Math.abs(low.state.speed - high.state.speed) < 0.05);
});

test('opposite edges carve in opposite directions and scrub speed', () => {
  const results = [-1, 0, 1].map(turn => {
    const { motion } = createRun();
    run(motion, 10);
    run(motion, 1.6, { turn });
    return motion.state;
  });
  const [left, straight, right] = results;
  assert.ok(right.heading - left.heading > 0.65 && right.x - left.x > 4);
  assert.ok(left.edge < -0.9 && right.edge > 0.9);
  assert.ok(left.turnLean < 0 && right.turnLean > 0);
  assert.ok(left.speed < straight.speed - 0.5 && right.speed < straight.speed - 0.5);
});

test('braking skids the board to a stop and releasing allows it to descend again', () => {
  const { motion } = createRun();
  run(motion, 12);
  const speed = motion.state.speed;
  run(motion, 2, { brake: true });
  assert.ok(motion.state.speed < speed * 0.7);
  assert.ok(Math.abs(motion.state.slip) > 0.6);
  run(motion, 6, { brake: true });
  assert.ok(motion.state.speed < 0.1);
  run(motion, 2);
  assert.ok(motion.state.speed > 1);
});

test('a collision animates a fall and respawns on the course, while reset restarts distance', () => {
  const { motion } = createRun();
  run(motion, 5);
  motion.update(1 / 60, {}, () => true);
  assert.ok(motion.state.crash > 0 && !motion.state.riding);
  const distance = motion.state.distance;
  run(motion, 1);
  assert.ok(motion.state.crash > 0.55 && motion.state.crash < 1);
  run(motion, 0.7);
  assert.ok(motion.state.riding && motion.state.crash === 0);
  assert.ok(motion.state.distance >= distance);
  motion.reset();
  assert.equal(motion.state.distance, 0);
  assert.equal(motion.state.z, 0);
  assert.equal(motion.state.speed, 0);
});

test('title framing, mouse orbit, idle recenter and pause preserve the intended camera pose', () => {
  const { motion, camera } = createRun();
  motion.updateCamera(1 / 60, 'title');
  camera.updateMatrixWorld();
  const rider = new Vector3(motion.state.x, motion.state.y + 0.75, motion.state.z).project(camera);
  assert.ok(rider.x > 0.2 && rider.x < 0.6 && Math.abs(rider.y) < 0.5);
  motion.reset();
  motion.updateCamera(1 / 60, 'playing');
  const centered = camera.position.clone();
  motion.look(180, 75);
  for (let i = 0; i < 40; i++) motion.updateCamera(1 / 60, 'playing');
  assert.ok(camera.position.distanceTo(centered) > 0.8);
  for (let i = 0; i < 280; i++) motion.updateCamera(1 / 60, 'playing');
  assert.ok(camera.position.distanceTo(centered) < 0.03);
  const frozen = camera.position.clone();
  motion.updateCamera(1, 'paused');
  assert.ok(camera.position.equals(frozen));
});

test('rider view shows the front boot at speed and both boots when looking down', () => {
  const { motion, camera } = createRun();
  motion.reset(8);
  motion.updateCamera(1 / 30);
  assert.ok(camera.position.distanceTo(new Vector3(motion.state.x, motion.state.y, motion.state.z)) > 3);
  assert.equal(motion.toggleCamera(), true);
  for (let i = 0; i < 270; i++) {
    motion.update(1 / 30);
    motion.updateCamera(1 / 30);
  }
  const { x, y, z, pitch, heading, roll, speed } = motion.state;
  assert.ok(speed * 3.6 > 90);
  assert.ok(camera.position.y - y > 1.3 && camera.position.y - y < 1.5);
  assert.ok(Math.hypot(camera.position.x - x, camera.position.z - z) < 0.4);
  const boardPose = new Euler(-pitch, -heading, roll, 'YXZ');
  const origin = new Vector3(x, y, z);
  const leadingBoot = new Vector3(0, 0.15, -0.30).applyEuler(boardPose).add(origin);
  const trailingBoot = new Vector3(0, 0.15, 0.30).applyEuler(boardPose).add(origin);
  const inView = point => {
    camera.updateMatrixWorld();
    const projected = point.clone().project(camera);
    return Math.abs(projected.x) < 1 && Math.abs(projected.y) < 1 && Math.abs(projected.z) < 1;
  };
  assert.ok(inView(leadingBoot));
  assert.ok(leadingBoot.clone().project(camera).y < -0.55);
  assert.ok(!inView(trailingBoot));
  motion.look(0, 360);
  motion.updateCamera(1 / 30);
  assert.ok(inView(leadingBoot) && inView(trailingBoot));
  const aimedDown = camera.getWorldDirection(new Vector3()).y;
  motion.look(0, -360);
  motion.updateCamera(1 / 30);
  assert.ok(camera.getWorldDirection(new Vector3()).y > aimedDown + 0.15);
  assert.equal(motion.toggleCamera(), false);
  motion.updateCamera(1 / 30);
  assert.ok(camera.position.z > motion.state.z + 3);
});

test('first kicker has a clear bypass and supports launch and landing', () => {
  const feature = parkFeature(0);
  const bypass = createRun().motion;
  bypass.reset(8);
  for (let i = 0; i < 360; i++) {
    bypass.update(1 / 60);
    assert.ok(!bypass.state.airborne && !bypass.state.onFeature);
  }
  assert.ok(bypass.state.z < feature.startZ - feature.approach);
  assert.ok(bypass.state.speed * 3.6 > 80);

  const jump = createRun().motion;
  jump.reset(20);
  jump.state.z = feature.startZ + 0.9;
  jump.state.x = pisteCenter(jump.state.z) + feature.offset;
  jump.state.y = ground(jump.state.x, jump.state.z);
  let peak = 0, landed = false;
  for (let i = 0; i < 360; i++) {
    const deviation = jump.state.x - pisteCenter(jump.state.z) - feature.offset;
    jump.update(1 / 120, { turn: -deviation * 0.85 });
    if (jump.state.airborne) peak = Math.max(peak, jump.state.y - ground(jump.state.x, jump.state.z));
    landed ||= jump.state.landing > 0;
  }
  assert.ok(peak > feature.height);
  assert.ok(landed && !jump.state.airborne);
});

test('park generation includes rideable rails and preserves the through lane far downhill', () => {
  const features = Array.from({ length: 120 }, (_, i) => parkFeature(i + 100)).filter(Boolean);
  assert.deepEqual(new Set(features.map(feature => feature.kind)), new Set(['kicker', 'tabletop', 'rail']));
  for (const feature of features) {
    const z = feature.startZ - feature.approach * 0.8;
    const center = pisteCenter(z);
    assert.equal(parkRise(center, z), 0);
    assert.ok(parkRise(center + feature.offset, z) > 0.3);
  }
  const rail = parkFeature(2);
  const z = rail.startZ - rail.approach - rail.deck / 2;
  const x = pisteCenter(z) + rail.offset;
  assert.equal(parkRise(x, z), rail.height);
  assert.equal(parkRise(x + 0.7, z), 0);
});
