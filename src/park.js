import { BoxGeometry, BufferGeometry, Float32BufferAttribute, Group, MathUtils, Mesh, MeshStandardMaterial } from 'three';
import { ground, pisteCenter } from './snow.js';
import { PARK_START, PARK_END, smooth } from './resort.js';

export const parkFeatures = [
  { kind: 'kicker', startZ: -975, offset: 17, approach: 8.5, deck: 0, height: 1.20, width: 2.7 },
  { kind: 'rollers', startZ: -1000, offset: 29, approach: 24, deck: 0, height: 1.31, width: 4.2 },
  { kind: 'step-up', startZ: -1041, offset: 19, approach: 11.5, deck: 0, height: 2.02, width: 3.5 },
  { kind: 'spine', startZ: -1088, offset: 30, approach: 24, deck: 0, height: 1.75, width: 4.4 },
  { kind: 'tabletop', startZ: -1126, offset: 21, approach: 12, deck: 5, height: 2.25, width: 4.2 },
  { kind: 'box', startZ: -1172, offset: 17, approach: 5, deck: 7.5, height: .71, width: 1.8, deckHalf: .49 },
  { kind: 'rail', startZ: -1203, offset: 29, approach: 5, deck: 10, height: .86, width: 1.5, deckHalf: .25 },
];

function centerAt(feature, z) {
  return pisteCenter(z) + feature.offset;
}

const landingGap = 4.0;
const landingLength = 14;
function rise(feature, z, across) {
  const { approach, deck, height, width, kind, deckHalf, startZ } = feature;
  const along = startZ - z;
  if (along < 0) return 0;
  if (kind === 'step-up' && along >= approach + landingGap) {
    const intoLanding = along - approach - landingGap;
    if (intoLanding > landingLength) return 0;
    const lip = startZ - approach;
    const landingHeight = ground(centerAt(feature, lip), lip) + height + .22 - ground(centerAt(feature, z), z);
    return Math.max(0, landingHeight) * smooth(0, 1.6, intoLanding)
      * (1 - smooth(4, landingLength, intoLanding)) * (1 - smooth(width * .8, width * 1.3, Math.abs(across)));
  }
  if (along > approach + deck) return 0;
  if (along > approach && deckHalf) return Math.abs(across) <= deckHalf + .09 ? height : 0;

  const progress = Math.min(1, along / approach);
  const halfWidth = deckHalf ? MathUtils.lerp(width, deckHalf, progress) : width;
  const shoulder = 1 - smooth(kind === 'spine' ? 0 : halfWidth * .70, halfWidth, Math.abs(across));
  const profile = kind === 'rollers' ? Math.sin(progress * Math.PI * 2) ** 2
    : kind === 'spine' ? Math.sin(progress * Math.PI) ** 2 : progress ** 1.85;
  return height * profile * shoulder;
}

export function parkRise(x, z) {
  if (-z < PARK_START || -z > PARK_END) return 0;
  for (const feature of parkFeatures) {
    if (z <= feature.startZ && z > feature.startZ - 37) {
      const height = rise(feature, z, x - centerAt(feature, z));
      if (height > 0) return height;
    }
  }
  return 0;
}

export function atSlideFeature(x, z) {
  if (-z < PARK_START || -z > PARK_END) return false;
  return parkFeatures.some(feature => feature.deckHalf && z <= feature.startZ &&
    z >= feature.startZ-feature.approach-feature.deck && Math.abs(x-centerAt(feature,z)) < feature.width);
}

export function createPark(scene) {
  const snow = new MeshStandardMaterial({ color: 0xd4deec, roughness: 0.89 });
  const steel = new MeshStandardMaterial({ color: 0xb8c5d5, roughness: 0.32, metalness: 0.52 });
  const boxTop = new MeshStandardMaterial({ color: 0xb9e0e4, roughness: 0.38, metalness: 0.12 });
  const support = new MeshStandardMaterial({ color: 0x233548, roughness: 0.61 });
  const orange = new MeshStandardMaterial({ color: 0xf46d32, emissive: 0x8f2309, emissiveIntensity: 0.22 });
  const easy = new MeshStandardMaterial({ color: 0x68aab7, emissive: 0x06495c, emissiveIntensity: 0.16 });
  const markerPanel = new BoxGeometry(0.44, 0.28, 0.06);
  const markerPost = new BoxGeometry(0.044, 1.05, 0.044);

  function box(parent, geometry, material, x, y, z) {
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x,y,z);
    parent.add(mesh);
    return mesh;
  }

  function snowStamp(group, feature, from, to, width) {
    const rows = Math.ceil((to - from) * 2.2), columns = 22;
    const vertices = [], indices = [];
    for (let row = 0; row <= rows + 1; row++) {
      const skirt = row === rows + 1;
      const along = from + Math.min(row, rows) / rows * (to - from);
      const z = feature.startZ - along;
      const half = feature.deckHalf ? MathUtils.lerp(width, feature.deckHalf, along / feature.approach) : width;
      for (let column = 0; column <= columns; column++) {
        const offset = (2 * column / columns - 1) * half;
        const x = centerAt(feature, z) + offset;
        const height = skirt ? -0.04 : rise(feature, z, offset) + 0.02;
        vertices.push(x, ground(x, z) + height, z);
        if (row && column) {
          const a = row * (columns + 1) + column, b = a - columns - 1;
          indices.push(b-1,b,a-1,b,a,a-1);
        }
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const mesh = new Mesh(geometry, snow);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    group.add(mesh);
  }

  for (const feature of parkFeatures) {
    const group = new Group();
    group.name = 'Meadow Park ' + feature.kind;
    const { startZ, approach, width, deck, deckHalf, kind, height } = feature;
    snowStamp(group, feature, 0, approach + (deckHalf ? 0 : deck), width);
    if (kind === 'step-up') {
      snowStamp(group, feature, approach + landingGap, approach + landingGap + landingLength, width * 1.3);
    }
    if (deckHalf) {
      const sections = Math.ceil(deck / 1.12), segment = deck / sections;
      const thickness = kind === 'box' ? .17 : .09;
      const deckGeometry = new BoxGeometry(deckHalf * 2, thickness, segment + .012);
      const legGeometry = new BoxGeometry(kind === 'box' ? .74 : .13, height, .20);
      for (let i = 0; i < sections; i++) {
        const z = startZ - approach - segment * (i + .5), x = centerAt(feature,z);
        const y = ground(x,z);
        const ahead = centerAt(feature,z - .45), behind = centerAt(feature,z + .45);
        const mesh = box(group, deckGeometry, kind === 'box' ? boxTop : steel, x, y+height-thickness*.5, z);
        mesh.rotation.set(-Math.atan2(ground(behind,z + .45)-ground(ahead,z - .45),.9),
          -Math.atan2(ahead-behind,.9),0,'YXZ');
        if (i % 3 === 1) box(group,legGeometry,support,x,y+height*.48,z);
      }
    }
    const flags = kind === 'box' || kind === 'rollers' || kind === 'kicker' ? easy : orange;
    for (const side of [-1,1]) {
      const x = centerAt(feature,startZ) + side * (width + .32), y = ground(x,startZ);
      box(group, markerPost, support, x, y+.47, startZ);
      box(group, markerPanel, flags, x, y+.96, startZ);
    }
    scene.add(group);
  }
}
