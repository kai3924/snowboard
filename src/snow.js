import * as THREE from 'three';
import { createQuarterpipe, wallHeight } from './quarterpipe.js';

import {
  BASE_Z, RUN_LENGTH, SIDE_LIMIT, PISTE_WIDTH, POWDER_EDGE, PARK_START, PARK_END,
  pisteCenter, pisteCenterGLSL, blackRunGLSL, branchRunsGLSL, blackCenter, redCenter, needleCenter,
  BLACK_START, BLACK_END, RED_START, RED_END, NEEDLE_START, NEEDLE_END, powderAt, smooth,
} from './resort.js';

export { pisteCenter };

function roller(depth, crest, radius, height) {
  const position = (depth - crest) / radius;
  return height * Math.max(0, 1 - position * position) ** 3;
}

export function ground(x, z) {
  const depth = -z;
  const groomer = pisteCenter(z);
  const lateral = x - groomer;
  const powder = powderAt(x, z, groomer);
  const apron = Math.min(140, Math.max(0, depth - RUN_LENGTH + 100));
  const descent = 146 + 0.279 * Math.max(BASE_Z - 40, z) + 0.00101 * apron ** 2
    - 12 * smooth(115, 270, depth)
    - 20 * smooth(450, 612, depth)
    - 27 * smooth(755, 992, depth)
    - 15 * smooth(1150, 1335, depth)
    - 17 * smooth(1435, 1572, depth)
    - 26 * smooth(1767, 1940, depth)
    - 10.5 * smooth(2055, 2155, depth);
  const leeSlope = 5.3 * Math.sin(x * 0.023 + depth * 0.0032)
    + 2.7 * Math.sin(x * 0.040 - depth * 0.008);
  const mountain = smooth(20, 145, depth) * (1 - smooth(RUN_LENGTH - 160, RUN_LENGTH - 28, depth));
  const chute = depth > BLACK_START && depth < BLACK_END
    ? -15 * smooth(148, 274, depth) * (1 - smooth(394, BLACK_END, depth))
      * (1 - smooth(6.6, 34, Math.abs(x - blackCenter(z, groomer))))
    : 0;
  const red = depth > RED_START && depth < RED_END
    ? -12 * smooth(184, 294, depth) * (1 - smooth(500, RED_END, depth))
      * (1 - smooth(10, 30, Math.abs(x - redCenter(z, groomer))))
    : 0;
  const needle = depth > NEEDLE_START && depth < NEEDLE_END
    ? -24 * smooth(180, 270, depth) * (1 - smooth(289, NEEDLE_END, depth))
      * (1 - smooth(5, 22, Math.abs(x - needleCenter(z, groomer))))
    : 0;
  const drifts = .55 + .25 * Math.sin(x * .16 + z * .047)
    + .19 * Math.sin(x * .29 - z * .081) + .52 * smooth(20, 64, Math.abs(lateral));
  const sideRidge = 8 * smooth(SIDE_LIMIT - 23, SIDE_LIMIT + 38, Math.abs(x));
  const knolls = roller(depth, 343, 43, 1.45) + roller(depth, 678, 29, 1.3)
    + roller(depth, 1040, 51, 1.55);
  const optionalRoller = roller(depth, 806, 11.8, 1.05)
    * (1 - smooth(3, 14, Math.abs(lateral - 3)));
  return descent + mountain * leeSlope + chute + red + needle + drifts * powder + sideRidge + knolls + optionalRoller;
}

// The RGBA grain tile packs cloud-like snow variation, two intermediate
// scales and a field of individual crystals. All channels tile at the seam.
function makeGrain() {
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  function random(x, y, scale) {
    let n = Math.imul(x, 1597334677) ^ Math.imul(y, 3812015801) ^ Math.imul(scale, 123456791);
    n = Math.imul(n ^ (n >>> 16), 2246822519);
    return ((n ^ (n >>> 13)) >>> 0) / 4294967296;
  }
  function noise(x, y, scale) {
    const u = x * scale / size, v = y * scale / size;
    const i = Math.floor(u), j = Math.floor(v);
    const a = smooth(0, 1, u - i), b = smooth(0, 1, v - j);
    const l = random(i, j, scale), r = random((i + 1) % scale, j, scale);
    const t = random(i, (j + 1) % scale, scale), h = random((i + 1) % scale, (j + 1) % scale, scale);
    return (l + (r - l) * a) * (1 - b) + (t + (h - t) * a) * b;
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (x + size * y) * 4;
      data[i] = 255 * (0.53 * noise(x,y,4) + 0.31 * noise(x,y,8) + 0.16 * noise(x,y,16));
      data[i + 1] = 255 * (0.64 * noise(x,y,16) + 0.24 * noise(x,y,32) + 0.12 * noise(x,y,64));
      data[i + 2] = 255 * (0.57 * noise(x,y,32) + 0.43 * noise(x,y,64));
      data[i + 3] = 255 * random(x, y, 131);
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

// A moving, world-aligned height map describes the hollow under the edge
// (red) and the berm that the displaced snow builds beside it (green).
const TRACK_STEP = 0.065;
const TRACK_X = 1024, TRACK_Z = 2048;

function makeTrack() {
  const pixels = new Uint8Array(TRACK_X * TRACK_Z * 4);
  const tex = new THREE.DataTexture(pixels, TRACK_X, TRACK_Z);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  let prev = null;
  let clearedUntil = null;

  function clearRow(worldRow) {
    const start = (worldRow & (TRACK_Z - 1)) * TRACK_X * 4;
    pixels.fill(0, start, start + TRACK_X * 4);
    tex.addUpdateRange(start, TRACK_X * 4);
  }

  function stamp(x, z, heading, edge, powder) {
    const w = (powder ? 0.30 : 0.145) + 0.09 * (1 - Math.abs(edge));
    const tx = Math.cos(heading), tz = Math.sin(heading);
    const depth = (powder ? 0.98 : 0.56) * (0.72 + 0.28 * Math.abs(edge));
    const lipSide = edge < 0 ? 1 : -1;
    const col = Math.floor(x / TRACK_STEP), row = Math.floor(z / TRACK_STEP);
    const extent = Math.ceil((w + 0.17) / TRACK_STEP);
    for (let j = row - extent; j <= row + extent; j++) {
      const dz = (j + 0.5) * TRACK_STEP - z;
      const base = (j & (TRACK_Z - 1)) * TRACK_X;
      let first = TRACK_X, last = -1;
      for (let i = col - extent; i <= col + extent; i++) {
        const dx = (i + 0.5) * TRACK_STEP - x;
        const across = dx * tx + dz * tz;
        const along = -dx * tz + dz * tx;
        const lengthMask = 1 - smooth(0.07, 0.18, Math.abs(along));
        if (!lengthMask) continue;
        const cut = (1 - smooth(w * 0.22, w, Math.abs(across))) * lengthMask;
        const berm = (1 - smooth(0, 0.115, Math.abs(across * lipSide - w - 0.025))) * lengthMask;
        if (cut + berm < 0.01) continue;
        const c = i & (TRACK_X - 1);
        const p = (base + c) * 4;
        pixels[p] = Math.max(pixels[p], cut * depth * 255);
        pixels[p + 1] = Math.max(pixels[p + 1], berm * depth * (0.35 + 0.65 * Math.abs(edge)) * 255);
        first = Math.min(first, c); last = Math.max(last, c);
      }
      if (last >= first) tex.addUpdateRange((base + first) * 4, (last - first + 1) * 4);
    }
  }

  function update(s) {
    const ahead = Math.floor((s.z - 3) / TRACK_STEP);
    if (clearedUntil === null || Math.abs(ahead - clearedUntil) > TRACK_Z) clearedUntil = ahead + 100;
    if (ahead < clearedUntil) {
      for (let row = clearedUntil - 1; row >= ahead; row--) clearRow(row);
      clearedUntil = ahead;
      tex.needsUpdate = true;
    }
    if (!s.riding || s.airborne || s.onFeature || s.speed < 0.4) { prev = null; return; }
    const x = s.x - Math.sin(s.heading) * 0.35, z = s.z + Math.cos(s.heading) * 0.35;
    const dx = prev ? x - prev.x : 0, dz = prev ? z - prev.z : 0;
    const len = Math.hypot(dx, dz);
    const count = Math.max(1, Math.min(54, Math.ceil(len / 0.115)));
    for (let i = 1; i <= count; i++) {
      const t = (count - i) / count;
      stamp(x - dx * t, z - dz * t, s.heading, s.edge, s.powder);
    }
    tex.needsUpdate = true;
    prev = {x, z};
  }
  function reset() {
    prev = null; clearedUntil = null;
    pixels.fill(0); tex.clearUpdateRanges(); tex.needsUpdate = true;
  }
  return {tex, update, reset};
}

const trackMeta = `
  varying vec3 vSnow;
  uniform sampler2D snowTrace;
  uniform vec2 snowRider;
  const vec2 traceSize = vec2(${(TRACK_X * TRACK_STEP).toFixed(5)}, ${(TRACK_Z * TRACK_STEP).toFixed(5)});
  float traceWindow(vec2 p) {
    float tail = p.y - snowRider.y;
    float side = abs(p.x - snowRider.x);
    return smoothstep(-2.4,-1.5,tail) * (1.0-smoothstep(traceSize.y-7.0,traceSize.y-4.0,tail))
      * (1.0 - smoothstep(traceSize.x*.5-2.0,traceSize.x*.5,side));
  }
  float traceRelief(vec2 rg) { return rg.g * 0.13 - rg.r * 0.095; }
`;

function makeSnowMaterial(grain, track, riderPos) {
  const material = new THREE.MeshStandardMaterial({color: 0xffffff, roughness: 0.91, metalness: 0});
  material.name = 'Groomed corduroy, powder, and compressed snow';
  material.onBeforeCompile = shader => {
    shader.uniforms.snowGrain = {value: grain};
    shader.uniforms.snowTrace = {value: track};
    shader.uniforms.snowRider = {value: riderPos};
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + trackMeta)
      .replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vSnow = (modelMatrix * vec4(transformed, 1.)).xyz;
      `);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `
        #include <common>
        ${trackMeta}
        uniform sampler2D snowGrain;
        ${pisteCenterGLSL}
        ${blackRunGLSL}
        ${branchRunsGLSL}
        float lampPool(vec2 p) {
          float n = floor((p.y-8.)/52.+0.5);
          float z = 8.+52.*n;
          float side = 2.*mod(n,2.)-1.;
          vec2 delta = (p-vec2(centerLine(z)+side*10.9,z)) / vec2(8.1,10.2);
          float d = dot(delta,delta);
          return 1./((1.+d)*(1.+d));
        }
      `)
      .replace('#include <color_fragment>', `
        #include <color_fragment>
        vec2 p = vSnow.xz;
        vec4 broad = texture2D(snowGrain,p*.047);
        vec4 grain = texture2D(snowGrain,p*vec2(.33,.26));
        float groomer = centerLine(p.y);
        float lateral = p.x-groomer;
        float soft = smoothstep(${PISTE_WIDTH},${POWDER_EDGE},abs(lateral)+(broad.r-.5)*2.4);
        float lodgeApron = smoothstep(${RUN_LENGTH-112}.,${RUN_LENGTH-24}.,-p.y)
          * (1.-smoothstep(46.,77.,abs(p.x)));
        float parkSnow = smoothstep(${PARK_START}.,${PARK_START+25}.,-p.y)
          * (1.-smoothstep(${PARK_END-32}.,${PARK_END}.,-p.y)) * (1.-smoothstep(9.,16.,abs(lateral-23.)));
        soft *= (1.-max(blackRun(p,groomer),branchRuns(p,groomer))) * (1.-lodgeApron) * (1.-parkSnow);
        float depth = traceWindow(p);
        vec2 tc = p/traceSize;
        vec2 cut = texture2D(snowTrace,tc).rg * depth;
        float relief = traceRelief(cut);
        vec2 cutSlope = (vec2(traceRelief(texture2D(snowTrace,tc + vec2(1.0/${TRACK_X}.,0.)).rg),
                               traceRelief(texture2D(snowTrace,tc + vec2(0.,1.0/${TRACK_Z}. )).rg))*depth-relief) / ${TRACK_STEP};

        // Individual machine passes overlap and change direction gently
        // across a roller. Integrate the ridges when they fall below a pixel.
        float pass = lateral*.22 + .095*sin(.054*p.y) + .016*sin(.197*p.y);
        float shift = sin(6.283185*pass);
        float cord = (p.x-.54*centerLine(p.y)+.11*sin(.041*p.y)+.017*shift)*19.6;
        float ridgeFade = 1.0 - smoothstep(.16,.76,fwidth(cord));
        float ribs = (1.-soft)*(1.-cut.r)*ridgeFade;
        float phase = cord*6.283185;
        float ripple = .83*cos(phase) + .17*cos(2.*phase+.7);
        float cordSlope = (sin(phase)+.17*sin(2.*phase+.7))*ribs;
        float seamDist = abs(fract(pass+.5)-.5);
        float seam = (1.-smoothstep(.002,.017+min(.035,fwidth(pass)),seamDist))
          * (1.-soft) * (1.-smoothstep(.015,.10,fwidth(pass)));
        // Wind crust and grains sit on different scales from the corduroy.
        vec2 windAxes = mat2(.96,.28,-.28,.96) * p;
        vec2 driftUv = windAxes * vec2(.031,.080) + broad.rg*.017;
        vec4 drift = texture2D(snowGrain, driftUv);
        vec4 crust = texture2D(snowGrain, p*vec2(.67,.84));
        float windDepth = smoothstep(.30,.73,drift.r*.37 + drift.g*.63);
        float grainDepth = smoothstep(.43,.72,crust.g*.36+crust.b*.64);
        float lane = texture2D(snowGrain, vec2(p.x*.105,p.y*.010)).g-.5;

        vec3 albedo = mix(vec3(.75,.822,.945),vec3(.81,.875,.97),soft);
        albedo *= 1.+(broad.r-.5)*.17+(grain.b-.5)*.047
                    +lane*.074*(1.-soft)+ripple*.056*ribs-seam*.072;
        albedo *= 1.-mix(.21,.35,soft)*cut.r + .10*cut.g;
        albedo *= mix(vec3(1.), mix(vec3(.88,.92,.97),vec3(1.035,1.035,1.025),windDepth)
          * (1.+.068*(grainDepth-.5)), soft);
        diffuseColor.rgb *= albedo;
      `)
      .replace('#include <normal_fragment_maps>', `
        #include <normal_fragment_maps>
        vec2 grainslope = (grain.gb-.5) * mix(.09,.17,soft);
        vec2 crustSlope = vec2(texture2D(snowGrain,driftUv+vec2(.014,0.)).g,
          texture2D(snowGrain,driftUv+vec2(0.,.014)).g)-drift.g;
        vec2 powderSlope = soft*(mat2(.96,-.28,.28,.96)*crustSlope * .44 + (crust.gb-.5)*.13);
        vec2 reliefSlope = vec2(cordSlope*.22,0.) + grainslope + powderSlope - clamp(cutSlope,vec2(-.62),vec2(.62));
        normal = normalize(normal + mat3(viewMatrix)*vec3(reliefSlope.x,0.,reliefSlope.y));
      `)
      .replace('#include <opaque_fragment>', `
        float pool = lampPool(p);
        outgoingLight += vec3(.50,.235,.066)*pool*(1.+.11*cordSlope-.24*cut.r);
        float crystal = texture2D(snowGrain,p*1.82+vec2(.00034)*snowRider.y).a;
        float sparkle = smoothstep(.88,.99,crystal)*(1.-smoothstep(5.,21.,length(vViewPosition)));
        float crustSparkle = smoothstep(.69,.91,crust.a)*(1.-smoothstep(4.,19.,length(vViewPosition)));
        outgoingLight += vec3(.30,.32,.36)*sparkle*(.45+pool)
          + vec3(.13,.16,.20)*soft*crustSparkle;
        #include <opaque_fragment>
      `);
  };
  return material;
}

const CHUNK = 48;
const Z_STEPS = 60;
const LATERAL = [-264,-195,-160,-136,-114];
for (let i = -100; i < -24; i += 2) LATERAL.push(i);
for (let i = -24; i <= 24; i += 0.75) LATERAL.push(i);
LATERAL.push(...LATERAL.filter(i => i < -24).reverse().map(i => -i));
function makeChunk(material) {
  const count = LATERAL.length * (Z_STEPS + 1);
  const g = new THREE.BufferGeometry();
  const positions = new THREE.Float32BufferAttribute(new Float32Array(count * 3),3);
  const normals = new THREE.Float32BufferAttribute(new Float32Array(count * 3),3);
  g.setAttribute('position',positions); g.setAttribute('normal',normals);
  const faces = [];
  for (let j=0;j<Z_STEPS;j++) {
    for (let i=0;i<LATERAL.length-1;i++) {
      const a = j*LATERAL.length+i, b = a+LATERAL.length;
      faces.push(a,b,a+1,a+1,b,b+1);
    }
  }
  g.setIndex(faces);
  const mesh = new THREE.Mesh(g, material);
  mesh.name = 'Piste terrain'; mesh.receiveShadow = true;
  function move(chunkId) {
    const z0 = chunkId * CHUNK;
    let index = 0;
    for (let j=0;j<=Z_STEPS;j++) {
      const localZ = j*CHUNK/Z_STEPS, z = z0+localZ, center = pisteCenter(z);
      for (const offset of LATERAL) {
        const x = center+offset, y = ground(x,z);
        positions.setXYZ(index,x,y,localZ);
        const dx = (ground(x+.15,z)-ground(x-.15,z))/.3;
        const dz = (ground(x,z+.15)-ground(x,z-.15))/.3;
        const inv = 1/Math.hypot(dx,1,dz);
        normals.setXYZ(index++,-dx*inv,inv,-dz*inv);
      }
    }
    positions.needsUpdate = normals.needsUpdate = true;
    mesh.position.z=z0;
    g.computeBoundingSphere();
  }
  return {mesh,move};
}

const FLAKES = 900;
function makeSpray(scene) {
  const geometry = new THREE.BufferGeometry();
  const xyz = new Float32Array(FLAKES * 3);
  const velocity = new Float32Array(FLAKES * 3);
  const age = new Float32Array(FLAKES).fill(-1), life = new Float32Array(FLAKES);
  const size = new Float32Array(FLAKES), alpha = new Float32Array(FLAKES);
  const posAttr = new THREE.BufferAttribute(xyz,3).setUsage(THREE.DynamicDrawUsage);
  const alphaAttr = new THREE.BufferAttribute(alpha,1).setUsage(THREE.DynamicDrawUsage);
  const sizeAttr = new THREE.BufferAttribute(size,1).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position',posAttr); geometry.setAttribute('sprayAlpha',alphaAttr); geometry.setAttribute('spraySize',sizeAttr);
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: {screenHeight:{value:720}},
    vertexShader: `
      attribute float sprayAlpha;
      attribute float spraySize;
      uniform float screenHeight;
      varying float opacity;
      void main() {
        opacity = sprayAlpha;
        vec4 mv = modelViewMatrix * vec4(position,1.);
        gl_Position = projectionMatrix*mv;
        gl_PointSize = opacity < .002 ? 0. : clamp(spraySize*projectionMatrix[1][1]*screenHeight*.5/max(.1,-mv.z),1.,96.);
      }`,
    fragmentShader: `
      varying float opacity;
      void main() {
        vec2 p = gl_PointCoord*2.-1.;
        float r = length(p);
        float a = (1.-smoothstep(.12,1.,r))*opacity;
        if(a<.008) discard;
        gl_FragColor = vec4(mix(vec3(.62,.72,.86),vec3(1.13,1.16,1.2),.56-.4*p.y), a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const points = new THREE.Points(geometry,material);
  points.frustumCulled = false; points.renderOrder = 3; points.name='Snow spray';
  points.onBeforeRender = renderer => {
    material.uniforms.screenHeight.value = renderer.domElement.height;
  };
  scene.add(points);
  let cursor=0, credit=0;
  function update(s,dt) {
    const force = Math.max(Math.abs(s.edge), 0.9 * (s.brake || 0));
    const scale = Math.min(1.6,s.speed/14);
    if (s.riding && !s.airborne && !s.onFeature) {
      credit += dt * scale * (force ** 1.26 * 610 + (s.powder ? 220 : 6) + (s.landing || 0) * 980);
    }
    const h = s.heading, sx = Math.sin(h), cz = Math.cos(h);
    const sign = s.edge<0?1:-1;
    while (credit >= 1) {
      credit--; const i=cursor++%FLAKES, p=i*3;
      const a = Math.random(), b = Math.random(), c = Math.random();
      const alongBoard = -.48 + a * 1.23;
      const outward = (s.powder?.4:.2)+scale*(.2+force)*(2.4+3.9*b);
      xyz[p]=s.x-sx*alongBoard+cz*sign*.17;
      xyz[p+2]=s.z+cz*alongBoard+sx*sign*.17;
      xyz[p+1]=ground(xyz[p],xyz[p+2])+wallHeight(xyz[p],xyz[p+2])+.05;
      velocity[p]=cz*sign*outward + sx*(s.speed*.13-b);
      velocity[p+2]=sx*sign*outward - cz*(s.speed*.13-b);
      velocity[p+1]=.5+c*(1.5+force*3.9+(s.powder?1.1:0));
      age[i]=0; life[i]=.22+c*.54; size[i]=(.045+c*c*.34)*(s.powder?1.45:1);
    }
    let live=false;
    for (let i=0;i<FLAKES;i++) {
      if (age[i]<0) continue;
      const p=i*3; age[i]+=dt;
      if (age[i]>=life[i]) {age[i]=-1; alpha[i]=0; continue;}
      velocity[p+1]-=6.8*dt;
      xyz[p]+=velocity[p]*dt; xyz[p+1]+=velocity[p+1]*dt; xyz[p+2]+=velocity[p+2]*dt;
      if (xyz[p+1] < ground(xyz[p],xyz[p+2])+wallHeight(xyz[p],xyz[p+2])-.04) { age[i]=-1; alpha[i]=0; continue; }
      const t=age[i]/life[i];
      alpha[i]=.88*(1.-t*t);
      size[i]*=1+dt*1.25; live=true;
    }
    points.visible=live;
    posAttr.needsUpdate=alphaAttr.needsUpdate=sizeAttr.needsUpdate=true;
  }
  function reset() { age.fill(-1); alpha.fill(0); points.visible=false; credit=0; }
  return {update,reset};
}

export function createSnow(scene) {
  const track=makeTrack(), riderPos=new THREE.Vector2();
  const material=makeSnowMaterial(makeGrain(), track.tex, riderPos);
  createQuarterpipe(scene, ground, material);
  const chunks=new Map(), free=[], spray=makeSpray(scene);
  let last=null;
  function stream(z) {
    const index = Math.floor(z/CHUNK);
    if (index===last) return;
    last=index;
    const near=Math.max(Math.floor((BASE_Z-90)/CHUNK),index-11), far=Math.min(2,index+3);
    for (const [id,c] of chunks) {
      if (id<near || id>far) { chunks.delete(id); c.mesh.visible=false; free.push(c); }
    }
    for (let id=near;id<=far;id++) {
      if (chunks.has(id)) continue;
      const c=free.pop() || makeChunk(material);
      c.move(id); c.mesh.visible=true; if(!c.mesh.parent) scene.add(c.mesh);
      chunks.set(id,c);
    }
  }
  stream(0);
  return {
    update(s,dt) {
      riderPos.set(s.x,s.z); stream(s.z); track.update(s); spray.update(s,Math.min(.05,dt));
    },
    reset() { track.reset(); spray.reset(); riderPos.set(0,0); stream(0); }
  };
}
