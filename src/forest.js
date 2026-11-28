import * as THREE from 'three'
import { BASE_Z, BLACK_START, BLACK_END, PARK_START, PARK_END, blackCenter, needleAt, redAt } from './resort.js'
import spruceAtlas from './assets/frost-spruce.webp'

// Each cell in this original, generated atlas contains a full-sized snow-covered
// spruce. The bottom row has less accumulated snow for the deeper tree line.
const treeAspect = [0.382, 0.527, 0.496, 0.352, 0.475, 0.58, 0.481, 0.473]
const bandLength = 18
const capacity = 1800
const lampCount = 19

function random(band, seed) {
  let value = Math.imul(band + 25132201, 0x85ebca6b) ^ Math.imul(seed + 773, 0xc2b2ae35)
  value = Math.imul(value ^ (value >>> 16), 0x27d4eb2d)
  return ((value ^ (value >>> 15)) >>> 0) / 4294967296
}

function field(geometry, name, width, count) {
  const attribute = new THREE.InstancedBufferAttribute(new Float32Array(count * width), width)
  attribute.setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute(name, attribute)
  return attribute
}

function rectangle() {
  const shape = new THREE.InstancedBufferGeometry()
  const plane = new THREE.PlaneGeometry(1, 1)
  shape.index = plane.index
  shape.setAttribute('position', plane.attributes.position)
  shape.setAttribute('uv', plane.attributes.uv)
  shape.instanceCount = 0
  return shape
}

function makeTrees(scene) {
  const geometry = rectangle()
  const locations = field(geometry, 'locations', 4, capacity)
  const species = field(geometry, 'species', 4, capacity)
  const texture = new THREE.TextureLoader().load(spruceAtlas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4

  const material = new THREE.ShaderMaterial({
    uniforms: { atlas: { value: texture } },
    vertexShader: `
      attribute vec4 locations;
      attribute vec4 species;
      varying vec2 leafUv;
      varying float lampLight;
      varying float brightness;
      varying float branchHeight;
      void main() {
        vec3 delta = cameraPosition - locations.xyz;
        vec3 right = normalize(vec3(delta.z, 0., -delta.x));
        float height = locations.w;
        float cell = abs(species.y) - 1.;
        float direction = sign(species.y);
        vec3 p = locations.xyz + right * position.x * species.x;
        p.y += uv.y * height;
        vec2 mapped = vec2(direction > 0. ? uv.x : 1.-uv.x, uv.y);
        mapped = (vec2(6., 8.) + mapped * vec2(500.,1008.)) / vec2(512.,1024.);
        leafUv = (mapped + vec2(mod(cell,4.), cell < 4. ? 1. : 0.)) / vec2(4., 2.);
        lampLight = species.z;
        brightness = species.w;
        branchHeight = uv.y;
        gl_Position = projectionMatrix * viewMatrix * vec4(p,1.);
      }
    `,
    fragmentShader: `
      uniform sampler2D atlas;
      varying vec2 leafUv;
      varying float lampLight;
      varying float brightness;
      varying float branchHeight;
      void main() {
        vec4 leaf = texture2D(atlas,leafUv);
        if (leaf.a < 0.42) discard;
        // The atlas supplies high-frequency branch occlusion and rim lighting.
        // The pool of each floodlight is strongest on its mid-height boughs.
        vec3 dusk = vec3(0.75,0.81,0.96) * (brightness * mix(.80,1.05,branchHeight));
        float lamp = lampLight * (.25 + .75 * (1.-abs(2.*branchHeight-1.)));
        vec3 light = dusk + vec3(1.46,.78,.21) * lamp;
        gl_FragColor = vec4(leaf.rgb * light,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'Rime-covered and sheltered spruce stands'
  mesh.frustumCulled = false
  scene.add(mesh)
  return { geometry, locations, species }
}

function makeGroundShadows(scene) {
  const geometry = rectangle()
  const roots = field(geometry, 'roots', 4, capacity)
  const gradients = field(geometry, 'gradients', 2, capacity)
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
    vertexShader: `
      attribute vec4 roots;
      attribute vec2 gradients;
      varying vec2 shadowUv;
      void main() {
        vec2 p = position.xy * roots.w;
        p.x *= 1.18;
        p.y *= .78;
        p.x += p.y * .42;
        vec3 world = roots.xyz + vec3(p.x, dot(p, gradients)+.035,p.y);
        shadowUv = uv * 2.-1.;
        gl_Position = projectionMatrix * viewMatrix * vec4(world,1.);
      }
    `,
    fragmentShader: `
      varying vec2 shadowUv;
      void main() {
        float radius = dot(shadowUv,shadowUv);
        float opacity = .29 * pow(max(0.,1.-radius),2.);
        if (opacity < .008) discard;
        gl_FragColor = vec4(.062,.092,.145,opacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  })
  const mesh = new THREE.Mesh(geometry,material)
  mesh.name = 'Spruce contact shadows'
  mesh.frustumCulled = false
  mesh.renderOrder = 1
  scene.add(mesh)
  return { geometry, roots, gradients }
}

function makeLamps(scene) {
  const parts = []
  const darkSteel = new THREE.MeshStandardMaterial({ color: 0x384450, metalness: .48, roughness: .48 })
  const zinc = new THREE.MeshStandardMaterial({ color: 0x81878c, metalness: .38, roughness: .57 })
  const padding = new THREE.MeshStandardMaterial({ color: 0x384b55, roughness: .9 })
  const snow = new THREE.MeshStandardMaterial({ color: 0xd6ddeb, roughness: .83 })
  const bulb = new THREE.MeshBasicMaterial({ color: new THREE.Color(4.25,2.65,1.10) })
  function part(geometry, material, n = 1) {
    const mesh = new THREE.InstancedMesh(geometry,material,lampCount*n)
    mesh.count = 0
    mesh.frustumCulled = false
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    scene.add(mesh)
    parts.push(mesh)
    return mesh
  }

  const pole = part(new THREE.CylinderGeometry(.067,.126,1,9),zinc)
  const pad = part(new THREE.CylinderGeometry(.22,.25,1,8),padding)
  const arm = part(new THREE.CylinderGeometry(.055,.066,1,8),zinc)
  const housing = part(new THREE.BoxGeometry(.38,.18,.65), darkSteel)
  const cap = part(new THREE.BoxGeometry(.40,.054,.67), snow)
  const lens = part(new THREE.BoxGeometry(.34,.045,.59),bulb)
  const d = new THREE.Object3D()
  const v = new THREE.Vector3()
  const up = new THREE.Vector3(0,1,0)
  function tube(mesh,a,b) {
    v.subVectors(b,a)
    d.position.copy(a).addScaledVector(v,.5)
    d.scale.set(1,v.length(),1)
    d.quaternion.setFromUnitVectors(up,v.normalize())
    d.updateMatrix()
    mesh.setMatrixAt(mesh.count++,d.matrix)
  }
  function box(mesh,x,y,z,tilt) {
    d.position.set(x,y,z)
    d.rotation.set(0,0,tilt)
    d.scale.setScalar(1)
    d.updateMatrix()
    mesh.setMatrixAt(mesh.count++,d.matrix)
  }

  const glowGeo = rectangle()
  const lights = field(glowGeo,'lightOrigin',3,lampCount)
  const glowMaterial = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute vec3 lightOrigin;
      varying vec2 glowUv;
      void main(){
        vec4 p=viewMatrix * vec4(lightOrigin,1.);
        p.xy += position.xy * 4.7;
        glowUv=uv*2.-1.;
        gl_Position=projectionMatrix*p;
      }
    `,
    fragmentShader: `
      varying vec2 glowUv;
      void main() {
        float r=length(glowUv);
        if(r>1.) discard;
        float bloom=exp(-r*6.5)*.53+exp(-r*r*390.)*.52+exp(-r*2.)*.042;
        gl_FragColor=vec4(1.0,.63,.27,bloom*(1.-smoothstep(.66,1.,r)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  })
  const halos = new THREE.Mesh(glowGeo,glowMaterial)
  halos.frustumCulled = false
  halos.renderOrder = 3
  scene.add(halos)
  const local = [new THREE.PointLight(0xffcd86,110,25,2),new THREE.PointLight(0xffcd86,110,25,2)]
  scene.add(...local)
  const activeLights = []
  function rebuild(from,to,ground,center) {
    activeLights.length = 0
    for (const mesh of parts) mesh.count=0
    for (let n = from; n <= to && activeLights.length < lampCount; n++) {
      const z = 8+n*52
      const side = n%2===0 ? -1 : 1
      const x = center(z)+17.5*side
      const y = ground(x,z)-.13
      const bx = x-2.2*side
      const a = new THREE.Vector3(x,y,z)
      const b = new THREE.Vector3(x,y+7.17,z)
      tube(pole,a,b)
      tube(pad,a,new THREE.Vector3(x,y+1.23,z))
      tube(arm,b,new THREE.Vector3(bx+.36*side,y+7.92,z))
      tube(arm,new THREE.Vector3(bx+.36*side,y+7.92,z),new THREE.Vector3(bx,y+7.92,z))
      box(housing,bx,y+7.84,z,.23*-side)
      box(cap,bx,y+7.95,z,.23*-side)
      box(lens,bx,y+7.74,z,.23*-side)
      lights.setXYZ(activeLights.length,bx,y+7.73,z)
      activeLights.push(new THREE.Vector3(bx,y+7.73,z))
    }
    for (const mesh of parts) mesh.instanceMatrix.needsUpdate = true
    glowGeo.instanceCount = activeLights.length
    lights.needsUpdate = true
  }
  function follow(x,z) {
    let first=null,second=null,near=Infinity,next=Infinity
    for(const p of activeLights){
      const distance=(p.x-x)**2+(p.z-z)**2
      if(distance<near) { second=first; next=near; first=p; near=distance }
      else if(distance<next) { second=p; next=distance }
    }
    if(first) local[0].position.copy(first)
    if(second) local[1].position.copy(second)
  }
  return {rebuild,follow}
}

export function createForest(scene,ground,pisteCenter) {
  const trees = makeTrees(scene)
  const shadows = makeGroundShadows(scene)
  const lamps = makeLamps(scene)
  let lastBand = NaN
  let lastQuality
  const colliders = []

  function update(x,z,quality='High') {
    const band = Math.floor(z/bandLength)
    const ultra = String(quality).toLowerCase()==='ultra'
    if (band!==lastBand || ultra!==lastQuality) {
      lastBand=band
      lastQuality=ultra
      colliders.length=0
      let count=0, shadeCount=0
      const ahead=ultra?34:26
      const behind=ultra?13:10
      for(let row=band-ahead;row<=band+behind;row++) {
        const distance=Math.abs(row-band)
        for(const side of [-1,1]) {
          const seedOffset=side===1?40:340
          const total=distance<15 ? (ultra?6:5) : (ultra?4:3)
          for(let slot=0;slot<total;slot++) {
            const seed=seedOffset+slot*19
            const rz=(row+random(row,seed+1))*bandLength
            if (rz < BASE_Z + 48 || rz > 35) continue
            const gap=random(row,seed+2)
            const glade = -rz > 440 && rz > BASE_Z + 144 && Math.sin(-rz*.018+side*1.7) > .48
            const front = slot<2 && glade && gap>.29
            const extent = front ? 22+gap*14 : 54+Math.pow(gap,1.24)*96
            const rx=pisteCenter(rz)+extent*side
            // Leave the fall line and the terrain park lane open.
            if (Math.abs(rx)<(front?22:49)) continue
            if (-rz > PARK_START - 36 && -rz < PARK_END + 24 && side===1 && extent<38) continue
            if (needleAt(rx,rz) > .08 || redAt(rx,rz) > .08) continue
            if (-rz > BLACK_START - 18 && -rz < BLACK_END + 12 && Math.abs(rx-blackCenter(rz)) < 20) continue
            const n=Math.round((rz-8)/52)
            const lz=8+n*52
            const lampSide=n%2===0?-1:1
            const lx=pisteCenter(lz)+15.3*lampSide
            const dx=rx-lx,dz=rz-lz
            if(dx*dx+dz*dz<13) continue
            const h=random(row,seed+3)
            const sapling=front && h<.19
            const height=sapling ? 2.1+random(row,seed+5)*3.2 : 7.2+h*8.3+random(row,seed+7)*2.6
            const tipped=random(row,seed+4)
            const type=Math.floor(tipped*4)+(random(row,seed+6)<(front?.88:.50)?0:4)
            const width=height*treeAspect[type]*(.82+random(row,seed+8)*.41)
            const y=ground(rx,rz)
            const light=Math.exp(-(dx*dx+dz*dz)/195)
            const variant=(type+1)*(random(row,seed+9)>.5?1:-1)
            const tone=(.83+random(row,seed+10)*.27)*(extent>44?.87:1)
            trees.locations.setXYZW(count,rx,y-Math.min(.4,height*.045),rz,height)
            trees.species.setXYZW(count,width,variant,light,tone)
            count++
            if(distance<8 && extent<59) {
              const locationHeight=ground(rx-.2,rz)
              shadows.roots.setXYZW(shadeCount,rx-.2,locationHeight,rz,width*1.50)
              shadows.gradients.setXY(shadeCount,(ground(rx+1,rz)-ground(rx-1,rz))*.5,(ground(rx,rz+1)-ground(rx,rz-1))*.5)
              shadeCount++
            }
            if(distance<4) colliders.push({x:rx,z:rz,r:sapling?.47:Math.min(width*.22,1.35)})
          }
        }
      }
      trees.geometry.instanceCount=count
      trees.locations.needsUpdate=trees.species.needsUpdate=true
      shadows.geometry.instanceCount=shadeCount
      shadows.roots.needsUpdate=shadows.gradients.needsUpdate=true
      lamps.rebuild(Math.max(Math.ceil((BASE_Z+40-8)/52),Math.ceil(((band-ahead)*bandLength-8)/52)),
        Math.min(0,Math.floor(((band+behind+1)*bandLength-8)/52)),ground,pisteCenter)
    }
    lamps.follow(x,z)
  }
  function collides(x,z) {
    for(const tree of colliders) {
      const dx = tree.x-x
      const dz = tree.z-z
      if(dx*dx+dz*dz < (tree.r+.27)**2) return true
    }
    return false
  }
  update(0,0)
  return {update,collides}
}
