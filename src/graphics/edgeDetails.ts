import {
  CylinderGeometry, DodecahedronGeometry, MeshLambertMaterial, OctahedronGeometry,
} from 'three'
import { roadEdge } from '../terrain/route'
import { floraModel } from './floraModels'
import type { Scenery } from './scenery'

// A flattened, asymmetric crest with a broad buried base. Each instance
// gets its own longitudinal stretch and follows the local road grade.
function mound() {
  const geometry=new DodecahedronGeometry(.5)
  const v=geometry.getAttribute('position')
  for (let i=0;i<v.count;i++) {
    const x=v.getX(i), y=v.getY(i), z=v.getZ(i)
    v.setXYZ(i,x*(1-.65*y),y*.86+.19*x+.09*Math.sin(z*8),z)
  }
  geometry.computeVertexNormals()
  return geometry
}

export function edgeDetails(stage: Scenery,wind: MeshLambertMaterial) {
  const {route,density}=stage
  const material=new MeshLambertMaterial({flatShading:true})
  const stones=stage.shape('Angular stones',new OctahedronGeometry(.5),material,false,256)
  const meadow=route.id==='sunsetAsphaltMeadow'
  const forest=route.id==='rainyMudForest'
  const snow=route.id==='snowyMountain'
  const name=meadow ? 'Dry grass' : forest ? 'Fallen logs' : snow ? 'Snow banks' : 'Gravel spoil'
  const shape=meadow ? floraModel('Grass',false,true) : forest
    ? new CylinderGeometry(.35,.5,1,6).rotateX(Math.PI/2) : mound()
  const feature=stage.shape(name,shape,meadow ? wind : material,false,256)
  let seed=route.count
  const rand=()=> (seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296
  const count=Math.floor(route.length*density/13)
  for (let i=0;i<count;i++) {
    // Keep the entire footprint inside the band, including yaw and sway.
    const side=rand()<.5 ? -1 : 1
    const row=Math.floor((i+rand())*route.count/count)
    const p=stage.anchor(row,side*(roadEdge+1.57+rand()*.56))
    if (!stage.clear(p,.79,.45)) continue
    for (let j=0;j<3;j++) {
      const size=j===0 ? .29 : .085+rand()*.105
      const x=j===0 ? 0 : (j===1 ? -.29 : .29)
      stones(p,x,size*.13,(rand()-.5)*.79,size,size*.72,size*1.28,
        snow ? 0x8f939f : rand()<.5 ? 0x957b66 : 0x747472,rand()*6.28)
    }
    if (i%2 && !meadow) continue
    const q=stage.anchor(row+1,side*(roadEdge+1.82+rand()*.23))
    if (!stage.clear(q,1.16,.45)) continue
    const a=route.rows[q.row]!, b=route.rows[q.row+1]!
    const slope=-Math.atan2(b.y-a.y,Math.hypot(b.x-a.x,b.z-a.z))
    if (meadow) {
      for (let j=-1;j<=1;j++) {
        const s=.59+rand()*.4
        feature(q,0,-.02-j*.43*slope,j*.43,s,s,s,0xfffaf1,rand()*6.28)
      }
    } else if (forest) {
      feature(q,0,.076,0,.225,.225,1.91,0x765137,(rand()-.5)*.22,0,slope)
    } else {
      feature(q,0,.016,0,snow ? 1.03 : .86,snow ? .87 : .45,1.62+rand()*.39,
        snow ? 0xdfeaf1 : 0x928170,0,0,slope)
    }
  }
}
