import { Ruts } from './ruts'
import { railHalfWidth, type BoundaryPoint } from '../physics/collision'
import { trackLandmarks } from '../graphics/trackLandmarks'
import { environmentProps } from '../graphics/environmentProps'
import {
  BoxGeometry, BufferGeometry, Color, Float32BufferAttribute, Group, InstancedMesh,
  DoubleSide, Mesh, MeshStandardMaterial, Object3D, Vector3,
} from 'three'
import type { TrackId } from '../config/modes'
import { barrierOffset, belt, crossHeight, Route, Sample } from './route'
import { terrainSurface, type TerrainMaps } from './terrainSurface'
import { Puddles } from './puddles'

// Average the duplicated rows across chunk boundaries and the lap seam.
// Otherwise a specular highlight can reveal where a culling chunk ends.
function joinNormals(previous: BufferGeometry, next: BufferGeometry) {
  const a = previous.getAttribute('normal'), b = next.getAttribute('normal')
  const n = new Vector3(), m = new Vector3()
  for (let j=0;j<belt.length;j++) {
    const i = a.count-belt.length+j
    n.fromBufferAttribute(a,i).add(m.fromBufferAttribute(b,j)).normalize()
    a.setXYZ(i,n.x,n.y,n.z)
    b.setXYZ(j,n.x,n.y,n.z)
  }
}

function buildRibbon(route: Route, maps: TerrainMaps, pools: Puddles, ruts:Ruts) {
  const group = new Group()
  const material = terrainSurface(route,maps,ruts)
  let first: BufferGeometry | undefined, previous: BufferGeometry | undefined
  // Shared rows across ~200 m chunks allow frustum culling without cracks.
  for (let start = 0; start < route.count; start += 64) {
    const end = Math.min(start+64,route.count)
    const positions: number[] = [], sector: number[] = [], indices: number[] = []
    const uv: number[] = [], bends: number[] = [], wet: number[] = []
    const stride = belt.length
    for (let i = start; i <= end; i++) {
      const r = route.rows[i]!, t = i / route.count
      const curvature = route.curvature(i)
      for (let j = 0; j < stride; j++) {
        const d = belt[j]!
        const x = r.x+r.tz*d, z = r.z-r.tx*d
        positions.push(x, r.y+crossHeight(d,t)+route.relief(i,d), z)
        uv.push(d,t*route.length)
        bends.push(curvature)
        wet.push(Math.abs(d) < 9 ? pools.wetness(x,z) : 0)
        sector.push(route.band(t), d)
        const a = (i-start)*stride+j, b = a+stride
        if (i < end && j+1 < stride) indices.push(a,b,a+1,a+1,b,b+1)
      }
    }
    const geometry = new BufferGeometry()
    geometry.setAttribute('position',new Float32BufferAttribute(positions,3))
    geometry.setAttribute('sector',new Float32BufferAttribute(sector,2))
    geometry.setAttribute('uv',new Float32BufferAttribute(uv,2))
    geometry.setAttribute('aCurvature',new Float32BufferAttribute(bends,1))
    geometry.setAttribute('aWetness',new Float32BufferAttribute(wet,1))
    geometry.setIndex(indices)
    geometry.computeVertexNormals()
    first ??= geometry
    if (previous) joinNormals(previous,geometry)
    if (end===route.count) joinNormals(geometry,first)
    previous = geometry
    const mesh = new Mesh(geometry,material)
    mesh.receiveShadow = true
    group.add(mesh)
  }
  return group
}

// Rolled W-beam with two folds and flanged lips. The outermost edge
// remains exactly on the signed collision envelope.
function guardrail() {
  const geometry=new BufferGeometry()
  const pos:number[]=[], uv:number[]=[], indices:number[]=[]
  const folds=[.05,-.48,-.48,.35,.35,-.48,-.48,.05]
  for(let j=0;j<folds.length;j++) {
    const x=folds[j]!, y=j/7-.5
    pos.push(x,y,-.5,x,y,.5)
    uv.push(0,y+.5,1,y+.5)
    const k=j*2
    if (j) indices.push(k-2,k-1,k,k,k-1,k+1)
  }
  geometry.setAttribute('position',new Float32BufferAttribute(pos,3))
  geometry.setAttribute('uv',new Float32BufferAttribute(uv,2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

function addFurniture(route: Route, group: Group) {
  const dummy = new Object3D(), color = new Color()
  const material = new MeshStandardMaterial({ roughness: .66 })
  const unit = new BoxGeometry()
  const steel=new MeshStandardMaterial({metalness:.54,roughness:.42,side:DoubleSide})
  const rails = new InstancedMesh(guardrail(),steel,route.count*2)
  const posts = new InstancedMesh(unit,material,route.count*2)
  rails.name = 'Rails'
  posts.name = 'Supports'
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
      place(rails,k,0x98a8b1)
    }
  }
  rails.castShadow=posts.castShadow=rails.receiveShadow=posts.receiveShadow=true
  group.add(rails,posts)
  const grid = new InstancedMesh(unit,material,64)
  const r = route.rows[0]!
  dummy.rotation.set(0,Math.atan2(r.tx,r.tz),0)
  dummy.scale.set(.35,.02,.35)
  for (let i = 0; i < 64; i++) {
    const d = (i%32 - 15.5)*.35, f = i < 32 ? -.175 : .175
    dummy.position.set(r.x+r.tz*d+r.tx*f,r.y+crossHeight(d,0)+.018,r.z-r.tx*d+r.tz*f)
    place(grid,i,(i%2 === 0) === (i<32) ? 0xffffff : 0x131518)
  }
  grid.name = 'Finish line'
  group.add(grid)
}

export class Track {
  private readonly boundary = new Sample()
  readonly ruts=new Ruts()
  readonly route: Route
  readonly puddles: Puddles
  readonly group: Group
  readonly landmarks: ReturnType<typeof trackLandmarks>
  constructor(id: TrackId, maps: TerrainMaps, density=1) {
    this.route = new Route(id)
    this.puddles = new Puddles(this.route)
    this.group = buildRibbon(this.route,maps,this.puddles,this.ruts)
    addFurniture(this.route,this.group)
    this.landmarks = trackLandmarks(this.route,this.group)
    environmentProps(this.route,this.group,density)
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
    else if (out.surface==='snow'||out.surface==='mud') out.packed=this.ruts.pressure(out.progress,out.distance)
  }
}
