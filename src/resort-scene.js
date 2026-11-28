import {
  BoxGeometry, CanvasTexture, Color, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  PlaneGeometry, Shape, ShapeGeometry, SRGBColorSpace,
} from 'three';
import { ground } from './snow.js';
import { WALL_START } from './quarterpipe.js';
import { gates, SLALOM_START } from './slalom.js';
import { BASE_Z, RUN_LENGTH, PARK_START, LIFT_X, PISTE_WIDTH, BLACK_START, BLACK_END, RED_START, RED_END, NEEDLE_START, NEEDLE_END, blackCenter, redCenter, needleCenter, pisteCenter } from './resort.js';

export function createResortScene(scene) {
  const timber = new MeshStandardMaterial({ color: 0x634739, roughness: 0.93 });
  const stone = new MeshStandardMaterial({ color: 0x565f69, roughness: 0.89 });
  const roofing = new MeshStandardMaterial({ color: 0x263745, roughness: 0.84 });
  const snow = new MeshStandardMaterial({ color: 0xd8e4f0, roughness: 0.88 });
  const window = new MeshBasicMaterial({ color: new Color(1.20, 0.66, 0.34) });
  const iceBlue = new MeshStandardMaterial({ color: 0x17688d, roughness: 0.8, emissive: 0x08324f });
  const red = new MeshStandardMaterial({ color: 0xa74640, roughness: .8 });
  const black = new MeshStandardMaterial({ color: 0x1f2838, roughness: 0.8 });
  const tealGate = new MeshStandardMaterial({ color: 0x4dabad, emissive: 0x113d44, roughness: .82 });
  const orangeGate = new MeshStandardMaterial({ color: 0xef8453, emissive: 0x602b18, roughness: .82 });
  const poleGeometry = new BoxGeometry(.055, 1.16, .055);
  const flagGeometry = new BoxGeometry(.24, .26, .035);
  const obstacleFootprints = [];

  function box(group, material, size, x, y, z) {
    const mesh = new Mesh(new BoxGeometry(...size), material);
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  }

  function sign(group, line, sub, x, y, z, width, height, tint) {
    const canvas = document.createElement('canvas');
    canvas.width = 768;
    canvas.height = 192;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = tint;
    ctx.fillRect(0, 0, 768, 192);
    ctx.strokeStyle = '#ffffff73';
    ctx.lineWidth = 2;
    ctx.strokeRect(10, 10, 748, 172);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff8ea';
    ctx.font = (line.length > 16 ? 'bold 46px sans-serif' : 'bold 57px sans-serif');
    ctx.fillText(line, 384, sub ? 85 : 117);
    if (sub) {
      ctx.fillStyle = '#d3e7ef';
      ctx.font = '29px sans-serif';
      ctx.fillText(sub, 384, 140);
    }
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    const mesh = new Mesh(new PlaneGeometry(width, height), new MeshBasicMaterial({ map: texture }));
    mesh.position.set(x, y, z);
    group.add(mesh);
  }

  function lodge(x, z, width, depth, label, angle = 0) {
    const building = new Group();
    building.position.set(x, ground(x, z) - .18, z);
    building.rotation.y = angle;
    scene.add(building);
    obstacleFootprints.push({ x, z, halfWidth: width * .52, halfDepth: depth * .57 });
    box(building, stone, [width, 1.1, depth], 0, 0.53, 0);
    box(building, timber, [width, 3.3, depth], 0, 2.45, 0);
    const eave = 4.1;
    const halfSpan = width * .5 + .7;
    const pitch = .235;
    const ridge = eave + halfSpan * Math.tan(pitch);
    const gable = new Shape().moveTo(-width * .5, eave)
      .lineTo(width * .5, eave).lineTo(0, ridge - .04).closePath();
    const gableGeometry = new ShapeGeometry(gable);
    for (const side of [-1, 1]) {
      const span = halfSpan / Math.cos(pitch);
      const roof = box(building, roofing, [span + .08, .24, depth + 1.65],
        side * halfSpan * .5, (ridge + eave) * .5, 0);
      const cap = box(building, snow, [span, .19, depth + 1.59],
        side * halfSpan * .5, (ridge + eave) * .5 + .21, 0);
      roof.rotation.z = cap.rotation.z = -pitch * side;
      const wall = new Mesh(gableGeometry, timber);
      wall.position.z = side * depth * .50;
      wall.rotation.y = side < 0 ? Math.PI : 0;
      building.add(wall);
      for (let i = -1; i <= 1; i++) {
        const z = i * depth * .27;
        box(building, roofing, [.08, 1.64, depth * .20], side * (width / 2 + .025), 2.55, z);
        box(building, window, [.045, 1.40, depth * .18], side * (width / 2 + .073), 2.55, z);
      }
    }
    const front = depth / 2;
    for (let i = 0; i < 6; i++) {
      const wx = (i - 2.5) * width / 6.35;
      box(building, roofing, [1.23, 1.55, .075], wx, 2.52, front + .043);
      box(building, window, [1.04, 1.38, .06], wx, 2.52, front + .074);
      box(building, timber, [.077, 1.43, .04], wx, 2.52, front + .12);
    }
    for (let i = -1; i <= 1; i++) {
      box(building, timber, [.20, 3.60, .20], i * width * .41, 1.75, front + 1.55);
    }
    box(building, roofing, [width + .4, .18, 2.25], 0, 3.54, front + .8);
    box(building, snow, [width + .4, .14, 2.25], 0, 3.69, front + .8);
    sign(building, label, '', 0, 4.06, front + .10, width * .60, .84, '#223747');
    box(building, stone, [.83, 2.01, .86], width * .30, 5.16, -.7);
  }

  function trailSign(x, z, label, directions, tint = '#234c64', width = 4.6) {
    const marker = new Group();
    marker.position.set(x, ground(x, z), z);
    scene.add(marker);
    for (const side of [-1, 1]) {
      box(marker, timber, [.14, 2.58, .14], side * width * .41, 1.15, 0);
    }
    box(marker, roofing, [width, 1.15, .13], 0, 1.96, 0);
    box(marker, snow, [width + .16, .08, .21], 0, 2.56, 0);
    sign(marker, label, directions, 0, 1.96, .071, width - .1, 1.06, tint);
  }

  lodge(-24, -6, 12, 9, 'SUMMIT HUT');
  lodge(LIFT_X, -22, 14, 11, 'SUMMIT LIFT');
  lodge(pisteCenter(-712) - 24, -712, 10, 8, 'TIMBERLINE PATROL', .22);
  lodge(-26, BASE_Z - 17, 27, 15, 'AFTERLIGHT LODGE', .26);
  lodge(23, BASE_Z - 22, 17, 11, 'RENTALS', -.22);
  lodge(LIFT_X, BASE_Z - 5, 19, 12, 'BASE LIFT');

  trailSign(-7.6, -18, 'AFTERLIGHT BASIN', `BASE  •  ${(RUN_LENGTH/1000).toFixed(2)} km`, '#234c64', 5.9);
  trailSign(-8.5, -73, '←  RAVEN CHUTE', 'BLACK DIAMOND', '#222b39', 5.1);
  trailSign(9.5, -73, 'SUNDOWN RIDGE  →', 'RED RUN', '#753636', 5.3);
  trailSign(pisteCenter(-122) + 10.5, -122, 'BLUE RUN', 'FOLLOW THE BLUE MARKERS');
  trailSign(blackCenter(-124) - 6, -124, '◆  RAVEN CHUTE', 'LEFT  •  BLACK DIAMOND', '#222b39', 5.9);
  trailSign(redCenter(-156) + 11, -156, 'SUNDOWN RIDGE', 'RED RUN  •  STEEP TRAVERSE', '#753636', 5.6);
  trailSign(blackCenter(-170) - 11, -170, '◆◆  THE NEEDLE', 'LEFT  •  VERY STEEP', '#222b39', 5.2);
  trailSign(needleCenter(-213) - 7, -213, '◆◆  THE NEEDLE', 'STEEPEST DESCENT', '#222b39', 5.2);
  trailSign(blackCenter(-163) - 8.5, -163, '◆  RAVEN CHUTE', 'STEEP DESCENT', '#222b39');
  trailSign(blackCenter(-WALL_START) - 8.5, -WALL_START + 8, 'RAVEN WALL', 'QUARTERPIPE  ←', '#222b39', 4.2);
  trailSign(pisteCenter(-224) + 13, -224, 'BLUE RUN', 'FOLLOW THE BLUE MARKERS');
  trailSign(pisteCenter(-398) + 12.5, -398, 'EAST BOWL', 'UNGROOMED  →', '#535178');
  trailSign(pisteCenter(-735) - 12, -735, 'TIMBERLINE', 'BLUE RUN  •  BASE AREA');
  trailSign(pisteCenter(-PARK_START) + 15, -PARK_START, 'MEADOW PARK', 'JUMPS  •  ROLLERS  •  BOXES  →', '#70503b');
  trailSign(pisteCenter(-SLALOM_START+26) - 9.5, -SLALOM_START+26,
    'LOWER GLADES', 'SLALOM  •  RIDE THROUGH THE GATES', '#234c64', 6.4);
  trailSign(pisteCenter(BASE_Z+200) - 11, BASE_Z+200, 'BASE AREA', 'LODGE  •  CHAIRLIFT');
  trailSign(-9, BASE_Z + 43, 'SLOW', 'BASE AREA', '#83462e', 3.6);

  const finish = new Group();
  finish.position.set(0, ground(0, BASE_Z - 1), BASE_Z - 1);
  scene.add(finish);
  for (const x of [-8, 8]) {
    box(finish, timber, [.32, 5.4, .34], x, 2.5, 0);
    box(finish, snow, [.42, .10, .44], x, 5.27, 0);
  }
  box(finish, roofing, [16.2, 1.08, .30], 0, 4.63, 0);
  sign(finish, 'AFTERLIGHT BASE', 'LODGE  •  LIFTS  •  RENTALS', 0, 4.63, .16, 15.8, 1.05, '#284b61');

  function markTrail(center, width, start, end, spacing, color) {
    for (let z = start; z > end; z -= spacing) {
      for (const side of [-1, 1]) {
        const x = center(z) + width * side;
        const y = ground(x, z);
        const pole = new Mesh(poleGeometry, roofing);
        const flag = new Mesh(flagGeometry, color);
        pole.position.set(x, y + .58, z);
        flag.position.set(x, y + 1.05, z + .025);
        if (color === black) flag.rotation.z = Math.PI / 4;
        scene.add(pole, flag);
      }
    }
  }

  markTrail(pisteCenter, PISTE_WIDTH, -23, BASE_Z + 48, 35, iceBlue);
  markTrail(blackCenter, 6.2, -BLACK_START - 6, -BLACK_END + 16, 26, black);
  markTrail(redCenter, 9.2, -RED_START - 16, -RED_END + 38, 35, red);
  markTrail(needleCenter, 5.1, -NEEDLE_START - 22, -NEEDLE_END + 24, 24, black);

  const gateFlag = new BoxGeometry(.92, 1.03, .062);
  for (const [index, gate] of gates.entries()) {
    const color = index % 2 ? orangeGate : tealGate;
    const posts = new Group();
    posts.name = 'Slalom gate ' + (index+1);
    for (const side of [-1,1]) {
      const x = gate.x + side * gate.width * .5;
      const y = ground(x,gate.z);
      box(posts, roofing, [.12,3.2,.12], x, y+1.6, gate.z);
      const flag = new Mesh(gateFlag,color);
      flag.position.set(x+side*.47,y+2.69,gate.z+.03);
      posts.add(flag);
    }
    scene.add(posts);
  }

  return {
    collides(x, z) {
      return obstacleFootprints.some(obstacle => Math.abs(x - obstacle.x) < obstacle.halfWidth &&
        Math.abs(z - obstacle.z) < obstacle.halfDepth);
    },
  };
}
