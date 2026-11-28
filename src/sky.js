import * as THREE from 'three';
import horizonUrl from './assets/alpenglow-horizon.webp?url';

// The panorama covers the lower sky and the ranges on all sides.
// World-space rays keep the landscape at infinity, including when resetting
// or riding far below the original starting altitude.
export function createSky(scene) {
  const texture = new THREE.TextureLoader().load(horizonUrl);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;

  const material = new THREE.ShaderMaterial({
    uniforms: {
      panorama: { value: texture },
      zenith: { value: new THREE.Color('#334569') },
      valley: { value: new THREE.Color('#364c69') },
    },
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    toneMapped: false,
    vertexShader: `
      varying vec3 direction;
      void main() {
        direction = position;
        vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        gl_Position = clip.xyww;
      }
    `,
    fragmentShader: `
      uniform sampler2D panorama;
      uniform vec3 zenith;
      uniform vec3 valley;
      varying vec3 direction;
      void main() {
        vec3 ray = normalize(direction);
        float azimuth = atan(ray.x, -ray.z);
        float elevation = asin(clamp(ray.y, -1.0, 1.0));
        float s = azimuth * 0.15915494 + 0.394;
        float t = (elevation + radians(26.5)) / radians(60.0);
        vec3 color = texture2D(panorama, vec2(s, clamp(t, 0.001, 0.999))).rgb;
        color = mix(color, zenith, smoothstep(0.88, 1.24, t));
        color = mix(color, valley, 1.0 - smoothstep(0.0, 0.14, t));
        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  const dome = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), material);
  dome.name = 'Alpenglow horizon';
  dome.frustumCulled = false;
  dome.renderOrder = -1000;
  scene.add(dome);

  return {
    // The shader ignores camera translation. Kept as part of the world API.
    update() {},
    dispose() {
      scene.remove(dome);
      dome.geometry.dispose();
      material.dispose();
      texture.dispose();
    },
  };
}
