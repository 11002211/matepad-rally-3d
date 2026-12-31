import {
  BufferGeometry, Color, DoubleSide, Float32BufferAttribute, InstancedMesh,
  MeshStandardMaterial, Object3D, Vector3, type Group, type Material,
} from 'three'
import { foliageMaterial } from './environmentProps'
import { woodland } from './woodland'
import { Kit } from './pcBuildings'
import type { Track } from '../terrain/trackBuilder'
import { crossHeight } from '../terrain/route'

// A continuous ring of weathered ledges with bedding planes and a crown
// of powder in the high passes. The base extends below the adjacent bank.
function escarpment(snow:boolean,forest:boolean) {
  const pos:number[]=[],rgb:number[]=[],index:number[]=[]
  const tint=new Color()
  const rings=14,n=24
  for(let j=0;j<=rings;j++) for(let i=0;i<n;i++) {
    const a=i*2*Math.PI/n, y=j/rings
    const seam=Math.sin(j*2.64)*.058
    const taper=j===rings ? .008 : j===rings-1 ? .42 : .94-.25*y
    const crag=.102*Math.sin(7*a+.4*y)+.085*Math.sin(3*a)+.097*Math.sin(9*a-j*.21)
    const r=(1+crag+seam)*taper
    const h=y*1.42-.42+y*(.13*Math.sin(3*a)+.08*Math.cos(a*7))*.5
    pos.push(Math.sin(a)*r,h,Math.cos(a)*r)
    tint.setHex(snow ? 0x546070 : forest ? 0x494732 : 0x91715b)
    if (snow && h>.77+Math.sin(a*9)*.085) tint.setHex(0xdce8fa)
    if (forest && h>.64) tint.setHex(0x61723b)
    tint.multiplyScalar(.91+seam*2.55+crag*.94)
    rgb.push(tint.r,tint.g,tint.b)
    const a0=j*n+i, a1=j*n+(i+1)%n
    if (j<rings) index.push(a0,a1,a0+n,a1,a1+n,a0+n)
  }
  const g=new BufferGeometry()
  g.setAttribute('position',new Float32BufferAttribute(pos,3))
  g.setAttribute('color',new Float32BufferAttribute(rgb,3))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}

function grassClump() {
  const g=new BufferGeometry()
  const pos:number[]=[], color:number[]=[], flex:number[]=[]
  for (let i=0;i<21;i++) {
    const a=i*2.4, x=Math.cos(a)*i*.023,z=Math.sin(a)*i*.023
    const h=.12+.149*Math.sin(i*34)**2
    const dx=.028*Math.cos(i*12),dz=.028*Math.sin(i*12)
    pos.push(x-dx,-.05,z-dz,x+dx,-.05,z+dz,x*1.39,h,z*1.39)
    color.push(.43,.43,.43,.43,.43,.43,1,1,1)
    flex.push(0,0,.31)
  }
  g.setAttribute('position',new Float32BufferAttribute(pos,3))
  g.setAttribute('color',new Float32BufferAttribute(color,3))
  g.setAttribute('flex',new Float32BufferAttribute(flex,1))
  g.setAttribute('pigment',new Float32BufferAttribute(new Float32Array(pos.length).fill(1),3))
  g.computeVertexNormals()
  return g
}

function turbines(group:Group,track:Track) {
  const tower=new Kit(), blades=new Kit()
  tower.drum(0,14,0,1.18,.52,42,0xd1d7df,18)
  tower.box(0,35,-.35,1.8,1.68,3.86,0xf1f0ef)
  blades.drum(0,0,0,1,1,1.87,0xc6c8cb)
  for (let i=0;i<3;i++) {
    const a=i*Math.PI*2/3
    for(let j=0;j<12;j++) {
      const r=1.4+j*1.28
      const w=.53+.63*Math.sin(.3+j*.28)-j*.021
      blades.box(-r*Math.sin(a),r*Math.cos(a),0,w,1.34,.25,j===10 ? 0xe75723 : 0xeee9df,a)
    }
  }
  const material=new MeshStandardMaterial({vertexColors:true,roughness:.62})
  const count=14
  const bases=new InstancedMesh(tower.finish('Wind farms'),material,count)
  const rotors=new InstancedMesh(blades.finish('Turbines'),material,count)
  const hubs:Vector3[]=[]
  const pose=new Object3D()
  for (let i=0;i<count;i++) {
    const j=Math.floor((i+.35)*track.route.count/count), r=track.route.rows[j]!
    const side=i%2 ? -1 : 1
    const d=60*side
    pose.position.set(r.x+r.tz*d,r.y+crossHeight(d,j/track.route.count),r.z-r.tx*d)
    pose.updateMatrix()
    bases.setMatrixAt(i,pose.matrix)
    hubs.push(pose.position.clone().add(new Vector3(0,35,2)))
  }
  rotors.frustumCulled=false
  group.add(bases,rotors)
  return (time:number)=>{
    for(let i=0;i<count;i++) {
      pose.position.copy(hubs[i]!)
      pose.rotation.z=time*(.65+.026*i)+i
      pose.updateMatrix()
      rotors.setMatrixAt(i,pose.matrix)
    }
    rotors.instanceMatrix.needsUpdate=true
  }
}

export function biomes(track:Track,pc:boolean,density:number) {
  const {route,group}=track
  const meadow=route.id==='sunsetAsphaltMeadow', snow=route.id==='snowyMountain'
  const forest=route.id==='rainyMudForest'
  const wind=meadow ? turbines(group,track) : null
  woodland(group,route)
  let seed=4183
  const rand=()=> (seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296
  const pose=new Object3D(), tint=new Color()
  const near:InstancedMesh[]=[], far:InstancedMesh[]=[]
  function place(g:BufferGeometry,m:Material,first:number,last:number,amount:number,blade:boolean) {
    const batch=new InstancedMesh(g,m,amount)
    let written=0
    for (let i=0;i<amount;i++) {
      const row=first+(last-first)*rand(), k=Math.floor(row), r=route.rows[k]!, b=route.rows[k+1]!
      const u=row-k, sign=rand()<.5 ? -1 : 1
      const d=sign*(blade ? 6.55+rand()*3.36 : 19.8+rand()*6)
      if (!blade && (Math.abs(route.curvature(k)*d)>.44 || k<28 || k>route.count-24)) continue
      const x=r.x+r.tz*d, z=r.z-r.tx*d
      const a=route.relief(k,d), c=route.relief(k+1,d)
      const y=r.y+(b.y-r.y)*u+crossHeight(d,row/route.count)+a+(c-a)*u
      pose.position.set(x+u*(b.x+b.tz*d-x),y,z+u*(b.z-b.tx*d-z))
      const w=.63+rand()*.48
      pose.rotation.set(0,Math.atan2(r.tx,r.tz)+rand()*(blade ? 6.28 : .28),0)
      if (blade) pose.scale.set(w,w*(.48+rand()*.71),w)
      else pose.scale.set(4.6*w,(snow ? 21 : forest ? 7 : 13)*w,6*w)
      pose.updateMatrix()
      batch.setMatrixAt(written,pose.matrix)
      if (blade) tint.setHex(forest ? 0x688044 : meadow ? 0xbcaf54 : 0xa59759).multiplyScalar(.61+.59*rand())
      else tint.setScalar(.73+.37*rand())
      batch.setColorAt(written++,tint)
    }
    if (!written) return
    batch.count=written
    batch.receiveShadow=true
    batch.castShadow=!blade
    batch.name=blade ? 'Wind grass' : 'Weathered escarpment'
    batch.computeBoundingSphere()
    group.add(batch)
    ;(blade ? near : far).push(batch)
  }
  const grass=grassClump(), cliff=escarpment(snow,forest)
  const tuft=foliageMaterial(group)
  tuft.side=DoubleSide
  const stone=new MeshStandardMaterial({vertexColors:true,roughness:.93})
  for (let i=0;i<route.count;i+=44) {
    const end=Math.min(route.count,i+44)
    if (!snow) place(grass,tuft,i,end,Math.floor((end-i)*density*(pc ? 16 : 7)),true)
    if (!meadow && rand()<(snow ? .88 : .53)) place(cliff,stone,i,end,pc ? 10 : 6,false)
  }
  for (const item of group.children) if (item instanceof InstancedMesh &&
    /^(Shrub|Grass|Deciduous|Conifer|Outcrop|Dry grass|Angular stones)$/.test(item.name)) {
    item.computeBoundingSphere()
    far.push(item)
  }
  function cull(set:InstancedMesh[],x:number,z:number,max:number) {
    for (let i=0;i<set.length;i++) {
      const item=set[i]!, b=item.boundingSphere!
      item.visible=(b.center.x-x)**2+(b.center.z-z)**2<(max+b.radius)**2
    }
  }
  return (x:number,z:number,t:number)=>{
    wind?.(t)
    cull(near,x,z,pc ? 92 : 57)
    cull(far,x,z,pc ? 325 : 205)
  }
}
