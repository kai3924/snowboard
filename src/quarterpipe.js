import { BufferGeometry, Float32BufferAttribute, Mesh, MeshBasicMaterial } from 'three';
import { blackCenter, smooth } from './resort.js';

export const WALL_START = 252;
const WALL_END = 309;
const RADIUS = 5.25;
const LIP = 5.08;
const BACK = 3.5;
const BASE_OFFSET = 0.9;
const LIP_HEIGHT = RADIUS - Math.sqrt(RADIUS * RADIUS - LIP * LIP);

function lengthMask(depth) {
  return smooth(WALL_START, WALL_START + 10, depth)
    * (1 - smooth(WALL_END - 10, WALL_END, depth));
}

function acrossWall(x, z) {
  return blackCenter(z) - x - BASE_OFFSET;
}

export function wallHeight(x, z) {
  const depth = -z;
  if (depth <= WALL_START || depth >= WALL_END) return 0;
  const across = acrossWall(x, z);
  if (across <= 0 || across >= LIP + BACK) return 0;
  const height = across < LIP ? RADIUS - Math.sqrt(RADIUS * RADIUS - across * across)
    : LIP_HEIGHT * (1 - smooth(LIP, LIP + BACK, across));
  return height * lengthMask(depth);
}

export function nearWallLip(x, z) {
  if (lengthMask(-z) < 0.56) return false;
  const across = acrossWall(x, z);
  return across >= LIP - 0.72 && across <= LIP + 0.32;
}

export function createQuarterpipe(scene, ground, material) {
  const columns = 40, rows = 86;
  const vertices = [], faces = [];
  for (let row = 0; row <= rows; row++) {
    const z = -WALL_START - row / rows * (WALL_END - WALL_START);
    for (let column = 0; column <= columns; column++) {
      const across = column <= 32 ? LIP * column / 32 : LIP + BACK * (column - 32) / 8;
      const x = blackCenter(z) - BASE_OFFSET - across;
      const height = wallHeight(x, z);
      vertices.push(x, ground(x, z) + height + 0.032, z);
      if (row && column) {
        const a = row * (columns + 1) + column;
        const b = a - columns - 1;
        faces.push(b - 1, a - 1, b, b, a - 1, a);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
  geometry.setIndex(faces);
  geometry.computeVertexNormals();
  const mesh = new Mesh(geometry, material);
  mesh.name = 'Raven Chute quarterpipe';
  mesh.receiveShadow = true;
  scene.add(mesh);

  // Dyed snow marks the usable part of the takeoff lip.
  const dye = [], dyeFaces = [];
  for (let row = 0; row <= 68; row++) {
    const z = -WALL_START - 7 - row / 68 * (WALL_END - WALL_START - 14);
    for (const across of [LIP - 0.22, LIP - 0.035]) {
      const x = blackCenter(z) - BASE_OFFSET - across;
      dye.push(x, ground(x,z) + wallHeight(x,z) + 0.058, z);
    }
    const a = row * 2;
    if (row) dyeFaces.push(a-2,a,a-1,a-1,a,a+1);
  }
  const dyeGeometry = new BufferGeometry();
  dyeGeometry.setAttribute('position', new Float32BufferAttribute(dye, 3));
  dyeGeometry.setIndex(dyeFaces);
  scene.add(new Mesh(dyeGeometry, new MeshBasicMaterial({ color: 0x76a9c3 })));
}
