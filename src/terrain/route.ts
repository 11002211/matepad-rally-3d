import { CatmullRomCurve3, Vector3 } from 'three'
import { tracks, type TrackId } from '../config/modes'
import type { SurfaceId } from '../physics/surfaces'

type Band = [number, Exclude<SurfaceId, 'puddle'>]
interface Layout {
  plan: number[][]
  elevation: number
  bands: Band[]
  verge: Band[1]
  outer: Band[1]
}

// Fractional sector starts. The last sector blends back into the grid.
const layouts: Record<TrackId, Layout> = {
  mixedRally: {
    plan: [[0,0],[0,3],[2,5],[5,5],[7,7],[10,8],[12,6],[11,3],[8,3],[6,1],[5,-2],[2,-3],[0,-2]],
    elevation: 28, verge: 'grass', outer: 'sand',
    bands: [[0,'asphalt'],[.12,'gravel'],[.26,'grass'],[.32,'mud'],[.42,'gravel'],
      [.56,'snow'],[.68,'asphalt'],[.78,'gravel'],[.94,'concrete']],
  },
  sunsetAsphaltMeadow: {
    plan: [[0,0],[0,4],[2,6],[6,7],[8,9],[11,8],[12,5],[9,1],[6,2],[4,-1],[1,-3],[0,-2]],
    elevation: 16, verge: 'grass', outer: 'grass',
    bands: [[0,'asphalt'],[.55,'gravel'],[.65,'asphalt']],
  },
  rainyMudForest: {
    plan: [[0,0],[0,3],[-2,5],[0,7],[3,6],[4,3],[6,4],[6,7],[9,6],[10,2],[7,0],[6,-3],[4,-3],[3,-1],[1,-2],[0,-1]],
    elevation: 42, verge: 'mud', outer: 'grass',
    bands: [[0,'gravel'],[.16,'mud'],[.46,'gravel'],[.7,'mud']],
  },
  snowyMountain: {
    plan: [[0,0],[0,3],[2,6],[5,8],[7,7],[5,5],[2,4],[3,2],[8,4],[11,3],[10,0],[7,-3],[4,-2],[2,-4],[0,-2]],
    elevation: 76, verge: 'snow', outer: 'rock',
    bands: [[0,'snow'],[.35,'ice'],[.53,'snow'],[.76,'ice'],[.88,'snow']],
  },
}

export const barrierOffset = 10.5
export const roadEdge = 5.6
export const belt = [-110,-60,-34,-20,-13,-10.5,-9,-8,-7,-6.5,-6,-5.6,-5.2,-4,-3,-2,-1,0,1,2,3,4,5.2,5.6,6,6.5,7,8,9,10.5,13,20,34,60,110]

export function crossHeight(d: number, t: number) {
  const edge = Math.max(0, Math.abs(d) - roadEdge)
  const hill = Math.max(0, edge - 6)
  return -0.0015 * Math.min(d * d, 42) + edge * 0.025 +
    hill * (0.27 + 0.14 * Math.sin(t * 44 * Math.PI + d * 0.05) + 0.09 * Math.cos(t * 100 * Math.PI))
}

export class Sample {
  y = 0
  nx = 0
  ny = 1
  nz = 0
  distance = 0
  progress = 0
  barrier = 0
  bx = 0
  bz = 0
  surface: SurfaceId = 'asphalt'
  water = 0
  packed = 0
}

const cell = 32
const hash = (x: number, z: number) => x * 65536 + z

export class Route {
  readonly layout: Layout
  readonly rows: { x: number; y: number; z: number; tx: number; tz: number }[] = []
  readonly grid = new Map<number, number[]>()
  readonly count: number
  readonly length: number
  private readonly rough: Float32Array
  private readonly camber: Float32Array
  constructor(readonly id: TrackId) {
    this.layout = layouts[id]
    const curve = new CatmullRomCurve3(this.layout.plan.map(([x,z]) => new Vector3(x,0,z)), true)
    curve.arcLengthDivisions = 2048
    const scale = tracks[id].lengthKm * 1000 / curve.getLength()
    curve.points.forEach(point => point.multiplyScalar(scale))
    curve.updateArcLengths()
    this.length = curve.getLength()
    this.count = Math.ceil(this.length / 3)
    this.rough=new Float32Array(this.count+1)
    this.camber=new Float32Array(this.count+1)
    for (let i = 0; i < this.count; i++) {
      const t = i / this.count
      const { x, z } = curve.getPointAt(t)
      const tangent = curve.getTangentAt(t)
      const a = t * Math.PI * 2
      const y = this.layout.elevation * (0.68 * Math.sin(2*a) + 0.25 * Math.sin(5*a) - 0.07 * Math.cos(9*a))
      // Deterministic heaves, washboard and wheel-line potholes. The
      // grid and timing line are kept level across the lap seam.
      const s=t*this.length
      const fade=Math.max(0,Math.min(1,(Math.min(s,this.length-s)-24)/14))
      const surface=this.layout.bands[Math.floor(this.band(t))]![1]
      const dirt=surface==='mud'||surface==='gravel'||surface==='sand'
      const scale=fade*(dirt ? 1 : surface==='asphalt' ? .42 : .72)
      const pit=(s+Math.sin(s*.023)*15)%117-41
      this.rough[i]=scale*(.105*Math.sin(s*.205)+.045*Math.sin(s*.455)+
        .023*Math.cos(s*.78)-.138*Math.exp(-pit*pit/13))
      this.camber[i]=scale*(.032*Math.sin(s*.52)+.049*Math.cos(s*.267))
      this.rows.push({ x, y, z, tx: tangent.x, tz: tangent.z })
      // Index a 3x3 neighborhood once, including both sides of the seam.
      for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) {
        const key = hash(Math.floor(x / cell) + u, Math.floor(z / cell) + v)
        if (!this.grid.has(key)) this.grid.set(key, [])
        this.grid.get(key)!.push(i)
      }
    }
    this.rows.push(this.rows[0]!)
  }

  relief(i:number,d:number) {
    const a=Math.abs(d)
    if (a>9) return 0
    const weight=Math.min(1,Math.max(0,(7-a)*.65))
    let h=(this.rough[i]!+this.camber[i]!*Math.min(1,Math.max(-1,d*.69)))*weight
    if (this.id==='snowyMountain' && a>4.3) {
      const crest=Math.max(0,1-Math.abs(a-6.5)/2.2)
      const phase=2*Math.PI*i/this.count
      const powder=.23+.078*Math.sin(phase*89+d)+.054*Math.sin(phase*173+d)
      h+=crest*crest*(3-2*crest)*powder
    }
    return h
  }

  // Signed inverse radius over a 12 m chord. Positive bends toward +d.
  curvature(i: number) {
    const a = this.rows[(i+this.count-2)%this.count]!
    const b = this.rows[(i+2)%this.count]!
    return (a.tz*b.tx-a.tx*b.tz)*this.count/(4*this.length)
  }

  band(t: number) {
    const bands = this.layout.bands
    for (let i = 1; i <= bands.length; i++) {
      const end = bands[i]?.[0] ?? 1
      if (t <= end) return i - 1 + Math.max(0, 1 - (end - t) * this.length / 18)
    }
    return 0
  }

  sample(x: number, z: number, out: Sample) {
    const list = this.grid.get(hash(Math.floor(x / cell), Math.floor(z / cell)))
    let best = Infinity, index = 0, u = 0
    const n = list ? list.length : this.count
    for (let j = 0; j < n; j++) {
      const i = list ? list[j]! : j
      const a = this.rows[i]!, b = this.rows[i+1]!
      const dx = b.x - a.x, dz = b.z - a.z
      const px = x - a.x, pz = z - a.z
      const k = Math.max(0, Math.min(1, (px*dx + pz*dz) / (dx*dx + dz*dz)))
      const ax = px - k*dx, az = pz - k*dz
      const r = ax*ax + az*az
      if (r < best) { best = r; index = i; u = k }
    }
    const a = this.rows[index]!, b = this.rows[index+1]!
    const tx = a.tx + (b.tx - a.tx)*u, tz = a.tz + (b.tz - a.tz)*u
    const d = (x - a.x - u*(b.x-a.x))*tz - (z - a.z - u*(b.z-a.z))*tx
    const t = (index + u) / this.count
    const h0=this.relief(index,d), h1=this.relief(index+1,d)
    const slope = (b.y-a.y+h1-h0) * this.count / this.length
    const crown = (crossHeight(d+.05,t)-crossHeight(d-.05,t)
      +(1-u)*(this.relief(index,d+.05)-this.relief(index,d-.05))
      +u*(this.relief(index+1,d+.05)-this.relief(index+1,d-.05)))*10
    out.ny = 1 / Math.sqrt(1 + slope*slope + crown*crown)
    out.nx = -(slope*tx + crown*tz) * out.ny
    out.nz = -(slope*tz - crown*tx) * out.ny
    out.y = a.y + u*(b.y-a.y) + crossHeight(d,t)+h0+(h1-h0)*u
    out.distance = d
    out.progress = t
    out.barrier = barrierOffset - Math.abs(d)
    out.bx = d > 0 ? -tz : tz
    out.bz = d > 0 ? tx : -tx
    const l = this.layout
    out.surface = Math.abs(d) < roadEdge ? l.bands[Math.round(this.band(t)) % l.bands.length]![1]
      : Math.abs(d) < 7.8 ? l.verge : Math.abs(d) < 9.6 ? l.outer : 'rock'
    out.water = 0
    out.packed = 0
  }
}
