import {
  IcosahedronGeometry, MeshLambertMaterial, type Group,
} from 'three'
import type { Route } from '../terrain/route'
import { edgeDetails } from './edgeDetails'
import { floraModel } from './floraModels'
import { Scenery, triangles } from './scenery'
import { worldLandmarks } from './worldLandmarks'

// One clock per stage, shared by every foliage batch and shader variant.
const windClocks = new WeakMap<Group,{value:number}>()
export function updateWind(group: Group, seconds: number) {
  const clock = windClocks.get(group)
  if (clock) clock.value = seconds
}

export function foliageMaterial(group: Group, cloth=false) {
  const clock = windClocks.get(group) ?? { value: 0 }
  windClocks.set(group,clock)
  const material = new MeshLambertMaterial({flatShading:true,vertexColors:true})
  material.customProgramCacheKey = () => cloth ? 'rally-flags-v1' : 'rally-flora-v2'
  material.onBeforeCompile = shader => {
    const chunk = '#include <begin_vertex>'
    const colors = '#include <color_vertex>'
    if (!shader.vertexShader.includes(chunk) || !shader.vertexShader.includes(colors) ||
        shader.uniforms.uTime) throw new Error('Unexpected Three.js wind shader layout')
    shader.uniforms.uTime = clock
    // A thin leaf transmits light. Preserve the blade tint on the back
    // face even when its normal points away from the low directional key.
    if (!cloth) shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      outgoingLight=max(outgoingLight,diffuseColor.rgb*vec3(.22,.285,.19));
      #include <opaque_fragment>`)
    if (!cloth) {
      // Three has already multiplied the neutral vertex AO by instanceColor.
      // Apply the bark/leaf pigment once. Keep branch joints rigid.
      shader.vertexShader = 'attribute vec3 pigment;\nattribute float flex;\n' +
        shader.vertexShader.replace(colors,colors+'\nvColor.rgb *= pigment;')
    }
    shader.vertexShader = 'uniform float uTime;\n' + shader.vertexShader.replace(chunk,`
      #include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 instPos = instanceMatrix[3].xyz;
        float swayAmp = ${cloth ? 'mix(0.36, 0.046, smoothstep(0.2, 1.2, length(instanceMatrix[0].xyz)))' : 'flex'};
        float sway = sin(uTime * 1.6 + instPos.x * 0.25 + instPos.z * 0.19)
                     * max(0.0, position.y) * swayAmp;
        ${cloth ? `
          float ripple = sin(6.2*uTime + instPos.z*.38 - uv.x*8.4 + uv.y*.58);
          float freeEdge = uv.x * max(0.,position.y);
          transformed.z += uv.x*sway*2.2 + freeEdge*ripple*.105;
          transformed.y += freeEdge*.024*ripple;
        ` : 'transformed.x += sway;'}
      #endif
    `)
  }
  return material
}

// Desired populations at full density. Fixed scenery, road signs and
// shoulder details get first claim on the same per-stage triangle budget.
const populations = {
  sunsetAsphaltMeadow: [1800,8000,1200,520],
  rainyMudForest: [3200,6800,1600,640],
  snowyMountain: [2500,4000,900,1700],
  mixedRally: [1900,6600,1300,850],
} as const

export function environmentProps(route: Route, group: Group, density=1) {
  const snow = route.id==='snowyMountain', forest = snow || route.id==='rainyMudForest'
  const stage = new Scenery(route,group,density)
  const wind = foliageMaterial(group)
  worldLandmarks(stage)
  edgeDetails(stage,wind)

  const tree = floraModel(forest ? 'Conifer' : 'Deciduous',snow)
  const grass = floraModel('Grass',snow)
  const bush = floraModel('Shrub',snow)
  const stone = new IcosahedronGeometry(.5)
  stone.name='Outcrop'
  const rock = new MeshLambertMaterial({flatShading:true})
  const models=[tree,grass,bush,stone]
  const target=populations[route.id]
  let desired=0
  for (let i=0;i<models.length;i++) desired+=target[i]!*triangles(models[i]!)
  const fraction=Math.min(density,(stage.limit-stage.total)/desired)
  if (fraction<=0) throw new Error('No triangle capacity left for flora')
  // Tints are converted from sRGB to linear by Color.setHex. The lowest
  // channel is 0xee (0.855 linear), independent of the species palette.
  const tints=[0xfffaee,0xf1fff6,0xf5faff,0xfefff2,0xeefff0]
  for (let i=0;i<models.length;i++) {
    const geometry=models[i]!
    const blade=geometry===grass, outcrop=geometry===stone
    const place=stage.shape(geometry.name,geometry,outcrop ? rock : wind,!blade,144)
    let seed=route.count+173*i
    const rand=()=> (seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296
    const count=Math.floor(target[i]!*fraction)
    for (let k=0;k<count;k++) {
      const scale=.69+rand()*.68
      const radius=scale*(blade ? .39 : outcrop ? 1.65 : geometry===tree ? 3.55 : 1.28)
      // Use independent species streams so changes in a population do
      // not reshuffle every other species along the track.
      for (let retry=0;retry<64;retry++) {
        const d=(rand()<.5 ? -1 : 1)*(blade ? 11.35+rand()*7 : 15+rand()*38)
        const p=stage.anchor(Math.floor(rand()*route.count),d)
        if (!stage.clear(p,radius,blade ? 5.2 : 6.5,false)) continue
        const yaw=rand()*Math.PI*2
        if (outcrop) {
          place(p,0,.34*scale,0,3*scale,2*scale,2.4*scale,
            rand()<.5 ? 0x737172 : 0x918779,yaw,rand()*.48)
        } else {
          const tint=tints[Math.floor(rand()*tints.length)]!
          place(p,0,0,0,scale,scale*(.91+.18*rand()),scale,tint,yaw)
        }
        break
      }
    }
  }
  stage.build()
}
