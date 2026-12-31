import { pcFestival } from './pcFestival'
import {
  Color, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Object3D,
  type BufferGeometry,
} from 'three'
import type { Track } from '../terrain/trackBuilder'
import { cameraPlatform, house, landmark } from './pcBuildings'

interface Disk {x:number; z:number; r:number}

// A temporary horizontal grid. Reserve the entire route including the far
// side of hairpins, then add the existing landscape's transformed bounds.
function sites(track: Track) {
  const cells=new Map<number,Disk[]>()
  function visit(x:number,z:number,r:number,write:boolean) {
    const item=write ? {x,z,r} : undefined
    for (let i=Math.floor((x-r)/16);i<=Math.floor((x+r)/16);i++)
      for (let j=Math.floor((z-r)/16);j<=Math.floor((z+r)/16);j++) {
        const key=i*65536+j
        const list=cells.get(key)
        if (item) {
          if (list) list.push(item)
          else cells.set(key,[item])
        } else if (list) {
          for (const p of list) if ((p.x-x)**2+(p.z-z)**2<(p.r+r)**2) return false
        }
      }
    return true
  }
  for (const row of track.route.rows) visit(row.x,row.z,12.55,true)
  const m=new Matrix4()
  for (const mesh of track.group.children) {
    if (!(mesh instanceof InstancedMesh)) continue
    const g=mesh.geometry
    if (!g.boundingBox) g.computeBoundingBox()
    const {min,max}=g.boundingBox!
    const w=Math.max(Math.abs(min.x),Math.abs(max.x))
    const h=Math.max(Math.abs(min.y),Math.abs(max.y))
    const d=Math.max(Math.abs(min.z),Math.abs(max.z))
    const wind=g.getAttribute('flex') || mesh.name==='Rally flags' ? .52 : .08
    for (let k=0;k<mesh.count;k++) {
      mesh.getMatrixAt(k,m)
      const e=m.elements
      const radius=Math.hypot(w*Math.abs(e[0]!)+h*Math.abs(e[4]!)+d*Math.abs(e[8]!),
        w*Math.abs(e[2]!)+h*Math.abs(e[6]!)+d*Math.abs(e[10]!))
      visit(e[12]!,e[14]!,radius+wind,true)
    }
  }
  return visit
}

// Sample the rendered triangles, not an analytic approximation of the bank.
// Chunk boundaries contain duplicate cross sections, so store each row once.
function ribbon(track:Track) {
  const positions: ArrayLike<number>[]=[]
  const offsets: number[]=[]
  let stride=0
  for (const mesh of track.group.children) {
    if (!(mesh instanceof Mesh)) continue
    const section=mesh.geometry.getAttribute('sector')
    if (!section) continue
    const pos=mesh.geometry.getAttribute('position')
    if (!stride) {
      stride=1
      while (stride<pos.count && section.getY(stride)>section.getY(stride-1)) stride++
    }
    for (let i=0;i<pos.count-stride;i+=stride) {
      positions.push(pos.array)
      offsets.push(i*3)
    }
  }
  const n=positions.length
  function triangle(x:number,z:number,a:ArrayLike<number>,i:number,b:ArrayLike<number>,j:number,step:number) {
    const dx=x-a[i]!, dz=z-a[i+2]!
    const ux=a[i+step]!-a[i]!, uz=a[i+step+2]!-a[i+2]!
    const vx=b[j]!-a[i]!, vz=b[j+2]!-a[i+2]!
    const det=ux*vz-uz*vx
    if (Math.abs(det)<.00001) return -Infinity
    const u=(dx*vz-dz*vx)/det, v=(dz*ux-dx*uz)/det
    if (u<-.00001 || v<-.00001 || u+v>1.00001) return -Infinity
    return (1-u-v)*a[i+1]!+u*a[i+step+1]!+v*b[j+1]!
  }
  return (row:number,x:number,z:number)=>{
    for (let k=row-5;k<=row+5;k++) {
      const i=(k+n)%n, j=(i+1)%n
      const a=positions[i]!, b=positions[j]!
      for (let p=0;p<stride-1;p++) {
        const lo=offsets[i]!+p*3, hi=offsets[j]!+p*3
        const y=triangle(x,z,a,lo,b,hi,3)
        if (y!==-Infinity) return y
        const other=triangle(x,z,b,hi+3,a,lo+3,-3)
        if (other!==-Infinity) return other
      }
    }
    return -Infinity
  }
}

interface Cluster { shape:BufferGeometry; instances:number[] }

export function pcScenery(track:Track) {
  pcFestival(track.group,track.puddles.time)
  const {route,group}=track
  const reserve=sites(track), ground=ribbon(track)
  const tower=landmark(route.id), lodge=house(route.id,false), annex=house(route.id,true)
  const tripod=cameraPlatform()
  const material=new MeshStandardMaterial({vertexColors:true,roughness:.71,metalness:.035})
  const pose=new Object3D(), color=new Color()
  const clusters=new Map<number,Cluster>()
  const tints=[0xfffcf2,0xf3e3ce,0xe0edf0,0xf9f6ee]
  let cost=0
  function place(shape:BufferGeometry,start:number,sign:number,seed:number) {
    const {max,min}=shape.boundingBox!
    const camera=shape===tripod
    const scale=camera ? 1 : .92+(seed%7)*.024
    const w=scale*Math.max(max.x,-min.x), d=scale*Math.max(max.z,-min.z)
    const radius=Math.hypot(w,d)+.22
    const triangles=shape.index!.count/3
    if (cost+triangles>84000) return
    for (let attempt=0;attempt<48;attempt++) {
      const row=(start+route.count+(attempt%2 ? -1 : 1)*Math.floor(attempt/2))%route.count
      const r=route.rows[row]!
      const distance=camera ? 14.74+attempt%4*.61 : 22+((seed+attempt*13)%43)
      if (Math.abs(route.curvature(row)*distance)>.46) continue
      const x=r.x+r.tz*distance*sign, z=r.z-r.tx*distance*sign
      if (!reserve(x,z,radius,false)) continue
      // Face the road. Point camera platforms towards the approaching field.
      const yaw=Math.atan2(-r.tz*sign,r.tx*sign)+(camera ? -sign*.92 : (seed%5-2)*.13)
      const s=Math.sin(yaw), c=Math.cos(yaw)
      let low=Infinity, high=-Infinity
      for (let i=-2;i<=2;i++) for (let j=-2;j<=2;j++) {
        const y=ground(row,x+.5*(i*w*c+j*d*s),z+.5*(j*d*c-i*w*s))
        low=Math.min(low,y)
        high=Math.max(high,y)
      }
      if (!Number.isFinite(low) || high-low>(camera ? 1.85 : 3.58)) continue
      reserve(x,z,radius,true)
      pose.position.set(x,high+.045,z)
      pose.rotation.set(0,yaw,0)
      pose.scale.setScalar(scale)
      pose.updateMatrix()
      const key=Math.floor(row/192)*4+(camera ? 0 : shape===tower ? 1 : shape===lodge ? 2 : 3)
      let cluster=clusters.get(key)
      if (!cluster) clusters.set(key,cluster={shape,instances:[]})
      cluster.instances.push(...pose.matrix.elements,tints[seed%4]!)
      cost+=triangles
      return
    }
  }

  // Alternate skyline silhouettes with clear stretches of open countryside.
  const districts=Math.round(route.length/595)
  for (let i=0;i<districts;i++) {
    const start=Math.floor((i+.52)*route.count/districts)
    let apex=start
    for (let j=start-42;j<start+42;j++) {
      if (Math.abs(route.curvature(j))>Math.abs(route.curvature(apex))) apex=j
    }
    const sign=route.curvature(apex)>0 ? -1 : 1
    place(tripod,apex,sign,i)
    place(tripod,start-78,-sign,i+1)
    if (i%3!==1) place(tower,apex,sign,9*i+13)
    for (let j=0;j<5;j++) {
      const shape=(j+i)%3===0 ? lodge : annex
      place(shape,apex+(j-2)*6,sign,11*i+7*j+1)
    }
  }
  for (const {shape,instances} of clusters.values()) {
    const mesh=new InstancedMesh(shape,material,instances.length/17)
    mesh.name=shape.name
    for (let i=0;i<mesh.count;i++) {
      mesh.setMatrixAt(i,pose.matrix.fromArray(instances,17*i))
      mesh.setColorAt(i,color.setHex(instances[17*i+16]!))
    }
    mesh.castShadow=mesh.receiveShadow=true
    group.add(mesh)
  }
}
