import { ShaderMaterial, Vector3 } from 'three'
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'
import type { TrackId } from '../config/modes'

const grades = {
  sunsetAsphaltMeadow: {
    low: [.96,.97,1.03], high: [1.06,.99,.90], vignette: .22, saturation: 1.08,
  },
  rainyMudForest: {
    low: [.92,.96,1.04], high: [.98,1,1.02], vignette: .28, saturation: .94,
  },
  snowyMountain: {
    low: [.96,.99,1.05], high: [.96,.99,1.05], vignette: .16, saturation: 1.02,
  },
  mixedRally: {
    low: [1.02,1.01,.99], high: [1.02,1.01,.99], vignette: .18, saturation: 1.06,
  },
} as const

// Only the screen pass gets the renderer's ACES transform and sRGB transfer.
export function postPass(id: TrackId) {
  const grade = grades[id]
  return new ShaderPass(new ShaderMaterial({
    name: 'RallyGrade',
    depthTest: false,
    depthWrite: false,
    toneMapped: true,
    uniforms: {
      tDiffuse: { value: null },
      shadowTint: { value: new Vector3(...grade.low) },
      highlightTint: { value: new Vector3(...grade.high) },
      vignette: { value: grade.vignette },
      saturation: { value: grade.saturation },
    },
    vertexShader: `
      varying highp vec2 screenUV;
      void main() {
        screenUV = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }`,
    fragmentShader: `
      precision mediump float;
      varying highp vec2 screenUV;
      uniform highp sampler2D tDiffuse;
      uniform vec3 shadowTint;
      uniform vec3 highlightTint;
      uniform float vignette;
      uniform float saturation;
      void main() {
        // Bound HDR spikes before ACES's quadratic fit on half-precision hardware.
        vec3 rgb = clamp(texture2D(tDiffuse, screenUV).rgb, 0.0, 32.0);
        const vec3 luma = vec3(0.2126, 0.7152, 0.0722);
        float weight = smoothstep(0.04, 0.95, dot(rgb, luma));
        rgb *= mix(shadowTint, highlightTint, weight);
        rgb = mix(vec3(dot(rgb, luma)), rgb, saturation);
        vec2 centered = screenUV * 2.0 - 1.0;
        float falloff = smoothstep(0.15, 2.0, dot(centered, centered));
        gl_FragColor = vec4(max(rgb, vec3(0.0)) * (1.0 - vignette * falloff), 1.0);
        #include <tonemapping_fragment>
        gl_FragColor.rgb = clamp(gl_FragColor.rgb, 0.0001, 1.0);
        #include <colorspace_fragment>
        gl_FragColor.rgb = clamp(gl_FragColor.rgb, 0.0, 1.0);
      }`,
  }))
}
