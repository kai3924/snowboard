import { pisteCenter } from './resort.js';

export const SLALOM_START = 1518;
export const SLALOM_END = 2110;
export const gates = [0, -5, 5, -4.5, 5, -6, 5.5, -5, 4.5, -4, 0].map((offset,index) => {
  const z = -SLALOM_START - index * 55;
  return { z, x: pisteCenter(z) + offset, width: index === 0 || index === 10 ? 10 : 7.4 };
});

export function createSlalom() {
  let next=0, passed=0, points=0, streak=0, award=0;
  let startedAt=null, elapsed=0;

  function update(x0,z0,x1,z1,canScore,time0,time1) {
    award=0;
    while (next<gates.length && z1<=gates[next].z) {
      const gate=gates[next++];
      if (z0<gate.z || z0===z1) {
        streak=0;
        continue;
      }
      const fraction=(gate.z-z0)/(z1-z0);
      const crossingTime=time0+(time1-time0)*fraction;
      if (startedAt === null) startedAt=crossingTime;
      if (next === gates.length) elapsed=crossingTime-startedAt;
      const x=x0+(x1-x0)*fraction;
      if (canScore && Math.abs(x-gate.x)<=gate.width*.5) {
        passed++;
        streak++;
        award+=100+Math.min(5,streak-1)*20;
        if (passed===gates.length) award+=350;
      } else {
        streak=0;
      }
    }
    if (startedAt !== null && next<gates.length) elapsed=time1-startedAt;
    points+=award;
  }

  return {
    update,
    reset() { next=passed=points=streak=award=elapsed=0; startedAt=null; },
    get passed() { return passed; },
    get points() { return points; },
    get award() { return award; },
    get elapsed() { return elapsed; },
  };
}
