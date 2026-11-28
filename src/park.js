import { BoxGeometry, BufferGeometry, Float32BufferAttribute, Group, MathUtils, Mesh, MeshStandardMaterial } from 'three';
import { ground, pisteCenter } from './snow.js';
import { BASE_Z } from './resort.js';

const spacing = 94;
const styles = [
  { kind: 'kicker', approach: 8.5, deck: 0, height: 1.45, width: 2.65 },
  { kind: 'tabletop', approach: 10.5, deck: 4, height: 2.15, width: 3.15 },
  { kind: 'rail', approach: 4.5, deck: 7.5, height: 0.72, width: 1.55 },
];

function random(index, seed) {
  let hash = Math.imul(index + 1, 1597334677) ^ Math.imul(seed, 2246822519);
  hash = Math.imul(hash ^ (hash >>> 16), 3266489917);
  return ((hash ^ (hash >>> 16)) >>> 0) / 4294967296;
}

export function parkFeature(index) {
  if (index < 0 || index * spacing > -BASE_Z - 150 || (index > 2 && random(index, 2) < 0.20)) return null;
  const style = styles[index < 3 ? index : Math.floor(random(index, 3) * styles.length)];
  const side = index === 0 || random(index, 4) > 0.5 ? 1 : -1;
  return {
    ...style,
    startZ: -(index * spacing + (index === 0 ? 34 : 18 + 33 * random(index, 5))),
    offset: side * (7.4 + 2.3 * random(index, 6)),
  };
}

function rise(feature, along, across) {
  const { approach, deck, width, height, kind } = feature;
  if (along < 0 || along > approach + deck) return 0;
  if (along > approach && kind === 'rail') return Math.abs(across) <= 0.39 ? height : 0;
  const lip = Math.min(1, along / approach);
  const halfWidth = kind === 'rail' ? MathUtils.lerp(width, 0.39, lip) : width;
  const shoulder = 1 - MathUtils.smoothstep(Math.abs(across) / halfWidth, 0.66, 1);
  return height * lip ** 1.9 * shoulder;
}

export function parkRise(x, z) {
  const feature = parkFeature(Math.floor(-z / spacing));
  if (!feature) return 0;
  return rise(feature, feature.startZ - z, x - pisteCenter(z) - feature.offset);
}

export function createPark(scene) {
  const snow = new MeshStandardMaterial({ color: 0xc6d2e7, roughness: 0.9 });
  const steel = new MeshStandardMaterial({ color: 0xacb8c8, roughness: 0.29, metalness: 0.6 });
  const support = new MeshStandardMaterial({ color: 0x25384e, roughness: 0.6 });
  const marker = new MeshStandardMaterial({ color: 0xf46d32, emissive: 0x8f2309, emissiveIntensity: 0.22 });
  const markerPanel = new BoxGeometry(0.34, 0.23, 0.055);
  const markerPost = new BoxGeometry(0.038, 0.78, 0.038);
  const active = new Map();
  let lastIndex;

  function box(parent, dimensions, material) {
    const mesh = new Mesh(dimensions, material);
    parent.add(mesh);
    return mesh;
  }

  function makeFeature(feature) {
    const group = new Group();
    group.name = 'Terrain park ' + feature.kind;
    const start = feature.startZ;
    const rail = feature.kind === 'rail';
    const length = feature.approach + feature.deck;
    const rows = Math.ceil(feature.approach * 2);
    const alongs = Array.from({ length: rows + 1 }, (_, i) => i * feature.approach / rows);
    if (!rail && feature.deck) alongs.push(length);
    const faceEnd = rail ? feature.approach : length;
    alongs.push(faceEnd);
    const span = 18;
    const vertices = [], faces = [];
    for (const [row, along] of alongs.entries()) {
      const z = start - along;
      const center = pisteCenter(z) + feature.offset;
      const isFoot = row === alongs.length - 1;
      const width = rail ? MathUtils.lerp(feature.width, 0.39, along / feature.approach) : feature.width;
      for (let i = 0; i <= span; i++) {
        const across = (i * 2 / span - 1) * width;
        const x = center + across;
        const height = isFoot ? -0.045 : rise(feature, along, across) + 0.025;
        vertices.push(x, ground(x, z) + height, z);
        if (row && i) {
          const a = row * (span + 1) + i;
          const b = a - span - 1;
          faces.push(b - 1, b, a - 1, b, a, a - 1);
        }
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
    geometry.setIndex(faces);
    geometry.computeVertexNormals();
    const ramp = new Mesh(geometry, snow);
    ramp.receiveShadow = true;
    ramp.castShadow = true;
    group.add(ramp);

    if (rail) {
      // Short sections follow the piste closely so the running surface and the board agree.
      const railStart = feature.approach;
      const sections = 8;
      const segment = feature.deck / sections;
      const deckGeometry = new BoxGeometry(0.65, 0.10, segment + 0.018);
      for (let i = 0; i < sections; i++) {
        const z = start - railStart - segment * (i + 0.5);
        const x = pisteCenter(z) + feature.offset;
        const deck = box(group, deckGeometry, steel);
        deck.position.set(x, ground(x, z) + feature.height - 0.05, z);
        deck.rotation.set(-0.21, -Math.atan2(pisteCenter(z - 0.5) - pisteCenter(z + 0.5), 1), 0, 'YXZ');
        if (i % 3 === 1) {
          const leg = box(group, new BoxGeometry(0.12, feature.height, 0.14), support);
          leg.position.set(x, ground(x,z) + feature.height * 0.48, z);
        }
      }
    }

    for (const side of [-1, 1]) {
      const x = pisteCenter(start) + feature.offset + side * (feature.width + 0.3);
      const y = ground(x,start);
      box(group, markerPost, support).position.set(x,y + 0.36,start);
      box(group, markerPanel, marker).position.set(x,y + 0.71,start);
    }
    scene.add(group);
    return group;
  }

  return {
    update(z) {
      const index = Math.max(0, Math.floor(-z / spacing));
      if (lastIndex === index) return;
      lastIndex = index;
      for (const [id, group] of active) {
        if (id >= index - 1 && id <= index + 2) continue;
        scene.remove(group);
        const geometries = new Set(group.children.map(mesh => mesh.geometry));
        geometries.delete(markerPanel);
        geometries.delete(markerPost);
        for (const geometry of geometries) geometry.dispose();
        active.delete(id);
      }
      for (let id = Math.max(0, index - 1); id <= index + 2; id++) {
        if (active.has(id)) continue;
        const feature = parkFeature(id);
        if (feature) active.set(id, makeFeature(feature));
      }
    },
  };
}
