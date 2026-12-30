import {
  BackSide, CustomBlending, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial,
  SphereGeometry, type Color, type Vector3,
} from 'three'

// Premultiplied haze attenuates just the horizon. The solar term is additive,
// even where haze alpha is zero. Far-plane depth rejects opaque foreground.
export function skyDome(sunDir: Vector3, sunTint: Color, horizon: Color, overcast: boolean) {
  const material = new ShaderMaterial({
    name: 'HorizonGlare',
    side: BackSide,
    transparent: true,
    depthWrite: false,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
    uniforms: {
      sunDir: { value: sunDir },
      sunTint: { value: sunTint },
      horizon: { value: horizon },
      cloud: { value: overcast ? 1 : 0 },
    },
    vertexShader: `
      varying highp vec3 ray;
      void main() {
        ray = position;
        vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * ray, 1.0);
        gl_Position = clip.xyww;
      }`,
    fragmentShader: `
      varying highp vec3 ray;
      uniform vec3 sunDir;
      uniform vec3 sunTint;
      uniform vec3 horizon;
      uniform float cloud;
      void main() {
        vec3 dir = normalize(ray);
        float band = 1.0 - smoothstep(0.0, 0.24, abs(dir.y + 0.014));
        float haze = band * mix(0.56, 0.78, cloud);
        float mu = clamp(dot(dir, sunDir), 0.0001, 1.0);
        float glare = pow(mu, 64.0);
        float disc = smoothstep(0.99983, 0.99996, mu);
        float light = mix(0.55 * glare + 4.6 * disc, 0.21 * pow(mu, 12.0), cloud);
        gl_FragColor = vec4(horizon * haze + sunTint * light, haze);
      }`,
  })
  const dome = new Mesh(new SphereGeometry(1,32,16),material)
  dome.frustumCulled = false
  dome.renderOrder = -1000
  return dome
}
