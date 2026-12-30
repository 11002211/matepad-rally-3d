import { DynamicDrawUsage, Mesh, type Group, type BufferGeometry } from 'three'
import type { Settings } from '../config/settings'
import type { Body, Impact } from './collision'

// Indexed area-weighted normals, using the existing buffers even for repeated hits.
function rebuild(g: BufferGeometry) {
  const p = g.attributes.position!, n = g.attributes.normal!, index = g.index
  for (let i = 0; i < p.count; i++) n.setXYZ(i,0,0,0)
  const length = index ? index.count : p.count
  for (let i = 0; i < length; i += 3) {
    const a = index ? index.getX(i) : i
    const b = index ? index.getX(i+1) : i+1
    const c = index ? index.getX(i+2) : i+2
    const ux = p.getX(b)-p.getX(a), uy = p.getY(b)-p.getY(a), uz = p.getZ(b)-p.getZ(a)
    const vx = p.getX(c)-p.getX(a), vy = p.getY(c)-p.getY(a), vz = p.getZ(c)-p.getZ(a)
    const x = uy*vz-uz*vy, y = uz*vx-ux*vz, z = ux*vy-uy*vx
    n.setXYZ(a,n.getX(a)+x,n.getY(a)+y,n.getZ(a)+z)
    n.setXYZ(b,n.getX(b)+x,n.getY(b)+y,n.getZ(b)+z)
    n.setXYZ(c,n.getX(c)+x,n.getY(c)+y,n.getZ(c)+z)
  }
  for (let i = 0; i < n.count; i++) {
    const x = n.getX(i), y = n.getY(i), z = n.getZ(i)
    const m = 1/Math.sqrt(x*x+y*y+z*z+1e-20)
    n.setXYZ(i,x*m,y*m,z*m)
  }
  p.needsUpdate = n.needsUpdate = true
}

// Compare signed projected areas against rest faces. Testing relative area
// avoids a world-unit threshold that would miss thin edges and trim.
function flipped(g: BufferGeometry, rest: Float32Array) {
  const p = g.attributes.position!, index = g.index
  const count = index ? index.count : p.count
  for (let i = 0; i < count; i += 3) {
    const a = index ? index.getX(i) : i
    const b = index ? index.getX(i+1) : i+1
    const c = index ? index.getX(i+2) : i+2
    const u = a*3, v = b*3, w = c*3
    const x = rest[v]!-rest[u]!, y = rest[v+1]!-rest[u+1]!, z = rest[v+2]!-rest[u+2]!
    const l = rest[w]!-rest[u]!, m = rest[w+1]!-rest[u+1]!, n = rest[w+2]!-rest[u+2]!
    const nx = y*n-z*m, ny = z*l-x*n, nz = x*m-y*l
    const area2 = nx*nx+ny*ny+nz*nz
    if (area2 < 1e-15) continue
    const ax = p.getX(b)-p.getX(a), ay = p.getY(b)-p.getY(a), az = p.getZ(b)-p.getZ(a)
    const bx = p.getX(c)-p.getX(a), by = p.getY(c)-p.getY(a), bz = p.getZ(c)-p.getZ(a)
    const projection = nx*(ay*bz-az*by)+ny*(az*bx-ax*bz)+nz*(ax*by-ay*bx)
    if (projection < area2*.02) return true
  }
  return false
}

class Panel {
  readonly before: Float32Array
  readonly rest: Float32Array
  readonly normals: Float32Array
  constructor(readonly geometry: BufferGeometry) {
    const p = geometry.attributes.position!
    if (!geometry.attributes.normal) geometry.computeVertexNormals()
    const n = geometry.attributes.normal!
    this.rest = new Float32Array(p.count*3)
    this.before = new Float32Array(p.count*3)
    this.normals = new Float32Array(p.count*3)
    if ('setUsage' in p) p.setUsage(DynamicDrawUsage)
    for (let i = 0; i < p.count; i++) {
      const j = i*3
      this.rest[j] = p.getX(i)
      this.rest[j+1] = p.getY(i)
      this.rest[j+2] = p.getZ(i)
      this.normals[j] = n.getX(i)
      this.normals[j+1] = n.getY(i)
      this.normals[j+2] = n.getZ(i)
    }
    geometry.computeBoundingSphere()
    geometry.boundingSphere!.radius += .45
  }

  reset() {
    const p = this.geometry.attributes.position!, n = this.geometry.attributes.normal!
    for (let i = 0; i < p.count; i++) {
      const k = 3*i
      p.setXYZ(i,this.rest[k]!,this.rest[k+1]!,this.rest[k+2]!)
      n.setXYZ(i,this.normals[k]!,this.normals[k+1]!,this.normals[k+2]!)
    }
    p.needsUpdate = n.needsUpdate = true
  }

  dent(cx: number, cz: number, nx: number, nz: number, depth: number, maxDent: number) {
    const p = this.geometry.attributes.position!
    const radius = .75 + .67*depth/maxDent
    let dirty = false
    for (let i = 0; i < p.count; i++) {
      const k = 3*i
      const x = this.rest[k]!, y = this.rest[k+1]!, z = this.rest[k+2]!
      this.before[k] = p.getX(i)
      this.before[k+1] = p.getY(i)
      this.before[k+2] = p.getZ(i)
      const dx = x-cx, dy = (y-.59)*1.28, dz = z-cz
      const r = Math.sqrt(dx*dx+dy*dy+dz*dz)/radius
      if (r >= 1) continue
      const weight = (1-r)*(1-r)*(1+2*r)
      const crush = depth*weight
      const fold = Math.sin(12*(dx*nz-dz*nx)+dy*6)
      const u = p.getX(i)-x+nx*crush
      const v = p.getY(i)-y+crush*(.16*fold+.21*dy)
      const w = p.getZ(i)-z+nz*crush
      // Bound accumulated crush against the original panel, including repeat contacts.
      const cap = Math.min(1,maxDent/Math.sqrt(u*u+v*v+w*w+1e-12))
      p.setXYZ(i,x+u*cap,y+v*cap,z+w*cap)
      dirty = true
    }
    if (!dirty) return
    // Back off the entire increment together, retaining existing damage and
    // continuity across UV splits. The final fallback restores the last safe pose.
    for (let k = 0; k < 6 && flipped(this.geometry,this.rest); k++) {
      const keep = k < 5 ? .5 : 0
      for (let i = 0; i < p.count; i++) {
        const j = 3*i
        p.setXYZ(i,
          p.getX(i)*keep+this.before[j]!*(1-keep),
          p.getY(i)*keep+this.before[j+1]!*(1-keep),
          p.getZ(i)*keep+this.before[j+2]!*(1-keep))
      }
    }
    rebuild(this.geometry)
  }
}

// Effective crush stiffness in N/m and maximum permanent displacement in m.
// E = k*x²/2. Only the irreversible normal component is available for crush.
const zones = {
  front: { stiffness:4.1e6, maxDent:.40 },
  rear:  { stiffness:4.8e6, maxDent:.36 },
  left:  { stiffness:7.2e6, maxDent:.28 },
  right: { stiffness:7.2e6, maxDent:.28 },
}
function crush(energy:number, stiffness:number, maxDent:number) {
  return Math.min(maxDent,Math.sqrt(2*Math.max(0,energy)/stiffness))
}

export class Damage {
  front = 0
  rear = 0
  left = 0
  right = 0
  pull = 0
  power = 1
  private readonly panels: Panel[] = []

  constructor(chassis: Group, readonly mode: Settings['physics']['damage']) {
    if (mode !== 'off') chassis.traverse(node => {
      if (node instanceof Mesh && !/interior|steering|suspension/i.test(node.name)) {
        this.panels.push(new Panel(node.geometry))
      }
    })
  }

  hit(car: Body, hit: Impact, sign=1, share=1, previousEnergy=0) {
    if (this.mode==='off' || hit.closing<.7) return
    const c = Math.cos(car.yaw), s = Math.sin(car.yaw)
    const x = (hit.x-car.x)*c-(hit.z-car.z)*s
    const z = (hit.x-car.x)*s+(hit.z-car.z)*c
    const nx = sign*(hit.nx*c-hit.nz*s), nz = sign*(hit.nx*s+hit.nz*c)
    const zone = Math.abs(nz) > Math.abs(nx) ? (z > 0 ? 'front' : 'rear') : (x > 0 ? 'left' : 'right')
    const {stiffness,maxDent}=zones[zone]
    // Continuous scrapes contribute only growth beyond the peak of this contact.
    const depth=crush(hit.energy*share,stiffness,maxDent)-crush(previousEnergy*share,stiffness,maxDent)
    if (depth<=0) return
    const severity=.45*depth/maxDent
    this[zone] = Math.min(1,this[zone]+severity)
    for (let i = 0; i < this.panels.length; i++) this.panels[i]!.dent(x,z,nx,nz,depth,maxDent)
    if (this.mode === 'realistic') {
      const eccentricity=Math.max(-1,Math.min(1,x/car.radius))
      const axle=zone==='front' ? 1 : zone==='rear' ? .2 : .7
      this.pull= Math.max(-.045,Math.min(.045,this.pull+eccentricity*axle*severity*.047))
      this.power= Math.max(.46,1-.53*Math.max(0,this.front-.12)-.09*this.rear)
    }
  }

  reset() {
    this.front = this.rear = this.left = this.right = this.pull = 0
    this.power = 1
    for (let i = 0; i < this.panels.length; i++) this.panels[i]!.reset()
  }
}
