import {
  DataArrayTexture, LinearFilter, LinearMipMapLinearFilter, MeshStandardMaterial,
  RepeatWrapping, SRGBColorSpace, type Texture,
} from 'three'
import { surfaces } from '../config/assets'
import type { AssetLoader } from '../engine/assetLoader'
import { roadEdge, type Route } from './route'

const layers = ['asphalt','concrete','grass','gravel','mud','sand','rock','snow']
const sets = [surfaces.asphalt, surfaces.concrete, surfaces.grass, surfaces.gravel,
  surfaces.ground, surfaces.sand, surfaces.rock, surfaces.snow]
const size = 1024
const stride = size * size * 4

function arrayTexture(data: Uint8Array<ArrayBuffer>, srgb: boolean) {
  const map = new DataArrayTexture(data, size, size, sets.length)
  map.wrapS = map.wrapT = RepeatWrapping
  map.magFilter = LinearFilter
  map.minFilter = LinearMipMapLinearFilter
  map.generateMipmaps = true
  map.anisotropy = 4
  if (srgb) map.colorSpace = SRGBColorSpace
  map.needsUpdate = true
  return map
}

// Two texture units for all eight sets. Copy roughness into normal alpha before
// upload. Canvas rows are flipped to match the loader's OpenGL convention.
export async function loadTerrainMaps(loader: AssetLoader, progress: (percent: number) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.setTransform(1, 0, 0, -1, 0, size)
  function pixels(texture: Texture) {
    ctx.drawImage(texture.image, 0, 0, size, size)
    texture.dispose()
    return ctx.getImageData(0, 0, size, size).data
  }
  const colors = new Uint8Array(stride * sets.length)
  const normals = new Uint8Array(colors.length)
  for (let i = 0; i < sets.length; i++) {
    const maps = await loader.loadSurface(sets[i]!)
    colors.set(pixels(maps.map), i * stride)
    normals.set(pixels(maps.normalMap), i * stride)
    const rough = pixels(maps.roughnessMap)
    progress(12+6*(i+1))
    for (let j = 0; j < stride; j += 4) normals[i*stride+j+3] = rough[j]!
  }
  return { color: arrayTexture(colors, true), detail: arrayTexture(normals, false) }
}

export type TerrainMaps = Awaited<ReturnType<typeof loadTerrainMaps>>

export function terrainSurface(route: Route, maps: TerrainMaps) {
  const layout = route.layout
  const sequence = layout.bands.map(b => b[1] === 'ice' ? 8 : layers.indexOf(b[1]))
  sequence.push(sequence[0]!, sequence[0]!)
  const material = new MeshStandardMaterial()
  material.customProgramCacheKey = () => route.id
  material.onBeforeCompile = shader => {
    shader.uniforms.colors = { value: maps.color }
    shader.uniforms.details = { value: maps.detail }
    shader.vertexShader = `
      attribute vec2 sector;
      varying vec4 ribbon;
      varying float heightDelta;
    ` + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      heightDelta = cameraPosition.y - position.y;
      ribbon = vec4(position.x, -position.z, sector);
    `)
    shader.fragmentShader = `
      varying vec4 ribbon;
      varying float heightDelta;
      uniform highp sampler2DArray colors;
      uniform highp sampler2DArray details;
      const float layers[${sequence.length}] = float[](${sequence.map(n => n+'.0').join(',')});
    ` + shader.fragmentShader.replace('#include <map_fragment>', `
      float lateral = abs(ribbon.w);
      float border = lateral + 0.13*sin(ribbon.x*2.3)*cos(ribbon.y*1.8);
      int sectorIndex = int(floor(ribbon.z));
      float a = layers[sectorIndex], b = layers[sectorIndex+1];
      float blend = smoothstep(0., 1., fract(ribbon.z));
      const float verge = ${layers.indexOf(layout.verge)}.0;
      const float outer = ${layers.indexOf(layout.outer)}.0;
      if (border > 6.6) {
        a = verge;
        b = outer;
        blend = smoothstep(7.1, 8.5, border);
      }
      float hill = smoothstep(9.5,14.,border);
      float steep = 1. - abs((vec4(normalize(vNormal),0.) * viewMatrix).y);
      float altitude = cameraPosition.y-heightDelta;
      vec2 macroUV = mat2(.8,.6,-.6,.8)*ribbon.xy*.033+vec2(.37,.71);
      float patchiness = texture(colors,vec3(macroUV*.31,4.)).r;
      float stone = smoothstep(.025,.16,steep+.06*patchiness);
      float frost = smoothstep(-38.,22.,altitude+patchiness*20.);
      // Ice uses packed snow with a smoother, colder specular response.
      float ice = mix(step(7.5,a),step(7.5,b),blend) * (1. - smoothstep(5.1,6.1,border));
      a = min(7.,a);
      b = min(7.,b);
      vec2 st = ribbon.xy * 0.16 + .16*sin(macroUV.yx*2.);
      vec3 albedo = mix(texture(colors,vec3(st,a)).rgb,texture(colors,vec3(st,b)).rgb,blend);
      vec4 relief = mix(texture(details,vec3(st,a)),texture(details,vec3(st,b)),blend);
      float edge = smoothstep(${roadEdge - .5}, ${roadEdge + .5}, border);
      float shoulder = edge * (1. - step(6.6,border));
      albedo = mix(albedo, texture(colors,vec3(st,verge)).rgb, shoulder);
      relief = mix(relief, texture(details,vec3(st,verge)), shoulder);
      const float bank = ${route.id==='snowyMountain' ? '7.' : '2.'};
      const float soil = ${route.id==='snowyMountain' ? '6.' : '4.'};
      float cover = bank==7. ? .58+.42*frost : smoothstep(.02,.22,patchiness+.05*frost);
      vec3 ground = mix(texture(colors,vec3(macroUV,soil)).rgb,
        texture(colors,vec3(macroUV,bank)).rgb,cover);
      ground = mix(ground,texture(colors,vec3(macroUV,6.)).rgb,stone);
      vec3 fine = texture(colors,vec3(st,bank)).rgb;
      vec3 macroColor = mix(texture(colors,vec3(macroUV,a)).rgb,
        texture(colors,vec3(macroUV,b)).rgb,blend);
      macroColor = mix(macroColor,texture(colors,vec3(macroUV,verge)).rgb,shoulder);
      albedo = mix(mix(albedo,macroColor,.31),mix(ground,fine,.28),hill);
      relief = mix(relief,texture(details,vec3(st,bank)),hill);
      relief.rg = mix(relief.rg,vec2(.5),hill*.55);
      relief.rg = mix(relief.rg,vec2(.5),ice*.9);
      relief.a = mix(relief.a,.13,ice);
      albedo *= mix(vec3(1.),vec3(.38,.59,.78),ice);
      float wear = 1. - smoothstep(0.12,0.47,abs(abs(lateral-2.45)-0.82));
      float wet = ${route.id === 'rainyMudForest' ? '0.52' : '0.0'};
      diffuseColor.rgb *= albedo * (1.0-0.095*wear-0.44*wet);
    `).replace('#include <roughnessmap_fragment>', `
      float roughnessFactor = clamp(relief.a * (1.0-wet) - wear*0.06,0.12,1.0);
    `).replace('#include <normal_fragment_maps>', `
      vec2 slope = relief.rg * 2.0 - 1.0;
      normal = normalize(normal + mat3(viewMatrix) * vec3(slope.x,0.,-slope.y) * 0.72);
    `).replace('#include <fog_fragment>', `
      #ifdef USE_FOG
        float haze = fogDensity * vFogDepth * (1. + .48*smoothstep(-8.,21.,heightDelta));
        gl_FragColor.rgb = mix(gl_FragColor.rgb,fogColor,1.-exp(-haze*haze));
      #endif
    `)
  }
  return material
}
