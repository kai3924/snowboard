// A detachable quad beside the piste. The cable, sheave wheels and moving
// grips share a support height; the open chairs remain vertical on the slope.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const SPAN = 84;
const SPAN_COUNT = 8;
const TOWER_OFFSET = -32;
const CABLE_HEIGHT = 10.65;
const LANE = 2.35;
const SAG = 1.55;
const SEGMENTS = 14;
const CHAIR_GAP = 28;
const CARRIERS_PER_LANE = SPAN_COUNT * SPAN / CHAIR_GAP;
const UP = new THREE.Vector3(0, 1, 0);

function fabricator() {
  const pieces = [];
  const matrix = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const unit = new THREE.Vector3(1, 1, 1);
  const first = new THREE.Vector3();
  const second = new THREE.Vector3();
  const direction = new THREE.Vector3();
  function part(geometry, color, position, rotation) {
    quat.identity();
    if (rotation) quat.setFromEuler(new THREE.Euler(...rotation));
    matrix.compose(first.fromArray(position), quat, unit);
    geometry.applyMatrix4(matrix);
    for (const key of Object.keys(geometry.attributes)) {
      if (key !== 'position' && key !== 'normal') geometry.deleteAttribute(key);
    }
    const count = geometry.attributes.position.count;
    const rgb = new Float32Array(count * 3);
    const ink = new THREE.Color(color);
    for (let i = 0; i < count; i++) ink.toArray(rgb, 3 * i);
    geometry.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    pieces.push(geometry);
  }
  return {
    box(dimensions, position, color, rotation) {
      part(new THREE.BoxGeometry(...dimensions), color, position, rotation);
    },
    pipe(path, radius, color, sides = 6) {
      for (let i = 1; i < path.length; i++) {
        first.fromArray(path[i - 1]); second.fromArray(path[i]);
        direction.subVectors(second, first);
        const length = direction.length();
        quat.setFromUnitVectors(UP, direction.normalize());
        const geometry = new THREE.CylinderGeometry(radius, radius, length, sides, 1);
        geometry.applyQuaternion(quat);
        part(geometry, color, second.add(first).multiplyScalar(0.5).toArray());
      }
    },
    cylinder(radiusTop, radiusBottom, height, position, color, rotation, sides = 12) {
      part(new THREE.CylinderGeometry(radiusTop, radiusBottom, height, sides), color, position, rotation);
    },
    finish() {
      const geometry = mergeGeometries(pieces);
      for (const piece of pieces) piece.dispose();
      return geometry;
    },
  };
}

function towerGeometry() {
  const t = fabricator();
  const steel = '#78848b', side = '#536069', iron = '#404a53';
  const top = CABLE_HEIGHT;
  t.box([1.22, 0.72, 1.18], [0, 0.15, 0], '#99a2a4');
  t.cylinder(0.31, 0.44, top - 0.58, [0, top / 2 - 0.04, 0], steel);
  // The wrap around the base is a padded piste safety cover.
  t.cylinder(0.47, 0.50, 1.82, [0, 1.16, 0], '#c36a37');
  t.cylinder(0.49, 0.49, 0.065, [0, 0.60, 0], '#925032');
  t.cylinder(0.49, 0.49, 0.06, [0, 1.66, 0], '#925032');
  t.box([5.18, 0.32, 0.49], [0, top - 0.62, 0], steel);
  t.box([5.35, 0.08, 0.72], [0, top - 0.41, 0], '#a3aaac');
  for (const sideSign of [-1, 1]) {
    const x = sideSign * LANE;
    t.pipe([[0, top-2.09, 0], [x * 0.84, top-0.68, 0]], 0.095, side);
    t.box([0.19, 0.23, 2.30], [x - sideSign * 0.12, top - 0.34, 0], side, [0.206, 0, 0]);
    for (const dz of [-0.88, -0.32, 0.32, 0.88]) {
      const wheelY = top - 0.205 + dz * 0.21;
      t.cylinder(0.19, 0.19, 0.17, [x, wheelY, dz], iron, [0, 0, Math.PI / 2]);
      t.cylinder(0.087, 0.087, 0.19, [x, wheelY, dz], '#a1a6a7', [0, 0, Math.PI / 2]);
    }
  }
  // Access ladder faces the returning lift line.
  for (const x of [-0.20, 0.20]) t.pipe([[x, 1.9, -0.46], [x, top - 0.22, -0.46]], 0.031, iron);
  for (let y = 2.12; y < top-0.25; y += 0.43) {
    t.pipe([[-0.20, y, -0.46], [0.20, y, -0.46]], 0.022, iron);
  }
  return t.finish();
}

function chairGeometry() {
  const c = fabricator();
  const aluminum = '#99a5ab', frame = '#62727b', dark = '#35434a';
  c.box([0.22, 0.12, 0.51], [0, -0.035, 0], dark);
  c.box([0.13, 0.16, 0.28], [0.09, -0.11, 0.02], aluminum);
  // Bent hanger extends outboard, allowing the grip to clear the support machinery.
  c.pipe([[0, -0.08, 0], [0, -0.67, 0.05], [-0.24, -0.98, 0.15],
    [-0.96, -1.33, 0.32], [-1.10, -1.58, 0.37], [-1.10, -2.59, 0.37]], 0.070, aluminum, 8);
  c.pipe([[-1.12, -2.66, 0.37], [-1.12, -2.02, 0.37], [-1.04, -1.88, 0.37],
    [1.04, -1.88, 0.37], [1.12, -2.02, 0.37], [1.12, -2.66, 0.37]], 0.048, aluminum);
  c.box([2.27, 0.12, 0.67], [0, -2.70, 0.065], frame);
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * 0.546;
    c.box([0.526, 0.118, 0.60], [x, -2.603, 0.045], '#37464f');
    c.box([0.525, 0.49, 0.105], [x, -2.26, 0.318], '#3e4c55', [0.11, 0, 0]);
  }
  // Lowered seat restraint with a pair of footrests.
  c.pipe([[-1.12, -2.16, 0.33], [-1.12, -2.11, -0.31], [-1.01, -2.10, -0.42],
    [1.01, -2.10, -0.42], [1.12, -2.11, -0.31], [1.12, -2.16, 0.33]], 0.043, aluminum);
  for (const x of [-0.56, 0.56]) {
    c.pipe([[x, -2.12, -0.42], [x, -2.97, -0.40], [x, -3.06, -0.64]], 0.030, frame);
    c.box([0.61, 0.054, 0.19], [x, -3.07, -0.61], dark);
  }
  return c.finish();
}

export function createLift(scene, ground, pisteCenter) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.24, roughness: 0.64 });
  function instances(geometry, surface, count, name) {
    const mesh = new THREE.InstancedMesh(geometry, surface, count);
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(mesh);
    return mesh;
  }
  const towers = instances(towerGeometry(), material, SPAN_COUNT+1, 'Chairlift towers');
  const carriers = instances(chairGeometry(), material, 2*CARRIERS_PER_LANE, 'Quad chairs');
  const cableMaterial = new THREE.MeshStandardMaterial({ color: '#404c57', roughness: 0.9 });
  const cables = instances(new THREE.CylinderGeometry(0.035, 0.035, 1, 5, 1, true),
    cableMaterial, 2*SPAN_COUNT*SEGMENTS, 'Lift cables');
  const matrix = new THREE.Matrix4();
  const rotation = new THREE.Quaternion();
  const scale = new THREE.Vector3(1, 1, 1);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const axisY = new THREE.Vector3(0, 1, 0);
  const towerLocations = Array.from({ length: SPAN_COUNT + 1 }, () => new THREE.Vector3());
  let firstSpan = Infinity;
  let travel = 0;

  function cablePoint(index, t, lane, out) {
    out.lerpVectors(towerLocations[index], towerLocations[index+1], t);
    out.x += lane * LANE;
    out.y += CABLE_HEIGHT - 4 * SAG * t * (1 - t);
    return out;
  }
  function rebuild() {
    rotation.identity();
    scale.set(1,1,1);
    for (let i = 0; i <= SPAN_COUNT; i++) {
      const z = (firstSpan + i) * SPAN + TOWER_OFFSET;
      const x = pisteCenter(z) + 25;
      const p = towerLocations[i].set(x, ground(x,z), z);
      towers.setMatrixAt(i, matrix.compose(p, rotation, scale));
    }
    let slot = 0;
    for (let i = 0; i < SPAN_COUNT; i++) {
      for (const lane of [-1, 1]) {
        for (let j = 0; j < SEGMENTS; j++) {
          cablePoint(i, j/SEGMENTS, lane, a);
          cablePoint(i, (j+1)/SEGMENTS, lane, b);
          direction.subVectors(b,a);
          scale.y = direction.length() + 0.015;
          rotation.setFromUnitVectors(UP, direction.normalize());
          cables.setMatrixAt(slot++, matrix.compose(a.add(b).multiplyScalar(0.5), rotation, scale));
        }
      }
    }
    towers.instanceMatrix.needsUpdate = cables.instanceMatrix.needsUpdate = true;
  }
  function update(x, z, dt = 0) {
    const next = Math.floor((z - TOWER_OFFSET)/SPAN) - 6;
    if (firstSpan !== next) {
      firstSpan = next;
      rebuild();
    }
    travel = (travel + Math.min(Math.max(dt, 0), 0.25) * 2.8) % CHAIR_GAP;
    let slot = 0;
    scale.set(1,1,1);
    for (const lane of [-1, 1]) {
      const offset = lane === -1 ? travel : CHAIR_GAP - travel;
      for (let i = 0; i < CARRIERS_PER_LANE; i++) {
        const local = (i * CHAIR_GAP + offset) / SPAN;
        const index = Math.min(Math.floor(local), SPAN_COUNT - 1);
        cablePoint(index, local-index, lane, a);
        direction.subVectors(towerLocations[index + 1], towerLocations[index]);
        // The inner line takes passengers uphill; the opposite line returns.
        const yaw = Math.atan2(direction.x,direction.z) + (lane === -1 ? Math.PI : 0);
        rotation.setFromAxisAngle(axisY, yaw);
        carriers.setMatrixAt(slot++, matrix.compose(a, rotation, scale));
      }
    }
    carriers.instanceMatrix.needsUpdate = true;
  }
  update(0,0);
  return {
    update,
    dispose() {
      for (const mesh of [towers, carriers, cables]) {
        scene.remove(mesh); mesh.dispose(); mesh.geometry.dispose();
      }
      material.dispose(); cableMaterial.dispose();
    },
  };
}
