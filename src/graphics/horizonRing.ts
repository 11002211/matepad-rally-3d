import {
  BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Mesh, MeshBasicMaterial,
  type Vector3,
} from 'three'
import type { TrackId } from '../config/modes'

const profiles = {
  sunsetAsphaltMeadow: { relief:.34, shadow:0x553d61, sun:0xed986b, seed:17 },
  rainyMudForest: { relief:.38, shadow:0x24384c, sun:0x879498, seed:53 },
  snowyMountain: { relief:.56, shadow:0x516a9a, sun:0xfff8e1, seed:31 },
  mixedRally: { relief:.39, shadow:0x41576b, sun:0xdca575, seed:71 },
}

// Camera-centred scenery at infinity. Bake aerial perspective into each
// ridge since FogExp2 at these radii would erase the entire silhouette.
export function horizonRing(id: TrackId, fog: Color, sunDir: Vector3) {
  const profile = profiles[id]
  const shadow = new Color(profile.shadow), light = new Color(profile.sun)
  const positions: number[] = [], colors: number[] = [], indices: number[] = []
  const tint = new Color(), segments = 192
  const snowy = id === 'snowyMountain'
  const mist = id === 'rainyMudForest' ? .58 : 1
  for (let layer=0;layer<3;layer++) {
    const radius = 350+layer*52
    const phase = profile.seed+layer*8.47
    const strength = (.56-.16*layer)*mist
    const start = positions.length/3
    // All angular frequencies are integers so each ridge closes at 2π.
    function crest(t: number) {
      const valley = .18*Math.sin(3*t+phase)+.14*Math.cos(7*t-phase)
      const rock = .075*Math.cos(17*t+phase)+.049*Math.sin(29*t)+.027*Math.sin(69*t+phase)
      return profile.relief*(.55+.16*layer+valley+rock)
    }
    for (let i=0;i<segments;i++) {
      const t = Math.PI*2*i/segments
      const dx = Math.sin(t), dz = Math.cos(t)
      const height = crest(t)
      const slope = (crest(t+.017)-crest(t-.017))/.034
      const incidence = (dz*sunDir.x-dx*sunDir.z)*slope-dx*sunDir.x-dz*sunDir.z
      const lit = Math.max(0,Math.min(1,.36+.29*incidence))
      const spur = .037*Math.sin(23*t+phase)
      for (let j=0;j<4;j++) {
        const r = radius*(1+(j-3)*(.021+spur*.31))
        const elevation = j===0 ? -.26 : j===1 ? height*.43 : j===2 ? height*.82+spur*.42 : height
        positions.push(dx*r,elevation*r,dz*r)
        const snow = snowy && j>=2 ? Math.max(0,Math.min(1,(elevation-.29+spur)*7)) : 0
        const face = lit*(j===1 ? .17 : .34)+snow*.57
        tint.copy(shadow).lerp(light,face)
        const contrast = j===0 ? 0 : j===1 ? .27 : j===2 ? .78 : 1
        tint.lerp(fog,1-strength*contrast)
        colors.push(tint.r,tint.g,tint.b)
        if (j===3) continue
        const a = start+i*4+j, b = start+((i+1)%segments)*4+j
        indices.push(a,b,a+1,b,b+1,a+1)
      }
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3))
  geometry.setAttribute('color',new Float32BufferAttribute(colors,3))
  geometry.setIndex(indices)
  const mesh = new Mesh(geometry,new MeshBasicMaterial({
    name:'Distant ridges',vertexColors:true,side:DoubleSide,fog:false,
  }))
  mesh.name = 'Distant ridges'
  mesh.frustumCulled = false
  mesh.renderOrder = 8
  return mesh
}
