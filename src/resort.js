export const RUN_LENGTH = 920;
export const BASE_Z = -RUN_LENGTH;
export const SIDE_LIMIT = 106;
export const LIFT_X = 79;
export const PISTE_WIDTH = 13.5;
export const POWDER_EDGE = 17.5;

export function smooth(from, to, value) {
  const t = Math.max(0, Math.min(1, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

// The groomer traverses both bowls and returns to the fall line above the lodge.
export function pisteCenter(z) {
  const depth = -z;
  return (36 * Math.sin(depth * 0.0105) + 15 * Math.sin(depth * 0.017))
    * smooth(48, 170, depth) * (1 - smooth(750, 891, depth));
}

export const pisteCenterGLSL = `
  float centerLine(float z) {
    float depth = -z;
    return (36.*sin(depth*.0105) + 15.*sin(depth*.017))
      * smoothstep(48.,170.,depth) * (1.-smoothstep(750.,891.,depth));
  }
`;

export function powderAt(x, z) {
  return smooth(PISTE_WIDTH, POWDER_EDGE, Math.abs(x - pisteCenter(z)))
    * (1 - smooth(820, 905, -z) * (1 - smooth(40, 70, Math.abs(x)))) * (1 - blackAt(x,z));
}

export const BLACK_START = 140;
export const BLACK_END = 420;

export function blackCenter(z) {
  const progress = (-z - BLACK_START) / (BLACK_END - BLACK_START);
  return -32 - 14 * Math.sin(Math.PI * progress);
}

export function blackAt(x, z) {
  const depth = -z;
  if (depth <= BLACK_START || depth >= BLACK_END) return 0;
  return smooth(BLACK_START, 160, depth) * (1 - smooth(391, BLACK_END, depth))
    * (1 - smooth(4.6, 8.5, Math.abs(x - blackCenter(z))));
}

export const blackRunGLSL = `
  float blackRun(vec2 p) {
    float depth = -p.y;
    float center = -32. - 14.*sin(3.14159265*(depth-140.)/280.);
    return smoothstep(140.,160.,depth)*(1.-smoothstep(391.,420.,depth))
      *(1.-smoothstep(4.6,8.5,abs(p.x-center)));
  }
`;
