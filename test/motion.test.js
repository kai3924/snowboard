import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Vector3 } from 'three';
import { createMotion } from '../src/motion.js';
import { parkFeature, parkRise } from '../src/park.js';
import { ground, pisteCenter } from '../src/snow.js';
import { BASE_Z, SIDE_LIMIT, PARK_START, blackAt, blackCenter, powderAt } from '../src/resort.js';
import { wallHeight, nearWallLip } from '../src/quarterpipe.js';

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
  assert.ok(Math.abs(low.state.speed - high.state.speed) < 0.10);
});

test('opposite edges carve in opposite directions and scrub speed', () => {
  const results = [-1, 0, 1].map(turn => {
    const { motion } = createRun();
    run(motion, 4);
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
  assert.ok(motion.state.speed > 0.5);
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

test('the resort has a winding groomer and an open powder shortcut on the fall line', () => {
  assert.ok(pisteCenter(-205) > 30);
  assert.ok(pisteCenter(-564) < -28);
  assert.equal(powderAt(pisteCenter(-180), -180), 0);
  assert.equal(powderAt(0, -180), 1);
  assert.equal(powderAt(0, BASE_Z), 0);
  const run = createRun().motion;
  run.reset(12);
  for (let i = 0; i < 1050 && !run.state.powder; i++) {
    const { x, travelHeading } = run.state;
    run.update(1 / 60, { turn: (Math.atan2(-x,12) - travelHeading) * 2.8 });
  }
  assert.ok(run.state.powder && run.state.z < -60);
});

test('the black chute is steeper and rides faster than the groomer', () => {
  const start = -176;
  assert.equal(blackAt(blackCenter(start), start), 1);
  assert.equal(powderAt(blackCenter(start), start), 0);
  const gain = route => {
    const motion = createRun().motion;
    motion.reset(16);
    Object.assign(motion.state, { x: route(start), z: start, y: ground(route(start), start) });
    let peak = 0;
    for (let i = 0; i < 300 && motion.state.z > -250; i++) {
      const { x, z, travelHeading } = motion.state;
      const heading = Math.atan2(route(z - 12) - x, 12);
      motion.update(1 / 60, { turn: (heading - travelHeading) * 2.8 });
      peak = Math.max(peak, motion.state.speed);
    }
    return peak;
  };
  assert.ok(gain(blackCenter) > gain(pisteCenter) + 1);
});

test('the full blue run reaches the base without excessive airtime and can restart', () => {
  const motion = createRun().motion;
  motion.reset(8);
  let airborneFrames = 0;
  for (let i = 0; i < 60 * 110 && !motion.state.finished; i++) {
    const { x, z, travelHeading } = motion.state;
    const heading = Math.atan2(pisteCenter(z - 12) - x, 12);
    motion.update(1 / 60, { turn: (heading - travelHeading) * 2.8 });
    airborneFrames += Number(motion.state.airborne);
  }
  assert.ok(motion.state.finished);
  assert.ok(airborneFrames / 60 < 2.5);
  assert.ok(motion.state.distance >= Math.abs(BASE_Z));
  assert.equal(motion.state.z, BASE_Z);
  assert.equal(motion.state.speed, 0);
  assert.ok(Math.abs(motion.state.x) <= SIDE_LIMIT);
  assert.equal(motion.state.riding, false);
  motion.reset(8);
  assert.equal(motion.state.z, 0);
  assert.equal(motion.state.distance, 0);
  assert.ok(motion.state.riding && !motion.state.finished);
});

test('first kicker has a clear bypass and supports launch and landing', () => {
  const feature = parkFeature(Math.floor(PARK_START / 94));
  const bypass = createRun().motion;
  bypass.reset(18);
  const startZ = feature.startZ + 3, startX = pisteCenter(startZ);
  Object.assign(bypass.state, { x: startX, z: startZ, y: ground(startX,startZ) });
  run(bypass, 1.1);
  assert.ok(!bypass.state.onFeature && !bypass.state.airborne);
  assert.ok(bypass.state.z < feature.startZ - feature.approach);

  const jump = createRun().motion;
  jump.reset(20);
  jump.state.z = feature.startZ + 20;
  jump.state.x = pisteCenter(jump.state.z) + feature.offset;
  jump.state.y = ground(jump.state.x, jump.state.z);
  let peak = 0, landed = false;
  for (let i = 0; i < 360; i++) {
    const desired = Math.atan2(pisteCenter(jump.state.z - 9) + feature.offset - jump.state.x, 9);
    jump.update(1 / 120, { turn: (desired - jump.state.travelHeading) * 3.2 });
    if (jump.state.airborne) peak = Math.max(peak, jump.state.y - ground(jump.state.x, jump.state.z));
    landed ||= jump.state.landing > 0;
  }
  assert.ok(peak > feature.height);
  assert.ok(landed && !jump.state.airborne);
});

test('a natural roller releases at speed and stays grounded on a slow approach', () => {
  const rideOver = speed => {
    const motion = createRun().motion;
    motion.reset(speed);
    const z = -797, x = pisteCenter(z)+3;
    Object.assign(motion.state, { x, z, y: ground(x,z) });
    let peak = 0, landed = false;
    for (let i = 0; i < 410 && motion.state.z > -843; i++) {
      const { x, z, travelHeading } = motion.state;
      const desired = Math.atan2(pisteCenter(z - 9) + 3 - x, 9);
      motion.update(1 / 120, { turn: (desired - travelHeading) * 2.8 });
      if (motion.state.airborne) peak = Math.max(peak, motion.state.y - ground(motion.state.x,motion.state.z));
      landed ||= motion.state.landing > 0;
    }
    return { peak, landed };
  };
  assert.equal(rideOver(5).peak, 0);
  const fast = rideOver(20);
  assert.ok(fast.peak > 0.3);
  assert.ok(fast.landed);
});

test('the left quarterpipe launches off its lip and lets the rider turn back into Raven Chute', () => {
  const motion = createRun().motion, z = -259;
  const x = blackCenter(z);
  assert.equal(wallHeight(x + 6, -275), 0);
  assert.ok(wallHeight(blackCenter(-275) - 5.8, -275) > 3);
  motion.reset(24);
  Object.assign(motion.state, { x, z, y: ground(x,z) });
  let launched = false, returned = false;
  for (let i = 0; i < 600; i++) {
    motion.update(1 / 120, { turn: launched ? 0.6 : -1 });
    if (!launched && motion.state.airborne) {
      assert.ok(nearWallLip(motion.state.x,motion.state.z));
      launched = true;
    }
    if (launched && !motion.state.airborne && Math.abs(motion.state.x - blackCenter(motion.state.z)) < 6) {
      returned = true;
      break;
    }
  }
  assert.ok(launched && returned);
});

test('the park includes rideable rails and preserves the through lane', () => {
  const features = Array.from({ length: 20 }, (_, i) => parkFeature(i)).filter(Boolean);
  assert.deepEqual(new Set(features.map(feature => feature.kind)), new Set(['kicker', 'tabletop', 'rail']));
  for (const feature of features) {
    const z = feature.startZ - feature.approach * 0.8;
    const center = pisteCenter(z);
    assert.equal(parkRise(center, z), 0);
    assert.ok(parkRise(center + feature.offset, z) > 0.3);
  }
  assert.equal(parkFeature(0), null);
  assert.equal(parkFeature(16), null);
  const rail = features.find(feature => feature.kind === 'rail');
  const z = rail.startZ - rail.approach - rail.deck / 2;
  const x = pisteCenter(z) + rail.offset;
  assert.equal(parkRise(x, z), rail.height);
  assert.equal(parkRise(x + 0.7, z), 0);
});
