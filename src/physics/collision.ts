export interface BoundaryPoint { barrier:number; bx:number; bz:number }
export interface Boundary {
  sampleBarrier(x:number,z:number,out:BoundaryPoint):void
}

const iterations = 3
const slop = .01, beta = .2, maxDepenetration = .25
const wallFriction = .095
export const railHalfWidth = .065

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
  private readonly sample:BoundaryPoint = {barrier:0,bx:0,bz:0}

  private solve(a:Body, b?:Body) {
    const ax=this.x-a.x, az=this.z-a.z
    const bx=b ? this.x-b.x : 0, bz=b ? this.z-b.z : 0
    const ma=1/a.mass, mb=b ? 1/b.mass : 0
    const ia=1/a.inertia, ib=b ? 1/b.inertia : 0
    const nx=this.nx, nz=this.nz
    // Angular Jacobians for n=(nx,nz) and t=(nz,-nx).
    const ra=az*nx-ax*nz, rb=bz*nx-bx*nz
    const ta=az*nz+ax*nx, tb=bz*nz+bx*nx
    const kn=ma+mb+ra*ra*ia+rb*rb*ib
    const kt=ma+mb+ta*ta*ia+tb*tb*ib
    const cross=ra*ta*ia+rb*tb*ib
    const dx=a.vx+a.spin*az-(b ? b.vx+b.spin*bz : 0)
    const dz=a.vz-a.spin*ax-(b ? b.vz-b.spin*bx : 0)
    const vn=dx*nx+dz*nz, vt=dx*nz-dz*nx
    this.closing=Math.max(0,-vn)
    const e=this.closing<1.5 ? 0 : Math.min(.22,.06+.006*(this.closing-1.5))
    const target=e*this.closing, mu=b ? .34 : wallFriction
    // Projected Gauss-Seidel in contact space. Each row sees all previous
    // impulse increments through K = J M^-1 J^T, including yaw coupling.
    let jn=0, jt=0
    for (let i=0;i<iterations;i++) {
      jn=Math.max(0,jn+(target-vn-kn*jn-cross*jt)/kn)
      const cap=mu*jn
      jt=Math.max(-cap,Math.min(cap,jt-(vt+cross*jn+kt*jt)/kt))
    }
    // Bound positive work even for an incompletely converged grazing contact.
    const work=vn*jn+vt*jt
    const quadratic=jn*(kn*jn+cross*jt)+jt*(cross*jn+kt*jt)
    if (work+.5*quadratic>0 && quadratic>0) {
      const scale=Math.max(0,-2*work/quadratic)*(1-1e-12)
      jn*=scale
      jt*=scale
    }
    this.impulse=jn
    this.energy=.5*this.closing*this.closing*(1-e*e)/kn
    const jx=jn*nx+jt*nz, jz=jn*nz-jt*nx
    this.kickA=(az*jx-ax*jz)*ia
    this.kickB=(bx*jz-bz*jx)*ib
    // Split positional correction: no artificial kinetic energy from overlap.
    const correction=Math.min(maxDepenetration,beta*Math.max(0,this.penetration-slop))
    const push=correction/(ma+mb)
    a.x+=nx*push*ma
    a.z+=nz*push*ma
    a.vx+=jx*ma
    a.vz+=jz*ma
    a.spin+=this.kickA
    if (b) {
      b.x-=nx*push*mb
      b.z-=nz*push*mb
      b.vx-=jx*mb
      b.vz-=jz*mb
      b.spin+=this.kickB
    }
    return true
  }

  barrier(a:Body, track:Boundary, oldX=a.x, oldZ=a.z, oldYaw=a.yaw) {
    this.penetration=0
    const arm=a.halfLength-a.radius
    const sx=Math.sin(a.yaw)*arm, sz=Math.cos(a.yaw)*arm
    let index=0
    for (let i=-1;i<=1;i++) {
      const x=a.x+i*sx, z=a.z+i*sz
      const q=this.sample
      track.sampleBarrier(x,z,q)
      const depth=a.radius+railHalfWidth-q.barrier
      if (depth<=this.penetration) continue
      const norm=1/Math.sqrt(q.bx*q.bx+q.bz*q.bz)
      this.penetration=depth
      this.nx=q.bx*norm
      this.nz=q.bz*norm
      index=i
    }
    if (!this.penetration) return false
    // Clip only the incoming normal part of this tick's swept capsule motion.
    // The signed field stays negative beyond the rail, even after a >40 cm step.
    const dx=a.x-oldX+index*(sx-Math.sin(oldYaw)*arm)
    const dz=a.z-oldZ+index*(sz-Math.cos(oldYaw)*arm)
    const swept=Math.max(0,-dx*this.nx-dz*this.nz)
    const clip=Math.min(this.penetration,swept)
    a.x+=this.nx*clip
    a.z+=this.nz*clip
    this.penetration-=clip
    this.x=a.x+index*sx-this.nx*a.radius
    this.z=a.z+index*sz-this.nz*a.radius
    return this.solve(a)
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
