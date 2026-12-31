import type { Ruts } from './ruts'
import {
  DataArrayTexture, LinearFilter, LinearMipMapLinearFilter, MeshStandardMaterial,
  RepeatWrapping, SRGBColorSpace, type Texture,
} from 'three'
import { surfaces } from '../config/assets'
import type { AssetLoader } from '../engine/assetLoader'
import type { TrackId } from '../config/modes'
import { roadEdge, type Route } from './route'

// Each resident array contains only this stage's material palette.
const palettes = {
  sunsetAsphaltMeadow: ['asphalt','gravel','grass','rock'],
  rainyMudForest: ['gravel','ground','grass','rock'],
  snowyMountain: ['snow','rock'],
  mixedRally: ['asphalt','gravel','grass','snow'],
} as const
const size = 1024
const stride = size * size * 4

function arrayTexture(data: Uint8Array<ArrayBuffer>, srgb: boolean) {
  const map = new DataArrayTexture(data, size, size, data.length / stride)
  map.wrapS = map.wrapT = RepeatWrapping
  map.magFilter = LinearFilter
  map.minFilter = LinearMipMapLinearFilter
  map.generateMipmaps = true
  map.anisotropy = 4
  if (srgb) map.colorSpace = SRGBColorSpace
  map.needsUpdate = true
  return map
}

// Two texture units per stage. Copy roughness into normal alpha before
// upload. Canvas rows are flipped to match the loader's OpenGL convention.
export async function loadTerrainMaps(loader: AssetLoader, progress: (percent: number) => void, id: TrackId) {
  const sets = palettes[id].map(key => surfaces[key])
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
    progress(12+Math.round(48*(i+1)/sets.length))
    for (let j = 0; j < stride; j += 4) normals[i*stride+j+3] = rough[j]!
  }
  return { id, color: arrayTexture(colors, true), detail: arrayTexture(normals, false) }
}

export type TerrainMaps = Awaited<ReturnType<typeof loadTerrainMaps>>

// Layer, asphalt coverage, ice coverage, albedo scale. Mixed Rally reuses
// gravel relief for soil and asphalt relief for the pale concrete apron.
function layer(id: TrackId, name: string) {
  const keys: readonly string[] = palettes[id]
  let key = name
  let scale = 1
  if (name === 'ice') key = 'snow'
  if (name === 'mud') {
    key = keys.includes('ground') ? 'ground' : 'gravel'
    if (key === 'gravel') scale = .38
  }
  if (name === 'rock' && !keys.includes('rock')) key = 'gravel'
  if (name === 'sand') { key = 'gravel'; scale = 1.25 }
  if (name === 'concrete') { key = 'asphalt'; scale = 1.65 }
  const index = keys.indexOf(key)
  if (index < 0) throw new Error(`Missing ${name} in ${id}`)
  return `vec4(${index}.0, ${name==='asphalt' ? '1.' : '0.'}, ${name==='ice' ? '1.' : '0.'}, ${scale.toFixed(2)})`
}

const splat = `
  varying vec4 ribbon; // planar world X/-Z, fractional band, signed cross-road metres
  varying vec4 road;   // centreline metres, signed curvature, wetness, height below eye
  uniform highp sampler2D rutMap;
  uniform highp sampler2DArray colors;
  uniform highp sampler2DArray details;

  float hashCell(vec2 cell) {
    vec3 p = fract(cell.xyx * vec3(.1031,.1030,.0973));
    p += dot(p,p.yzx+33.33);
    return fract((p.x+p.y)*p.z);
  }
  float field(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f*f*(3.-2.*f);
    return mix(mix(hashCell(i),hashCell(i+vec2(1,0)),f.x),
               mix(hashCell(i+vec2(0,1)),hashCell(i+1.),f.x),f.y);
  }
  float luminanceHeight(vec3 c) {
    return sqrt(max(dot(c,vec3(.25,.65,.10)),.0001));
  }
  // Narrow the overlap around the height crossing. Endpoints stay pure.
  float coverage(float w, vec3 low, vec3 high) {
    float h = clamp(luminanceHeight(high)-luminanceHeight(low),-.36,.36);
    return smoothstep(.28,.72,w+.60*h);
  }
  float stripe(float distanceM, float halfWidth, float pixel) {
    return (1.-smoothstep(halfWidth-pixel,halfWidth+pixel,abs(distanceM)))
         * min(1.,halfWidth/pixel);
  }
`

export function terrainSurface(route: Route, maps: TerrainMaps, ruts:Ruts) {
  const { layout, id } = route
  const seq = layout.bands.map(b => layer(id,b[1]))
  seq.push(seq[0]!,seq[0]!)
  const material = new MeshStandardMaterial({name:'Rally ribbon'})
  material.addEventListener('dispose',()=>ruts.map.dispose())
  material.customProgramCacheKey = () => 'ribbon-6-'+id
  material.onBeforeCompile = shader => {
    shader.uniforms.rutMap={value:ruts.map}
    shader.uniforms.colors = { value: maps.color }
    shader.uniforms.details = { value: maps.detail }
    shader.vertexShader = `
      attribute vec2 sector;
      attribute float aCurvature;
      attribute float aWetness;
      varying vec4 ribbon;
      varying vec4 road;
    ` + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      ribbon = vec4(position.x, -position.z, sector);
      road = vec4(uv.y, aCurvature, aWetness, cameraPosition.y-position.y);
    `)
    shader.fragmentShader = splat + `
      const vec4 bands[${seq.length}] = vec4[](${seq.join(',')});
      const vec4 verge = ${layer(id,layout.verge)};
      const vec4 outer = ${layer(id,layout.outer)};
      const vec4 cover = ${layer(id,id==='snowyMountain' ? 'snow' : 'grass')};
      const vec4 stone = ${layer(id,'rock')};
    ` + shader.fragmentShader.replace('#include <map_fragment>', `
      float lateral = abs(ribbon.w);
      float macroField = field(ribbon.xy*.024);
      float grain = field(ribbon.xy*1.72);
      float border = lateral + (grain-.5)*.21 + (macroField-.5)*.12;
      vec3 toEye = normalize(vViewPosition) * mat3(viewMatrix);
      float nearRoad = (1.-smoothstep(12.,58.,length(vViewPosition))) * (1.-smoothstep(9.,12.,lateral));
      float hill = smoothstep(9.2,14.,border);
      float steep = 1. - abs((vec4(normalize(vNormal),0.) * viewMatrix).y);
      int bandIndex = int(floor(ribbon.z));
      vec4 a = bands[bandIndex], b = bands[bandIndex+1];
      float w = fract(ribbon.z);
      if (border > 6.6) {
        a = verge;
        b = outer;
        w = smoothstep(6.8,8.7,border);
        if (border > 9.2) {
          a = outer;
          b = cover;
          w = hill;
          if (border > 14.) {
            a = cover;
            b = stone;
            w = smoothstep(.015,.21,steep+.12*(macroField-.5))*smoothstep(14.,19.,border);
          }
        }
      }
      // Explicit gradients preserve mip selection across nonuniform layer choices.
      vec2 st = ribbon.xy*.245 + vec2(.52,.27)*macroField;
      vec2 dx = dFdx(st), dy = dFdy(st);
      // A short height offset preserves crack depth in glancing light.
      if (nearRoad>.02) {
        float height = luminanceHeight(textureGrad(colors,vec3(st,a.x),dx,dy).rgb);
        st += vec2(toEye.x,-toEye.z)*nearRoad*clamp(height-.39,-.33,.33)*.009/max(.29,toEye.y);
      }
      vec3 albedo = textureGrad(colors,vec3(st,a.x),dx,dy).rgb*a.w;
      vec4 relief = textureGrad(details,vec3(st,a.x),dx,dy);
      vec2 mask = a.yz;
      if (a.x == b.x) {
        // Ice, compacted mud and concrete can share a layer with the
        // previous sector. Reuse both samples when only the finish differs.
        float weight = smoothstep(.28,.72,w);
        albedo *= mix(1.,b.w/a.w,weight);
        mask = mix(mask,b.yz,weight);
      } else if (w > 0.) {
        vec3 top = textureGrad(colors,vec3(st,b.x),dx,dy).rgb*b.w;
        float weight = coverage(w,albedo,top);
        albedo = mix(albedo,top,weight);
        relief = mix(relief,textureGrad(details,vec3(st,b.x),dx,dy),weight);
        mask = mix(mask,b.yz,weight);
      }
      if (border > ${roadEdge-.65} && border <= 6.6) {
        vec3 shoulder = textureGrad(colors,vec3(st,verge.x),dx,dy).rgb;
        float edge = coverage(smoothstep(${roadEdge-.13},${roadEdge+.52},border),albedo,shoulder);
        albedo = mix(albedo,shoulder,edge);
        relief = mix(relief,textureGrad(details,vec3(st,verge.x),dx,dy),edge);
        mask *= 1.-edge;
      }
      albedo *= 1.+(macroField-.5)*mix(vec3(.12),vec3(.63,.49,.32),hill);
      relief.rg = mix(relief.rg,vec2(.5),hill*.55+mask.y*.9);
      relief.a = mix(relief.a,.13,mask.y);
      albedo *= mix(vec3(1.),vec3(.38,.59,.78),mask.y);

      float px = max(.008,.65*fwidth(ribbon.w));
      float py = max(.015,.65*fwidth(road.x));
      float apex = clamp(road.y*${id==='mixedRally' ? '212.' : '116.'},-1.,1.);
      float line = abs(ribbon.w-3.45*apex);
      float wear = (1.-smoothstep(.07,.58,abs(line-.81)))*(.10+.10*abs(apex));
      wear += .045*(1.-smoothstep(.55,1.64,line));
      float dash = stripe(fract(road.x/${(route.length/Math.round(route.length/9)).toFixed(6)})*9.-4.5,1.52,py);
      float marking = stripe(lateral-5.08,.081,px) + stripe(lateral,.064,px)*dash;
      float chalk = .57 * marking * smoothstep(.13,.81,grain*.7+luminanceHeight(albedo)*.6);
      albedo = mix(albedo*(1.-wear*mask.x),vec3(.76,.73,.64),chalk*mask.x);
      float wet = clamp(${id==='rainyMudForest' ? '.42' : '0.'} + road.z*(.74+.18*grain),0.,1.);
      vec2 microUV=ribbon.xy*1.77;
      vec2 ddx=dFdx(microUV), ddy=dFdy(microUV);
      float powder=${id==='snowyMountain' ? '1.' : id==='mixedRally' ? 'float(a.x==3. && lateral<5.6)' : '0.'};
      float pressed=0.;
      if (nearRoad>.01) {
        vec4 detail=textureGrad(details,vec3(microUV,a.x),ddx,ddy);
        relief.rg += (detail.rg-.5)*nearRoad*.58;
        float particles=field(ribbon.xy*42.);
        albedo*=1.+(particles-.5)*nearRoad*.22;
        if (powder>0.) {
          float drift=field(vec2(ribbon.w*1.6,road.x*.13));
          albedo*=mix(vec3(.48,.61,.78),vec3(1.02,1.03,1.06),drift);
          relief.rg+=vec2(.11*(drift-.5),.053*(grain-.5));
        }
        vec2 cell=vec2(.5+ribbon.w/16.,road.x/${route.length.toFixed(5)})+vec2(.5/128.,.5/4096.);
        vec3 rut=texture2D(rutMap,cell).rgb;
        float leftDepth=texture2D(rutMap,cell-vec2(1./128.,0.)).r;
        float rightDepth=texture2D(rutMap,cell+vec2(1./128.,0.)).r;
        float ridge=rut.g*(1.-rut.r);
        pressed=rut.r*nearRoad;
        float tread=smoothstep(.28,.64,fract(road.x*5.2+abs(ribbon.w)*2.75));
        vec3 base=mix(vec3(.043,.021,.012),vec3(.115,.157,.20),rut.b);
        albedo=mix(albedo,base*(.8+.36*tread),pressed);
        albedo*=1.+ridge*.37*nearRoad;
        relief.rg+=vec2(rightDepth-leftDepth,(tread-.5)*pressed)*.125*nearRoad;
      }
      albedo*=mix(vec3(1.),vec3(.46,.63,.26),hill*${id==='snowyMountain' ? '0.' : '1.'});
      diffuseColor.rgb *= albedo*(1.-.46*wet);
    `).replace('#include <roughnessmap_fragment>', `
      float roughnessFactor = clamp(mix(relief.a-.21*wear*mask.x-.22*pressed,.115,wet),.11,1.);
      roughnessFactor=mix(roughnessFactor,.97,hill);
    `).replace('#include <normal_fragment_maps>', `
      vec2 slope = relief.rg * 2.0 - 1.0;
      normal = normalize(normal + mat3(viewMatrix) * vec3(slope.x,0.,-slope.y) * (1.28+.44*nearRoad-.87*wet));
    `).replace('#include <fog_fragment>', `
      #ifdef USE_FOG
        float haze = fogDensity * vFogDepth * (1. + .48*smoothstep(-8.,21.,road.w));
        gl_FragColor.rgb = mix(gl_FragColor.rgb,fogColor,1.-exp(-haze*haze));
      #endif
    `)
  }
  return material
}
