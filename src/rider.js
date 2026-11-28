import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const TAU = Math.PI * 2
const v = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const down = v(0, -1, 0)

function group(parent) {
  const node = new THREE.Group()
  parent.add(node)
  return node
}

function part(parent, geometry, material) {
  const mesh = new THREE.Mesh(geometry, material)
  mesh.castShadow = true
  mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}

function material(color, roughness, extra = {}) {
  return new THREE.MeshStandardMaterial({color, roughness, ...extra})
}

function ellipsoid(parent, mat, center, scale) {
  const mesh = part(parent, new THREE.SphereGeometry(1, 24, 16), mat)
  mesh.position.set(...center)
  mesh.scale.set(...scale)
  return mesh
}

function cord(parent, mat, coords, radius) {
  const curve = new THREE.CatmullRomCurve3(coords.map(p => v(...p)))
  return part(parent, new THREE.TubeGeometry(curve, Math.max(6, coords.length * 4), radius, 5, false), mat)
}

// Bake fixed panels, seams and hardware sharing a material into a single draw.
function batch(group) {
  const buckets = new Map()
  for (const child of [...group.children]) {
    if (!child.isMesh || Array.isArray(child.material)) continue
    child.updateMatrix()
    let geometry = child.geometry
    if (geometry.index) {
      geometry = geometry.toNonIndexed()
      child.geometry.dispose()
    }
    geometry.applyMatrix4(child.matrix)
    for (const attr of Object.keys(geometry.attributes)) {
      if (!['position', 'uv', 'normal'].includes(attr)) geometry.deleteAttribute(attr)
    }
    if (!buckets.has(child.material)) buckets.set(child.material, [])
    buckets.get(child.material).push(geometry)
    group.remove(child)
  }
  for (const [mat, geometries] of buckets) {
    const geometry = mergeGeometries(geometries)
    part(group, geometry, mat)
    for (const source of geometries) source.dispose()
  }
}

// Horizontal pattern sections vary in width, depth, fore/aft position and hem cut.
function shell(parent, mat, rows, shape = null, sections = 40) {
  const pos = [], uv = [], index = []
  rows.forEach(([y, rx, rz, z = 0], row) => {
    for (let i = 0; i < sections; ++i) {
      const angle = i / sections * TAU
      const c = Math.cos(angle), s = Math.sin(angle)
      const x = Math.sign(c) * Math.abs(c) ** 0.87
      const depth = Math.sign(s) * Math.abs(s) ** 0.90
      const p = [rx * x, y, z + rz * depth]
      if (shape) shape(p, angle, row, rows.length)
      pos.push(...p)
      uv.push(i / sections, row / (rows.length - 1))
      if (row + 1 === rows.length) continue
      const a = row * sections + i, b = row * sections + (i + 1) % sections
      index.push(a, a + sections, b, b, a + sections, b + sections)
    }
  })
  const last = (rows.length - 1) * sections
  for (let i = 1; i < sections - 1; i++) {
    index.push(0, i, i + 1, last, last + i + 1, last + i)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  return part(parent, geometry, mat)
}

function weaveTexture() {
  const size = 64, pixels = new Uint8Array(size * size * 4)
  let seed = 57
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      seed = (Math.imul(1664525, seed) + 1013904223) | 0
      const weave = ((x + (y >> 1)) % 4 < 2 ? 8 : -8) + ((y % 4) === 0 ? 6 : 0)
      const n = 126 + weave + ((seed >>> 16) % 19) - 9
      pixels.set([n, n, n, 255], (y * size + x) * 4)
    }
  }
  const t = new THREE.DataTexture(pixels, size, size)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(4, 5)
  t.generateMipmaps = true
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.magFilter = THREE.LinearFilter
  t.needsUpdate = true
  return t
}

function makeMaterials() {
  const cloth = weaveTexture()
  const textile = (color, scale = 0.0012) =>
    material(color, 0.91, {bumpMap: cloth, bumpScale: scale})
  return {
    jacket: textile(0x222a31), panel: textile(0x192127), seam: textile(0x303940),
    hood: textile(0x293138), liner: textile(0x10171b),
    pant: textile(0xe1e0d9, 0.0016), hem: textile(0xbdbfba),
    glove: textile(0x1c2021), gloveLeather: material(0x14191c, 0.52),
    rubber: material(0x1c2124, 0.78), boot: textile(0x252a2b),
    steel: material(0x8c979b, 0.37, {metalness: 0.65}),
    blackMetal: material(0x343d41, 0.52, {metalness: 0.32}),
    helmet: material(0x222a30, 0.49, {metalness: 0.18}),
    visor: material(0x745132, 0.20, {metalness: 0.46}),
    visorUpper: material(0x63594d, 0.23, {metalness: 0.50}),
    deck: material(0x273233, 0.46, {metalness: 0.14}),
    base: material(0x262e31, 0.54),
    decal: material(0xa5a99a, 0.54),
    pull: material(0xb4784a, 0.65),
  }
}

function makeJacket(body, m) {
  const rows = [
    [-0.093, 0.172, 0.137, 0.014], [-0.087, 0.198, 0.155, 0.016],
    [-0.073, 0.202, 0.156, 0.016], [-0.057, 0.198, 0.155, 0.014],
    [0.005, 0.197, 0.160, 0.012], [0.081, 0.187, 0.147, 0.004],
    [0.101, 0.191, 0.155, 0.005], [0.12, 0.185, 0.149],
    [0.186, 0.182, 0.145], [0.237, 0.195, 0.150],
    [0.295, 0.208, 0.157], [0.373, 0.227, 0.160, -0.005],
    [0.420, 0.230, 0.147, -0.006], [0.453, 0.212, 0.137],
    [0.482, 0.158, 0.115], [0.491, 0.108, 0.094]
  ]
  const drapeShell = (p, a, j, n) => {
    // A dropped rear hem and broad diagonal buckles where shell fabric bunches at the hip.
    p[1] -= Math.max(0, Math.sin(a)) * 0.027 * Math.max(0, 1 - j / 8)
    p[1] += Math.sin(a * 2 + 0.9) * 0.009 * Math.sin(Math.PI * j / n)
    const drape = 1 + (0.019 * Math.sin(a * 7 + 0.8 * j / n) +
      0.018 * Math.cos(a * 3.1 - j * 0.27)) * (1 - 0.5 * j / n)
    p[0] *= drape
    p[2] *= drape
  }
  shell(body, m.jacket, rows, drapeShell)
  // Yoke stitched through the back and around both shoulder blades.
  cord(body, m.panel, [[-.206,.38,.083],[-.162,.366,.133],[-.06,.352,.159],[.06,.352,.159],[.164,.37,.134],[.206,.386,.08]], .003)
  cord(body, m.panel, [[-.17,-.061,.104],[-.10,-.09,.152],[0,-.094,.172],[.10,-.085,.151],[.175,-.063,.102]], .003)
  // Main zip and welded hand pockets on the front of the shell.
  cord(body, m.rubber, [[0,-.076,-.143],[0,.09,-.154],[.002,.22,-.151],[.002,.37,-.169],[0,.46,-.128],[0,.508,-.105]], .0045)
  for (const side of [-1, 1]) {
    cord(body, m.panel, [[side*.157,.20,-.090],[side*.144,.143,-.108],[side*.119,.07,-.122]], .005)
    ellipsoid(body, m.blackMetal, [side*.156,.193,-.094], [.007,.011,.003])
  }
  ellipsoid(body, m.pull, [0.005,.454,-.139], [.006,.014,.003])
  // Folded waterproof hood sits behind the neck, with its two wings meeting the collar.
  shell(body, m.hood, [
    [.338,.052,.027,.143],[.349,.101,.042,.143],
    [.392,.140,.065,.126],[.436,.158,.082,.112],
    [.477,.155,.098,.089],[.515,.128,.096,.064],
    [.525,.101,.080,.046],[.500,.084,.056,.050]
  ], (p, a, j) => {
    p[1] += .013 * Math.cos(a + .6) + .012 * Math.sin(a * 2) * j / 7
    p[2] += .005 * Math.sin(a * 4 + j * .4)
  })
  shell(body, m.jacket, [[.441,.126,.110,-.018],[.472,.125,.109,-.018],[.517,.110,.102,-.018],[.53,.107,.095,-.015]],
    (p,a) => { p[1] -= Math.max(0, Math.sin(a)) * .029 })
  cord(body, m.seam, [[-.109,.481,.16],[-.077,.503,.174],[0,.516,.171],[.081,.499,.164],[.12,.473,.143]], .0033)
  // Small woven care tab on the bottom, visible against the shell at chase distance.
  const tab = part(body, new THREE.BoxGeometry(.017,.027,.004), m.panel)
  tab.position.set(.16,-.05,.124)
  tab.rotation.y = .68
}

function makeHead(body, m) {
  const head = group(body)
  // Snood and cheek gasket close the opening against loose snow.
  ellipsoid(head, m.liner, [0,-.016,-.021], [.093,.117,.102])
  shell(head, m.glove, [[-.134,.064,.067,-.006],[-.096,.081,.088,-.008],[-.057,.09,.096,-.012],[-.012,.091,.099,-.018]])
  shell(head, m.helmet, [
    [-.028,.095,.103,.018],[-.015,.110,.121,.012],[.003,.115,.126,.010],
    [.042,.115,.133,.010],[.078,.107,.127,.013],[.105,.093,.107,.013],
    [.126,.066,.078,.010],[.138,.034,.040,.012],[.14,.005,.008,.012]
  ], (p,a,j) => {
    if (j < 3) {
      p[1] -= .042*Math.max(0,Math.sin(a))*(1-j/3)
      p[1] += .038*Math.max(0,-Math.sin(a))*(1-j/3)
    }
  })
  // Retention strap around helmet, behind lens. Raised side buckles and soft earpieces.
  shell(head,m.rubber,[[.001,.114,.129,.010],[.004,.117,.131,.010],[.024,.117,.131,.010],[.028,.115,.129,.010]],
    (p,a) => { p[1] -= .023*Math.sin(a) })
  for (const s of [-1,1]) {
    ellipsoid(head,m.rubber,[s*.101,-.024,.011],[.018,.046,.042])
    ellipsoid(head,m.blackMetal,[s*.117,.012,.027],[.004,.012,.016])
    cord(head,m.gloveLeather,[[s*.045,.120,-.037],[s*.05,.124,.000],[s*.048,.125,.029]],.003)
  }
  // The cylindrical lens follows a wide arc, narrowing at the bridge of the nose.
  function goggles(mat, width, top, bottom, front) {
    const p=[],uv=[],idx=[], count=28
    for(let i=0;i<=count;i++) {
      const t=i/count, a=(t-.5)*2*1.31, c=Math.cos(a), s=Math.sin(a)
      const bridge=Math.exp(-a*a*21)
      const edge=Math.pow(Math.abs((t-.5)*2),3)
      for(let j=0;j<4;j++) {
        const f=j/3, upper=top-edge*.013
        const lower=bottom+bridge*.017+edge*.009
        p.push(s*width,lower+(upper-lower)*f,-c*front-.036-.005*Math.sin(Math.PI*f))
        uv.push(t,f)
        if(i<count && j<3) {
          const k=i*4+j
          idx.push(k,k+1,k+4,k+1,k+5,k+4)
        }
      }
    }
    const geo=new THREE.BufferGeometry()
    geo.setAttribute('position',new THREE.Float32BufferAttribute(p,3))
    geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
    geo.setIndex(idx)
    geo.computeVertexNormals()
    part(head,geo,mat)
  }
  goggles(m.rubber,.119,.041,-.042,.107)
  goggles(m.visor,.115,.036,-.036,.113)
  goggles(m.visorUpper,.113,.035,.019,.114)
  return head
}

function boardHeight(z) {
  return .028 + .112 * Math.pow(Math.max(0, (Math.abs(z)-.57)/.245), 1.85)
      + .009 * Math.max(0,1 - (z/.51)**2)
}

function makeBoard(root, m) {
  const deckContainer = group(root)
  // Radial sidecut through the binding inserts and an elliptical, rockered nose & tail.
  const p=[],uv=[],idx=[], mats=[], rows=104
  for(let i=0;i<=rows;i++) {
    const t=i/rows,z=-.815+1.63*t, az=Math.abs(z)
    const cut = .129 + .023*Math.min(1,(az/.63)**2)
    const round = az<.645 ? 1 : Math.sqrt(Math.max(.001,1-((az-.645)/.171)**2))
    const w=cut*round*(z<0 ? 1.014 : .987)
    const top=boardHeight(z)
    const ring=[[-w,top-.013],[-w,top-.005],[-w+.002,top],[w-.002,top],[w,top-.005],[w,top-.013]]
    for(let j=0;j<6;j++){
      p.push(ring[j][0],ring[j][1],z)
      uv.push(j===2?0:1,t)
      if(i<rows) {
        const a=i*6+j,b=i*6+(j+1)%6
        idx.push(a,a+6,b,b,a+6,b+6)
        mats.push([2,1,0,1,2,1][j])
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(p,3))
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
  // Group faces by material so the narrow steel sidewall is drawn in one pass.
  const ordered=[]
  for(let j=0;j<3;j++){
    const first=ordered.length
    mats.forEach((matId,i)=>{if(matId===j) ordered.push(...idx.slice(i*6,i*6+6))})
    geometry.addGroup(first,ordered.length-first,j)
  }
  geometry.setIndex(ordered)
  geometry.computeVertexNormals()
  const board = part(deckContainer,geometry,[m.deck,m.base,m.steel])
  board.name='Directional snowboard with steel edges'
  for(const z of [-.55,.50]) {
    // Small matte manufacturer stamp with a pair of parallel offsets on the tail.
    const bar=part(deckContainer,new THREE.BoxGeometry(.055,.0015,.006),m.decal)
    bar.position.set(0,boardHeight(z)+.002,z)
    bar.rotation.y=-.20
    const stripe=part(deckContainer,new THREE.BoxGeometry(.028,.0015,.004),m.decal)
    stripe.position.set(-.007,boardHeight(z+.010)+.002,z+.010)
    stripe.rotation.y=-.20
  }

  for(const side of [-1,1]){
    const boot = group(deckContainer)
    boot.position.set(-.010,boardHeight(side*.300),side*.300)
    boot.rotation.y=-Math.PI/2 - side*.23
    // Boot points along local -Z. Oversized snowboard sole with a boxed toe and heel welt.
    shell(boot,m.rubber,[[.003,.046,.12,-.015],[.009,.060,.151,-.022],[.016,.063,.155,-.024],[.023,.062,.15,-.027],[.027,.057,.144,-.029]],null,32)
    shell(boot,m.boot,[[.024,.058,.143,-.028],[.039,.061,.141,-.027],[.055,.059,.13,-.029],[.068,.057,.116,-.015],[.083,.053,.092,.004],[.112,.053,.065,.021],[.164,.058,.065,.028],[.183,.056,.058,.026]],null,32)
    ellipsoid(boot,m.gloveLeather,[0,.094,-.042],[.047,.061,.057])
    // Toe and ankle straps over the boot, each with a toothed ratchet on the outside.
    for(const [z,y] of [[-.112,.058],[-.035,.101]]){
      cord(boot,m.blackMetal,[[-.060,.028,z+.014],[-.056,y,z],[-.033,y+.014,z-.008],[0,y+.019,z-.013],[.035,y+.011,z-.008],[.056,.035,z+.010]],.009)
      ellipsoid(boot,m.steel,[.061,.045,z+.003],[.005,.010,.017])
    }
    // Asymmetric heel cup and raised composite binding highback.
    cord(boot,m.blackMetal,[[-.059,.031,.016],[-.059,.050,.084],[-.042,.064,.113],[0,.064,.121],[.042,.064,.112],[.059,.048,.080],[.059,.03,.015]],.010)
    const back=ellipsoid(boot,m.rubber,[0,.110,.098],[.051,.088,.014])
    back.rotation.x=.13
    ellipsoid(boot,m.helmet,[0,.126,.109],[.038,.053,.006])
    batch(boot)
  }
  batch(deckContainer)
  return deckContainer
}

// Continuously deformed garment tubes over a three-joint chain. The cross sections
// stay continuous around a flexed knee or elbow, preserving the loose shell silhouette.
function makeSleeve(parent, mat, kind, handed) {
  const leg=kind==='leg', rings=leg?37:30, sides=24
  const geometry=new THREE.BufferGeometry()
  const positions=new Float32Array(rings*sides*3), uv=[], colors=[], idx=[], cuts=[]
  const radii=leg ? [
    [0,.088,.087],[.018,.092,.089],[.038,.092,.092],[.061,.085,.085],
    [.11,.087,.087],[.145,.091,.09],[.18,.087,.085],[.24,.089,.085],
    [.32,.09,.088],[.385,.090,.093],[.43,.093,.097],[.48,.1,.100],
    [.51,.10,.103],[.54,.096,.100],[.61,.097,.106],[.73,.107,.119],
    [.84,.111,.121],[.92,.104,.115],[1,.098,.100]
  ] : [
    [0,.041,.040],[.025,.049,.047],[.09,.050,.051],[.19,.059,.056],
    [.30,.063,.060],[.44,.068,.069],[.49,.067,.065],[.55,.066,.066],
    [.70,.075,.073],[.84,.082,.080],[.93,.077,.073],[1,.064,.062]
  ]
  let radiusIndex=0
  for(let j=0;j<rings;j++) {
    const t=j/(rings-1)
    while(radiusIndex<radii.length-2 && radii[radiusIndex+1][0]<t) radiusIndex++
    const a=radii[radiusIndex], b=radii[radiusIndex+1], f=(t-a[0])/(b[0]-a[0])
    const rx=THREE.MathUtils.lerp(a[1],b[1],f),rz=THREE.MathUtils.lerp(a[2],b[2],f)
    for(let i=0;i<sides;i++) {
      const angle=TAU*i/sides, c=Math.cos(angle),s=Math.sin(angle)
      const accum=leg ? (.54*Math.exp(-((t-.17)**2)/.022)+.43*Math.exp(-((t-.51)**2)/.013)+.12) : (.30+.56*Math.exp(-((t-.50)**2)/.024))
      const fold = Math.sin(t*(leg?65:54)+s*2.7+c*.68+handed*.6) + .42*Math.sin(t*83-s*2.3+c*1.8)
      const crinkle = (leg?.077:.05)*accum*fold + .025*Math.cos(angle*5+t*5+handed)
      cuts.push(c*rx*(1+crinkle),s*rz*(1+crinkle), .006*Math.cos(angle*2+1.9*t)*Math.sin(Math.PI*t))
      uv.push(i/sides,t)
      const seam=leg ? ((i===2 || i===15) ? .975:1) : (t>.73 && s>.2 ? .88:1)
      const shade=seam*(.985+.025*accum*fold) * (t<.04?.93:1)
      colors.push(shade,shade,shade)
      if(j<rings-1) {
        const k=j*sides+i,n=j*sides+(i+1)%sides
        idx.push(k,k+sides,n,n,k+sides,n+sides)
      }
    }
  }
  geometry.setAttribute('position',new THREE.BufferAttribute(positions,3).setUsage(THREE.DynamicDrawUsage))
  geometry.setAttribute('normal',new THREE.BufferAttribute(new Float32Array(positions.length),3).setUsage(THREE.DynamicDrawUsage))
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
  geometry.setIndex(idx)
  const mesh=part(parent,geometry,mat)
  mesh.frustumCulled=false
  const first=v(),second=v(),along=v(),smooth=v(),baseline=v(),xr=v(),zr=v(),pt=v(),dir=v()
  const widthAxis=leg?v(0,0,1):v(1,0,0)
  return function fit(low, joint, high) {
    first.subVectors(joint,low)
    second.subVectors(high,joint)
    along.addVectors(first,second).multiplyScalar(.5)
    let cursor=0
    for(let j=0;j<rings;j++) {
      const t=j/(rings-1), lower=t<=.5, u=lower?t*2:(t-.5)*2, u2=u*u, u3=u*u2
      const start=lower?low:joint
      const delta=lower?first:second
      const t0=lower?first:along, t1=lower?along:second
      pt.copy(start).addScaledVector(delta,-2*u3+3*u2).addScaledVector(t0,u3-2*u2+u).addScaledVector(t1,u3-u2)
      dir.copy(delta).multiplyScalar(-6*u2+6*u).addScaledVector(t0,3*u2-4*u+1).addScaledVector(t1,3*u2-2*u).normalize()
      zr.crossVectors(widthAxis,dir)
      if(zr.lengthSq()<.005) zr.crossVectors(baseline.set(0,0,1),dir)
      zr.normalize()
      xr.crossVectors(dir,zr).normalize()
      for(let i=0;i<sides;i++) {
        smooth.copy(pt).addScaledVector(xr,cuts[cursor]).addScaledVector(zr,cuts[cursor+1]).addScaledVector(dir,cuts[cursor+2])
        positions[cursor++]=smooth.x
        positions[cursor++]=smooth.y
        positions[cursor++]=smooth.z
      }
    }
    geometry.attributes.position.needsUpdate=true
    geometry.computeVertexNormals()
  }
}

function makeArms(body,m,armMaterial){
  return [-1,1].map(side=>{
    const hand=group(body)
    ellipsoid(hand,m.glove,[0,-.033,-.002],[.041,.063,.032])
    ellipsoid(hand,m.gloveLeather,[0,-.052,-.014],[.037,.050,.024])
    const thumb=ellipsoid(hand,m.glove,[side*-.028,-.028,-.022],[.017,.041,.016])
    thumb.rotation.x=.37
    shell(hand,m.rubber,[[-.004,.038,.033],[.009,.043,.036],[.032,.042,.037],[.036,.038,.033]])
    // Padded knuckle panel and discreet wrist closure.
    ellipsoid(hand,m.gloveLeather,[side*.020,-.033,.015],[.024,.038,.012])
    batch(hand)
    return {side,hand,fit:makeSleeve(body,armMaterial,'arm',side),shoulder:v(),elbow:v(),wrist:v(),dir:v()}
  })
}

function contactMap() {
  const size=96,data=new Uint8Array(size*size*4)
  for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
    const dx=(x+.5)/size*2-1,dy=(y+.5)/size*2-1
    const r=dx*dx+dy*dy
    data.set([42,48,61,Math.round(255*Math.max(0,Math.exp(-r*3.1)-.045))],(y*size+x)*4)
  }
  const tex=new THREE.DataTexture(data,size,size)
  tex.colorSpace=THREE.SRGBColorSpace
  tex.magFilter=tex.minFilter=THREE.LinearFilter
  tex.needsUpdate=true
  return tex
}

export function createRider(scene) {
  const m=makeMaterials()
  const root=group(scene)
  root.name='Rider'
  const shadowMat=new THREE.MeshBasicMaterial({map:contactMap(),transparent:true,depthWrite:false,opacity:.49,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-4})
  const contact=new THREE.Mesh(new THREE.PlaneGeometry(1.0,2.32),shadowMat)
  contact.rotation.x=-Math.PI/2
  contact.position.y=.025
  contact.renderOrder=1
  root.add(contact)

  const rig=group(root), body=group(rig)
  const board=makeBoard(rig,m)
  board.name='Board, boots and bindings'
  makeJacket(body,m)
  const hips=ellipsoid(body,m.pant,[0,-.032,.024],[.185,.14,.134])
  hips.rotation.x=.03
  const head=makeHead(body,m)
  batch(head)
  batch(body)
  const armMat=m.jacket.clone()
  armMat.vertexColors=true
  const legMat=m.pant.clone()
  legMat.vertexColors=true
  const arms=makeArms(body,m,armMat)
  const legs=[-1,1].map(side=>({
    side,
    ankle:v(-.022,.171,side*.300),
    hip:v(),knee:v(),axis:v(),flex:v(),
    fit:makeSleeve(rig,legMat,'leg',side)
  }))
  const grabTarget=v(), inverseBody=new THREE.Quaternion()
  let filteredEdge=0, filteredCrouch=0, elapsed=0, lastZ=null
  function update(state,dt=1/60){
    dt=Number.isFinite(dt)?THREE.MathUtils.clamp(dt,0,.1):1/60
    elapsed+=dt
    const t=state.time??elapsed, speed=Math.max(0,state.speed??0)
    const e=THREE.MathUtils.clamp(state.edge??0,-1,1)
    if(lastZ===null || Math.abs((state.z??0)-lastZ)>20) {filteredEdge=e;filteredCrouch=0}
    lastZ=state.z??0
    filteredEdge=THREE.MathUtils.damp(filteredEdge,e,11,dt)
    const crash=THREE.MathUtils.clamp(Number(state.crash)||0,0,1)
    const fall=crash>0?THREE.MathUtils.smoothstep(crash,0,.31):0
    const motion=Math.min(speed/18,1)
    const bob=(Math.sin(t*7.35)+.4*Math.sin(t*12.45+.8))*.009*motion
    const grab=state.grab??0
    const crouchTarget=.13*Math.min(speed/23,1)+Math.abs(filteredEdge)*.092
      +Math.max(0,(state.pitch??0)-.19)*.12+(state.airborne?.10:0)+(state.landing??0)*.46+.19*grab
    filteredCrouch=THREE.MathUtils.damp(filteredCrouch,crouchTarget,5,dt)
    contact.visible = !state.airborne && !state.onFeature && !state.powder
    const edgeClearance = state.powder && !state.airborne ? .035 : 0
    root.position.set(state.x??0,(state.y??0)+edgeClearance,state.z??0)
    root.rotation.order='YXZ'
    root.rotation.set(-(state.pitch??.21),-(state.heading??0),state.roll??0,'YXZ')
    // Tilt around the downhill steel edge and raise the center of the deck to keep the edge on the piste.
    const boardEdge=-filteredEdge*.72
    rig.rotation.z=boardEdge
    rig.position.y=Math.abs(Math.sin(boardEdge))*.129
    // Hips flex toward the heelside as both knees track forward over the toes.
    body.position.set(-.092-filteredCrouch*.50+filteredEdge*.035, .925-filteredCrouch+bob-.46*fall, -.022-.025*motion)
    body.rotation.order='ZXY'
    body.rotation.set(-.036+.05*motion, -1.105+.11*filteredEdge-.06*motion,
      -boardEdge*.42-.11-.10*motion - .88*fall,'ZXY')
    body.updateMatrix()
    if (grab>0.001) grabTarget.set(.11,.051,-.43).sub(body.position)
      .applyQuaternion(inverseBody.copy(body.quaternion).invert())
    // Two-bone inverse kinematics distribute hip motion over both bent legs while boots stay on their mounts.
    for (const leg of legs) {
      const s=leg.side
      leg.hip.set(s*.110,-.010,.008).applyMatrix4(body.matrix)
      leg.axis.subVectors(leg.hip,leg.ankle)
      const length=leg.axis.length()
      leg.axis.multiplyScalar(1/Math.max(length,.001))
      leg.flex.set(.98,0,s*.25-.07)
      leg.flex.addScaledVector(leg.axis,-leg.flex.dot(leg.axis)).normalize()
      const shin=.402, thigh=.441
      const along=THREE.MathUtils.clamp((length*length+shin*shin-thigh*thigh)/(2*Math.max(length,.01)),.10,shin)
      leg.knee.copy(leg.ankle).addScaledVector(leg.axis,along).addScaledVector(leg.flex,Math.sqrt(Math.max(.001,shin*shin-along*along)))
      leg.fit(leg.ankle,leg.knee,leg.hip)
    }
    // Unwind the shoulders and neck toward the fall line. The torso continues to read sideways.
    head.position.set(0,.567,-.012)
    head.rotation.order='YXZ'
    head.rotation.set(-.054-.082*motion+.22*fall,.72+.12*filteredEdge,-.04+filteredEdge*.13,'YXZ')
    for (const arm of arms) {
      const s=arm.side, leading=s<0?1:0
      const counter=filteredEdge*s
      const swing=.021*Math.sin(t*(1.6+.35*motion)+s*1.12)
      arm.shoulder.set(s*.196,.413,-.002)
      arm.elbow.set(s*(.265+.047*motion+.05*Math.abs(counter)+.12*fall),.163+leading*.036+counter*.056+.11*fall+swing,-.019-leading*.051-.02*motion)
      arm.wrist.set(s*(.274+.085*motion+counter*.063+.19*fall),-.014+leading*.110+counter*.14+.24*fall+swing*1.65,-.174-leading*.062-.038*motion)
      if (s<0 && grab>0.001) {
        arm.wrist.lerp(grabTarget,grab)
        arm.elbow.y-=.20*grab
      }
      // Hanging sleeves narrow at a secured wrist, while the mittens follow their last joint.
      arm.fit(arm.wrist,arm.elbow,arm.shoulder)
      arm.hand.position.copy(arm.wrist)
      arm.dir.subVectors(arm.wrist,arm.elbow).normalize()
      arm.hand.quaternion.setFromUnitVectors(down,arm.dir)
    }
  }
  update({x:0,y:0,z:0,pitch:.21},0)
  return {update}
}
