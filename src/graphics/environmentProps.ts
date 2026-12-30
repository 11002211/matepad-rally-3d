import {
  BoxGeometry, Color, ConeGeometry, CylinderGeometry, DodecahedronGeometry,
  InstancedMesh, MeshLambertMaterial, Object3D, TorusGeometry, type Group, type BufferGeometry,
} from 'three'
import { belt, crossHeight, Sample, type Route } from '../terrain/route'

// One clock per stage, shared by every foliage batch and shader variant.
const windClocks = new WeakMap<Group,{value:number}>()
export function updateWind(group: Group, seconds: number) {
  const clock = windClocks.get(group)
  if (clock) clock.value = seconds
}

export function foliageMaterial(group: Group, cloth=false) {
  const clock = windClocks.get(group) ?? { value: 0 }
  windClocks.set(group,clock)
  const material = new MeshLambertMaterial({flatShading:true})
  material.customProgramCacheKey = () => cloth ? 'rally-flags-v1' : 'rally-foliage-v1'
  material.onBeforeCompile = shader => {
    const chunk = '#include <begin_vertex>'
    if (!shader.vertexShader.includes(chunk) || shader.uniforms.uTime) return
    shader.uniforms.uTime = clock
    shader.vertexShader = 'uniform float uTime;\n' + shader.vertexShader.replace(chunk,`
      #include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 instPos = instanceMatrix[3].xyz;
        float swayAmp = mix(0.36, 0.046, smoothstep(0.2, 1.2, length(instanceMatrix[0].xyz)));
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

// Counts are whole props. Split batches spatially so bends and distant sectors can be culled.
const budgets = {
  sunsetAsphaltMeadow: [1800,8000,1200,520],
  rainyMudForest: [3200,6800,1600,640],
  snowyMountain: [2500,4000,900,1700],
  mixedRally: [1900,6600,1300,850],
} as const

export function environmentProps(route: Route, group: Group, density=1) {
  const snow = route.id === 'snowyMountain', forest = snow || route.id === 'rainyMudForest'
  const [t,g,b,rocks] = budgets[route.id]
  const trees=Math.round(t*density), grass=Math.round(g*density), bushes=Math.round(b*density)
  const box = new BoxGeometry(), stone = new DodecahedronGeometry(.5)
  const cone = new ConeGeometry(.5,1,7), tuft = new ConeGeometry(.5,1,4)
  const tire = new TorusGeometry(.35,.13,5,12)
  tire.rotateX(Math.PI/2)
  const trunk = new CylinderGeometry(.33,.5,1,6)
  const material = new MeshLambertMaterial({flatShading:true})
  const leaves = stone.clone()
  const wind = foliageMaterial(group)
  const dummy = new Object3D(), tint = new Color(), sample = new Sample()
  let seed = trees
  const rand = () => (seed = Math.imul(seed,1664525)+1013904223 >>> 0)/4294967296
  const batches = new Map<number,Map<BufferGeometry,number[]>>()
  let x = 0, y = 0, z = 0, yaw = 0, sector = 0
  function anchor(i: number,d: number) {
    const r = route.rows[i]!
    x = r.x+r.tz*d
    z = r.z-r.tx*d
    yaw = Math.atan2(r.tx,r.tz)
    sector = Math.floor(i/100)
    // Interpolate on the actual transverse triangle edge, even on steep banks.
    let j = 1
    while (belt[j]! < d) j++
    const a = belt[j-1]!, b = belt[j]!, t = i/route.count
    y = r.y + (crossHeight(a,t)*(b-d)+crossHeight(b,t)*(d-a))/(b-a)
  }
  function piece(shape: BufferGeometry, h: number,w: number,height: number,depth: number,
    color: number,angle = yaw, tilt = 0, lateral = 0, forward = 0) {
    let batch = batches.get(sector)
    if (!batch) batches.set(sector,batch=new Map())
    let data = batch.get(shape)
    if (!data) batch.set(shape,data=[])
    dummy.position.set(x+lateral*Math.cos(yaw)+forward*Math.sin(yaw),y+h,
      z-lateral*Math.sin(yaw)+forward*Math.cos(yaw))
    dummy.rotation.set(0,angle,tilt,'YXZ')
    dummy.scale.set(w,height,depth)
    dummy.updateMatrix()
    data.push(...dummy.matrix.elements,color)
  }
  for (let k=0;k<trees+grass+bushes+rocks;k++) {
    const tree = k<trees, blade = k>=trees && k<trees+grass
    let attempts = 0
    do {
      const d = (rand()<.5 ? -1 : 1)*(blade ? 11.2+rand()*6 : 15+rand()*38)
      anchor(Math.floor(rand()*route.count),d)
      route.sample(x,z,sample)
      if (++attempts>100) throw new Error('No clear bank')
    } while (Math.abs(sample.distance)<(blade ? 11 : 14))
    const scale = .65+rand()*.8, angle = rand()*6.28
    if (tree) {
      const h = (forest ? 9 : 6)*scale
      piece(trunk,h*.23,.46*scale,h*.55,.46*scale,0x61402c)
      if (forest) {
        piece(cone,h*.5,h*.52,h*.65,h*.52,rand()<.5 ? 0x153e36 : 0x235340,angle)
        piece(cone,h*.77,h*.38,h*.58,h*.38,snow ? 0xd1e1e6 : 0x38614b,angle)
      } else {
        piece(leaves,h*.68,h*.83,h*.82,h*.77,rand()<.5 ? 0x57742e : 0x355c34,angle)
        piece(leaves,h*.84,h*.58,h*.64,h*.56,rand()<.5 ? 0x82963a : 0x688837,angle,0,h*.18)
      }
    } else if (blade) {
      for (let j=-1;j<=1;j++) piece(tuft,.15*scale,.13,.49*scale,.16,
        snow ? 0xa29b80 : rand()<.5 ? 0xa49e49 : 0x688031,angle,j*.52)
    } else if (k<trees+grass+bushes) {
      piece(leaves,.36*scale,1.8*scale,1.4*scale,1.6*scale,snow ? 0x678581 : 0x486929,angle)
    } else {
      piece(stone,.38*scale,3*scale,2*scale,2.4*scale,rand()<.5 ? 0x737172 : 0x918779,angle,rand()*.6)
    }
  }

  // One signed apex per section, on the outside of the strongest turn.
  for (let n=0;n<36;n++) {
    let bend = 0, apex = 0
    for (let i=Math.floor(n*route.count/36); i<Math.floor((n+1)*route.count/36);i++) {
      const a = route.rows[i]!, b = route.rows[i+1]!
      const turn = a.tz*b.tx-a.tx*b.tz
      if (Math.abs(turn)>Math.abs(bend)) { bend = turn; apex = i }
    }
    const side = bend>0 ? -1 : 1
    anchor(apex,side*11.35)
    piece(box,.9,.12,1.9,.12,0x454442)
    piece(box,1.8,1.45,1.18,.09,0xfffbea)
    for (const j of [-1,1]) piece(box,1.8+j*.23,.75,.21,.04,0xc51e23,yaw,j*side*.76,0,-.07)
    anchor((apex+2)%route.count,side*11.4)
    for (let j=0;j<4;j++) piece(tire,.13+j*.25,1,1,1,0x24262c)
    // Fence beams join consecutive posts in world space.
    for (let j=0;j<=6;j++) {
      const i = (Math.floor(n*route.count/36)+j)%route.count
      anchor(i,-side*12)
      piece(box,.68,.17,1.55,.17,0x795037)
      if (!j) continue
      const ax=x, ay=y, az=z
      anchor((i+route.count-1)%route.count,-side*12)
      const len = Math.hypot(ax-x,az-z)
      yaw = Math.atan2(ax-x,az-z)
      x = (x+ax)/2
      z = (z+az)/2
      const slope = Math.atan2(ay-y,len)
      y = (y+ay)/2
      for (const h of [.65,1.23]) piece(box,h,len/Math.cos(slope),.15,.09,0xa97849,yaw-Math.PI/2,slope)
    }
  }
  for (const batch of batches.values()) for (const [geometry,data] of batch) {
    const foliage = geometry===leaves || geometry===cone || geometry===tuft
    const mesh = new InstancedMesh(geometry,foliage ? wind : material,data.length/17)
    for (let i=0;i<mesh.count;i++) {
      mesh.setMatrixAt(i,dummy.matrix.fromArray(data,i*17))
      mesh.setColorAt(i,tint.setHex(data[i*17+16]!))
    }
    mesh.castShadow = geometry!==tuft
    mesh.receiveShadow = true
    group.add(mesh)
  }
}
