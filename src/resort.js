export const RUN_LENGTH = 2250;
export const BASE_Z = -RUN_LENGTH;
export const SIDE_LIMIT = 116;
export const LIFT_X = 94;
export const PISTE_WIDTH = 12.5;
export const POWDER_EDGE = 17.5;
export const BLACK_START = 115;
export const BLACK_END = 514;
export const PARK_START = 945;
export const PARK_END = 1270;

export function smooth(from, to, value) {
  const t = Math.max(0, Math.min(1, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

// Wide traverses step down the mountain through meadows and sheltered glades.
const traverses = [
  [48, 218, 34],
  [226, 522, -69],
  [570, 855, 83],
  [910, 1165, -75],
  [1220, 1398, 27],
  [1420, 1590, 29],
  [1602, 1800, -57],
  [1812, 2020, 65],
  [2040, 2206, -37],
];

export function pisteCenter(z) {
  const depth = -z;
  let center = 0;
  for (const [from, to, distance] of traverses) center += distance * smooth(from, to, depth);
  return center;
}

const decimal = n => n.toFixed(1);
export const pisteCenterGLSL = `
  float centerLine(float z) {
    float depth = -z;
    return ${traverses.map(([from,to,distance]) =>
      `(${decimal(distance)}*smoothstep(${decimal(from)},${decimal(to)},depth))`).join(' + ')};
  }
`;

export function blackCenter(z, groomer = pisteCenter(z)) {
  const depth = -z;
  return groomer - 53 * smooth(84, 197, depth) * (1 - smooth(388, BLACK_END, depth));
}

export function blackAt(x, z, groomer = pisteCenter(z)) {
  const depth = -z;
  if (depth <= BLACK_START || depth >= BLACK_END) return 0;
  return smooth(BLACK_START, 164, depth) * (1 - smooth(456, BLACK_END, depth))
    * (1 - smooth(5.8, 9.8, Math.abs(x - blackCenter(z, groomer))));
}

export const blackRunGLSL = `
  float blackRun(vec2 p, float groomer) {
    float depth = -p.y;
    float center = groomer - 53.*smoothstep(84.,197.,depth)*(1.-smoothstep(388.,${decimal(BLACK_END)},depth));
    return smoothstep(${decimal(BLACK_START)},164.,depth)*(1.-smoothstep(456.,${decimal(BLACK_END)},depth))
      *(1.-smoothstep(5.8,9.8,abs(p.x-center)));
  }
`;

export function powderAt(x, z, groomer = pisteCenter(z)) {
  const depth = -z;
  const lateral = x - groomer;
  const apron = smooth(RUN_LENGTH - 112, RUN_LENGTH - 24, depth) * (1 - smooth(46, 77, Math.abs(x)));
  const park = smooth(PARK_START, PARK_START + 25, depth) * (1 - smooth(PARK_END - 32, PARK_END, depth))
    * (1 - smooth(9, 16, Math.abs(lateral - 23)));
  return smooth(PISTE_WIDTH, POWDER_EDGE, Math.abs(lateral)) * (1 - apron)
    * (1 - Math.max(blackAt(x, z, groomer), redAt(x, z, groomer), needleAt(x, z, groomer))) * (1 - park);
}

export const RED_START = 118;
export const RED_END = 779;
export const NEEDLE_START = 174;
export const NEEDLE_END = 513;

export function redCenter(z, groomer = pisteCenter(z)) {
  const depth = -z;
  const split = smooth(88, 205, depth) * (1 - smooth(645, RED_END, depth));
  return groomer + (66 - groomer) * split;
}

export function needleCenter(z, groomer = pisteCenter(z)) {
  const depth = -z;
  return blackCenter(z, groomer) - 37 * smooth(153, 232, depth) * (1 - smooth(367, NEEDLE_END, depth));
}

export function redAt(x, z, groomer = pisteCenter(z)) {
  const depth = -z;
  if (depth <= RED_START || depth >= RED_END) return 0;
  return smooth(RED_START, 165, depth) * (1 - smooth(729, RED_END, depth))
    * (1 - smooth(8, 13, Math.abs(x - redCenter(z, groomer))));
}

export function needleAt(x, z, groomer = pisteCenter(z)) {
  const depth = -z;
  if (depth <= NEEDLE_START || depth >= NEEDLE_END) return 0;
  return smooth(NEEDLE_START, 212, depth) * (1 - smooth(461, NEEDLE_END, depth))
    * (1 - smooth(4.8, 8.2, Math.abs(x - needleCenter(z, groomer))));
}

export const branchRunsGLSL = `
  float branchRuns(vec2 p, float groomer) {
    float depth = -p.y;
    float red = groomer+(66.-groomer)*smoothstep(88.,205.,depth)*(1.-smoothstep(645.,779.,depth));
    float black = groomer-53.*smoothstep(84.,197.,depth)*(1.-smoothstep(388.,514.,depth));
    float needle = black-37.*smoothstep(153.,232.,depth)*(1.-smoothstep(367.,513.,depth));
    float redGroom = smoothstep(118.,165.,depth)*(1.-smoothstep(729.,779.,depth))
      *(1.-smoothstep(8.,13.,abs(p.x-red)));
    float needleGroom = smoothstep(174.,212.,depth)*(1.-smoothstep(461.,513.,depth))
      *(1.-smoothstep(4.8,8.2,abs(p.x-needle)));
    return max(redGroom,needleGroom);
  }
`;
