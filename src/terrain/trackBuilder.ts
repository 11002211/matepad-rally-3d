import { railHalfWidth, type BoundaryPoint } from '../physics/collision'
import { environmentProps } from '../graphics/environmentProps'
import {
  BoxGeometry, BufferGeometry, Color, Float32BufferAttribute, Group, InstancedMesh,
  Mesh, MeshStandardMaterial, Object3D,
} from 'three'
import type { TrackId } from '../config/modes'
import { barrierOffset, belt, crossHeight, Route, Sample } from './route'
import { terrainSurface, type TerrainMaps } from './terrainSurface'
import { Puddles } from './puddles'

function buildRibbon(route: Route, maps: TerrainMaps) {
  const group = new Group()
  const material = terrainSurface(route,maps)
  // Shared rows across ~200 m chunks allow frustum culling without cracks.
  for (let start = 0; start < route.count; start += 64) {
    const end = Math.min(start+64,route.count)
    const positions: number[] = [], sector: number[] = [], indices: number[] = []
    const stride = belt.length
    for (let i = start; i <= end; i++) {
      const r = route.rows[i]!, t = i / route.count
      for (let j = 0; j < stride; j++) {
        const d = belt[j]!
        positions.push(r.x+r.tz*d, r.y+crossHeight(d,t), r.z-r.tx*d)
        sector.push(route.band(t), d)
        const a = (i-start)*stride+j, b = a+stride
        if (i < end && j+1 < stride) indices.push(a,b,a+1,a+1,b,b+1)
      }
    }
    const geometry = new BufferGeometry()
    geometry.setAttribute('position',new Float32BufferAttribute(positions,3))
    geometry.setAttribute('sector',new Float32BufferAttribute(sector,2))
    geometry.setIndex(indices)
    geometry.computeVertexNormals()
    const mesh = new Mesh(geometry,material)
    mesh.receiveShadow = true
    group.add(mesh)
  }
  return group
}

function addFurniture(route: Route, group: Group) {
  const dummy = new Object3D(), color = new Color()
  const material = new MeshStandardMaterial({ roughness: .66 })
  const unit = new BoxGeometry()
  const rails = new InstancedMesh(unit,material,route.count*2)
  const posts = new InstancedMesh(unit,material,route.count*2)
  const flags = new InstancedMesh(unit,material,route.count*2)
  let flag = 0
  function place(mesh: InstancedMesh, i: number, tint: number) {
    dummy.updateMatrix()
    mesh.setMatrixAt(i,dummy.matrix)
    mesh.setColorAt(i,color.setHex(tint))
  }
  for (let i = 0; i < route.count; i++) {
    const r = route.rows[i]!, next = route.rows[i+1]!
    for (const side of [-1,1]) {
      const k = i*2+(side+1)/2, d = side*barrierOffset
      const x = r.x+r.tz*d, z = r.z-r.tx*d, y = r.y+crossHeight(d,i/route.count)
      const dx = next.x+next.tz*d-x, dz = next.z-next.tx*d-z, dy = next.y-r.y
      dummy.position.set(x,y+.38,z)
      dummy.rotation.set(0,Math.atan2(dx,dz),0,'YXZ')
      dummy.scale.set(.16,.82,.15)
      place(posts,k,0x393e40)
      dummy.position.set(x+dx/2,y+.55+dy/2,z+dz/2)
      dummy.rotation.x = -Math.atan2(dy,Math.hypot(dx,dz))
      dummy.scale.set(railHalfWidth*2,.41,Math.hypot(dx,dy,dz)+.035)
      place(rails,k,0x929ca1)
      if (i%6 === 0) {
        dummy.position.set(r.x+r.tz*6.25*side,r.y+.39,r.z-r.tx*6.25*side)
        dummy.scale.set(.14,.86,.1)
        place(flags,flag++,0xfbf9e9)
        dummy.position.y += .29
        dummy.scale.y = .2
        place(flags,flag++,0x495662)
      }
    }
  }
  flags.count = flag
  group.add(rails,posts,flags)
  const grid = new InstancedMesh(unit,material,64)
  const r = route.rows[0]!
  dummy.rotation.set(0,Math.atan2(r.tx,r.tz),0)
  dummy.scale.set(.35,.02,.35)
  for (let i = 0; i < 64; i++) {
    const d = (i%32 - 15.5)*.35, f = i < 32 ? -.175 : .175
    dummy.position.set(r.x+r.tz*d+r.tx*f,r.y+crossHeight(d,0)+.018,r.z-r.tx*d+r.tz*f)
    place(grid,i,(i%2 === 0) === (i<32) ? 0xffffff : 0x131518)
  }
  group.add(grid)
}

export class Track {
  private readonly boundary = new Sample()
  readonly route: Route
  readonly puddles: Puddles
  readonly group: Group
  constructor(id: TrackId, maps: TerrainMaps, density=1) {
    this.route = new Route(id)
    this.group = buildRibbon(this.route,maps)
    addFurniture(this.route,this.group)
    environmentProps(this.route,this.group,density)
    this.puddles = new Puddles(this.route)
    if (this.puddles.pools.length) this.group.add(this.puddles.mesh)
  }

  sampleBarrier(x:number,z:number,out:BoundaryPoint) {
    this.route.sample(x,z,this.boundary)
    out.barrier=this.boundary.barrier
    out.bx=this.boundary.bx
    out.bz=this.boundary.bz
  }

  sample(x: number,z: number,out: Sample) {
    this.route.sample(x,z,out)
    out.water = this.puddles.samplePuddle(x,z)
    if (out.water > 0) out.surface = 'puddle'
  }
}
