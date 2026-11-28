import * as THREE from 'three';
import { ground, pisteCenter, createSnow } from './snow.js';
import { createForest } from './forest.js';
import { createRider } from './rider.js';
import { createSky } from './sky.js';
import { createLift } from './lift.js';
import { createMotion } from './motion.js';
import { createPark } from './park.js';
import { createSlalom } from './slalom.js';
import { createResortScene } from './resort-scene.js';

export function createWorld(container, initialQuality) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', alpha: false });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x596781);
  const camera = new THREE.PerspectiveCamera(54, 1, 0.12, 2100);
  scene.add(new THREE.HemisphereLight(0xe5ebff, 0x88859e, 1.75));
  const key = new THREE.DirectionalLight(0xffdec3, 2.2);
  key.castShadow = true;
  Object.assign(key.shadow.camera, { left:-24, right:24, top:24, bottom:-24, near:1, far:145 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.bias = -0.00032;
  key.shadow.normalBias = 0.021;
  scene.add(key, key.target);
  const motion = createMotion(camera);
  const state = motion.state;
  const slalom = createSlalom();
  const sky = createSky(scene);
  const snow = createSnow(scene);
  const trees = createForest(scene, ground, pisteCenter);
  const lift = createLift(scene, ground);
  const resort = createResortScene(scene);
  const rider = createRider(scene);
  createPark(scene);
  let quality = initialQuality;

  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    camera.aspect = w / Math.max(1,h);
    camera.updateProjectionMatrix();
    const resolution = quality === 'ultra' ? 1.8 : Math.min(1, 900 / h, 1650 / w);
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1,resolution));
    renderer.setSize(w,h,false);
  }
  function setQuality(value) {
    quality = value;
    const size = quality === 'ultra' ? 2048 : 1024;
    key.shadow.mapSize.set(size,size);
    if (key.shadow.map) {
      key.shadow.map.dispose();
      key.shadow.map = null;
    }
    resize();
  }
  function collides(x, z) { return trees.collides(x, z) || resort.collides(x, z); }
  function update(dt, input) {
    const { x,z,time } = state;
    motion.update(dt, input, collides);
    slalom.update(x,z,state.x,state.z,state.riding && !state.crash,time,state.time);
  }
  function render(dt, mode) {
    motion.updateCamera(dt,mode);
    sky.update(state.x,state.y,state.z);
    trees.update(state.x,state.z,quality);
    lift.update(state.x,state.z,dt);
    snow.update(state,dt);
    rider.update(state,dt);
    key.target.position.set(state.x,state.y,state.z-4);
    key.position.copy(key.target.position).addScaledVector(lightOffset,1);
    renderer.render(scene,camera);
  }
  const lightOffset = new THREE.Vector3(-20,38,-15);
  setQuality(initialQuality);
  return {
    state, slalom, update, render, resize, setQuality, look:motion.look,
    reset() { motion.reset(6); slalom.reset(); snow.reset(); }
  };
}
