import {
  Color, InstancedMesh, Matrix4, Object3D, type BufferGeometry, type Group, type Material,
} from 'three'
import { belt, crossHeight, roadEdge, Sample, type Route } from '../terrain/route'

export interface Anchor {
  row: number
  x: number
  y: number
  z: number
  yaw: number
}

export function triangles(geometry: BufferGeometry) {
  return (geometry.index ?? geometry.getAttribute('position')).count/3
}

interface Batch {
  name: string
  geometry: BufferGeometry
  material: Material
  casts: boolean
  data: number[]
}

interface Site { x: number; z: number; radius: number }

// This builder and its clearance grid live only during track construction.
export class Scenery {
  private readonly sites = new Map<number,Site[]>()
  private readonly sample = new Sample()
  private readonly batches: Batch[] = []
  private readonly pose = new Object3D()
  readonly limit: number
  total = 0

  constructor(readonly route: Route, readonly group: Group, readonly density: number) {
    this.limit = density<=.3 ? 95000 : density<=.63 ? 180000 : 350000
    // Read the actual Phase 6 footprints. The projecting cloth extends
    // 2.04 m beyond each pole. Reserve an additional margin for wind.
    const matrix = new Matrix4()
    for (const name of ['Flagpoles','Steel truss','Corner posts']) {
      const mesh = group.getObjectByName(name) as InstancedMesh | undefined
      if (!mesh) continue
      for (let i=0;i<mesh.count;i++) {
        mesh.getMatrixAt(i,matrix)
        const e=matrix.elements
        const r = name==='Flagpoles' ? 2.6 : name==='Corner posts' ? .22 : 1.5
        this.reserve(e[12]!,e[14]!,r)
      }
    }
    const start=route.rows[0]!
    this.reserve(start.x,start.z,12.3)
  }

  private reserve(x: number,z: number,radius: number) {
    const site={x,z,radius}
    for (let a=Math.floor((x-radius)/12);a<=Math.floor((x+radius)/12);a++)
      for (let b=Math.floor((z-radius)/12);b<=Math.floor((z+radius)/12);b++) {
        const key=a*65536+b
        let bucket=this.sites.get(key)
        if (!bucket) this.sites.set(key,bucket=[])
        bucket.push(site)
      }
  }

  clear(p: Anchor,radius: number,margin=6.5,claim=true) {
    this.route.sample(p.x,p.z,this.sample)
    if (Math.abs(this.sample.distance)<roadEdge+margin+radius) return false
    for (let a=Math.floor((p.x-radius)/12);a<=Math.floor((p.x+radius)/12);a++)
      for (let b=Math.floor((p.z-radius)/12);b<=Math.floor((p.z+radius)/12);b++) {
        const bucket=this.sites.get(a*65536+b)
        if (!bucket) continue
        for (const site of bucket) {
          if ((site.x-p.x)**2+(site.z-p.z)**2<(radius+site.radius)**2) return false
        }
      }
    if (claim) this.reserve(p.x,p.z,radius)
    return true
  }

  // Ground at the transverse edge of the rendered ribbon, including its
  // piecewise linear approximation of the steeper outer banks.
  anchor(row: number,d: number): Anchor {
    const n=this.route.count
    const i=(row%n+n)%n, r=this.route.rows[i]!, t=i/n
    let j=1
    while (belt[j]!<d) j++
    const a=belt[j-1]!, b=belt[j]!
    const y=r.y+this.route.relief(i,d)+(crossHeight(a,t)*(b-d)+crossHeight(b,t)*(d-a))/(b-a)
    return {row:i,x:r.x+r.tz*d,y,z:r.z-r.tx*d,yaw:Math.atan2(r.tx,r.tz)}
  }

  // One material and geometry per batch. Only long runs are split into
  // culling sectors. All placement and triangle accounting happen at load.
  shape(name: string,geometry: BufferGeometry,material: Material,casts=false,sectorRows=0) {
    const sectors = new Map<number,Batch>()
    const cost = triangles(geometry)
    return (p: Anchor,x: number,y: number,z: number,w: number,h: number,l: number,
      hex: number,yaw=0,roll=0,pitch=0) => {
      const key=sectorRows ? Math.floor(p.row/sectorRows) : 0
      let batch=sectors.get(key)
      if (!batch) {
        batch={name,geometry,material,casts,data:[]}
        sectors.set(key,batch)
        this.batches.push(batch)
      }
      const c=Math.cos(p.yaw), s=Math.sin(p.yaw)
      const pose=this.pose
      pose.position.set(p.x+c*x+s*z,p.y+y,p.z-s*x+c*z)
      pose.rotation.set(pitch,p.yaw+yaw,roll,'YXZ')
      pose.scale.set(w,h,l)
      pose.updateMatrix()
      batch.data.push(...pose.matrix.elements,hex)
      this.total+=cost
    }
  }

  build() {
    const color=new Color()
    let measured=0
    for (const {name,geometry,material,casts,data} of this.batches) {
      const mesh=new InstancedMesh(geometry,material,data.length/17)
      mesh.name=name
      for (let i=0;i<mesh.count;i++) {
        mesh.setMatrixAt(i,this.pose.matrix.fromArray(data,i*17))
        mesh.setColorAt(i,color.setHex(data[i*17+16]!))
      }
      mesh.castShadow=casts
      mesh.receiveShadow=true
      measured+=triangles(geometry)*mesh.count
      this.group.add(mesh)
    }
    if (measured!==this.total || measured>this.limit) throw new Error('Scenery triangle budget exceeded')
  }
}
