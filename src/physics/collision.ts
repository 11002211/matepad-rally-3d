import { Sample } from '../terrain/route'
import type { Route } from '../terrain/route'

export interface Body {
  x: number; z: number; yaw: number
  vx: number; vz: number; spin: number
  mass: number; inertia: number
  radius: number; halfLength: number
}

// Shared manifold for a single pair. Normal points into A. Units: m, N·s, rad/s, J.
export class Impact {
  x = 0
  z = 0
  nx = 0
  nz = 0
  penetration = 0
  impulse = 0
  kickA = 0
  kickB = 0
  closing = 0
  energy = 0
  private readonly sample = new Sample()

  private solve(a: Body, b?: Body) {
    const ax = this.x-a.x, az = this.z-a.z
    const bx = b ? this.x-b.x : 0, bz = b ? this.z-b.z : 0
    const ra = az*this.nx-ax*this.nz
    const rb = bz*this.nx-bx*this.nz
    const ma = 1/a.mass, mb = b ? 1/b.mass : 0
    const inv = ma + mb + ra*ra/a.inertia + (b ? rb*rb/b.inertia : 0)
    const dx = a.vx + a.spin*az - (b ? b.vx + b.spin*bz : 0)
    const dz = a.vz - a.spin*ax - (b ? b.vz - b.spin*bx : 0)
    const closing = Math.max(0,-dx*this.nx-dz*this.nz)
    this.closing = closing
    const e = closing > 1.5 ? .19 : 0
    this.impulse = (1+e)*closing/inv
    this.energy = .5*closing*closing*(1-e*e)/inv
    const friction = (b ? .34 : .035)*this.impulse
    const ta = az*this.nz+ax*this.nx, tb = bz*this.nz+bx*this.nx
    const tangent = (dz*this.nx-dx*this.nz)/(ma+mb+ta*ta/a.inertia+(b ? tb*tb/b.inertia : 0))
    const jt = Math.max(-friction,Math.min(friction,tangent))
    const jx = this.nx*this.impulse+this.nz*jt
    const jz = this.nz*this.impulse-this.nx*jt
    this.kickA = (az*jx-ax*jz)/a.inertia
    this.kickB = b ? (bx*jz-bz*jx)/b.inertia : 0
    const push = (this.penetration+(b ? .001 : .06))/(ma+mb)
    a.x += this.nx*push*ma
    a.z += this.nz*push*ma
    a.vx += jx*ma
    a.vz += jz*ma
    if (!b) {
      // Keep the tangent velocity and resolve residual inward motion at the CG.
      const outward = Math.max(0,Math.min(1.4,closing*.12)-a.vx*this.nx-a.vz*this.nz)
      a.vx += outward*this.nx
      a.vz += outward*this.nz
      this.kickA = Math.max(-.48,Math.min(.48,this.kickA*.24))
    }
    a.spin += this.kickA
    if (b) {
      b.x -= this.nx*push*mb
      b.z -= this.nz*push*mb
      b.vx -= jx*mb
      b.vz -= jz*mb
      b.spin += this.kickB
    }
    return true
  }

  barrier(a: Body, route: Route) {
    this.penetration = 0
    const sx = Math.sin(a.yaw)*(a.halfLength-a.radius)
    const sz = Math.cos(a.yaw)*(a.halfLength-a.radius)
    for (let i = -1; i <= 1; i++) {
      const x = a.x+i*sx, z = a.z+i*sz
      const q = this.sample
      route.sample(x,z,q)
      const depth = a.radius+.065-q.barrier
      if (depth <= this.penetration) continue
      this.penetration = depth
      this.nx = q.bx
      this.nz = q.bz
      this.x = x-q.bx*a.radius
      this.z = z-q.bz*a.radius
    }
    return this.penetration > 0 && this.solve(a)
  }

  pair(a: Body, b: Body) {
    this.penetration = 0
    const ax = Math.sin(a.yaw)*(a.halfLength-a.radius)
    const az = Math.cos(a.yaw)*(a.halfLength-a.radius)
    const bx = Math.sin(b.yaw)*(b.halfLength-b.radius)
    const bz = Math.cos(b.yaw)*(b.halfLength-b.radius)
    for (let i = -1; i <= 1; i++) for (let k = -1; k <= 1; k++) {
      const x = a.x+i*ax, z = a.z+i*az
      const dx = x-b.x-k*bx, dz = z-b.z-k*bz
      const length = Math.sqrt(dx*dx+dz*dz)
      const depth = a.radius+b.radius-length
      if (depth <= this.penetration) continue
      this.penetration = depth
      this.nx = length ? dx/length : 1
      this.nz = length ? dz/length : 0
      this.x = x-this.nx*(a.radius-depth*.5)
      this.z = z-this.nz*(a.radius-depth*.5)
    }
    return this.penetration > 0 && this.solve(a,b)
  }
}
