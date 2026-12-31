import {
  BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, Group, Mesh, MeshBasicMaterial,
} from 'three'
import type { CarPhysics } from '../physics/carPhysics'
import { surfaces } from '../physics/surfaces'

const capacity = 256
const chunks = 32

class Batch {
  readonly geometry = new BufferGeometry()
  readonly position = new BufferAttribute(new Float32Array(capacity*12),3).setUsage(DynamicDrawUsage)
  readonly color = new BufferAttribute(new Float32Array(capacity*12),3).setUsage(DynamicDrawUsage)
  constructor(group: Group, material: MeshBasicMaterial) {
    const indices: number[] = []
    for (let i = 0; i < capacity*4; i+=4) indices.push(i,i+1,i+2,i+1,i+3,i+2)
    this.geometry.setIndex(indices)
    this.geometry.setAttribute('position',this.position)
    this.geometry.setAttribute('color',this.color)
    this.geometry.setDrawRange(0,0)
    const mesh = new Mesh(this.geometry,material)
    mesh.frustumCulled = false
    group.add(mesh)
  }
}

// The ring wraps in place. Only the block currently receiving marks is uploaded.
export class TireTracks {
  readonly group = new Group()
  private readonly batches: Batch[] = []
  private readonly ring: {cursor:number}
  private readonly last = Array.from({length:4}, () => ({
    x:0, y:0, z:0, u:0, v:0, active:false,
  }))
  // Each driver has separate wheel history. Rivals share the same draw buffers.
  constructor(shared?:TireTracks) {
    if (shared) {
      this.ring=shared.ring
      this.batches=shared.batches
      return
    }
    this.ring={cursor:0}
    const material = new MeshBasicMaterial({
      transparent:true, vertexColors:true, opacity:.52, depthWrite:false, side: DoubleSide,
      polygonOffset:true, polygonOffsetFactor:-2, polygonOffsetUnits:-2,
    })
    material.forceSinglePass = true
    for (let i = 0; i < chunks; i++) this.batches.push(new Batch(this.group,material))
  }

  interrupt() {
    for (let i = 0; i < 4; i++) this.last[i]!.active = false
  }

  update(car: CarPhysics) {
    for (let i = 0; i < 4; i++) {
      const w = car.wheels[i]!, p = this.last[i]!
      const id = w.q.surface
      if (car.speed>.7) car.track.ruts.stamp(w)
      const slip = Math.max(Math.abs(w.tire.slipRatio),Math.abs(w.tire.slipAngle))
      const loose = id === 'snow' || id === 'sand' || id === 'mud' || id === 'gravel'
      if (!w.load || (!loose && (id !== 'asphalt' || slip < surfaces[id].slipThreshold))) {
        p.active = false
        continue
      }
      const dx = w.x-p.x, dz = w.z-p.z, d = dx*dx+dz*dz
      if (p.active && d < .065) continue
      const y = w.q.y+.021, u = Math.cos(car.yaw+w.steer)*.112, v = -Math.sin(car.yaw+w.steer)*.112
      if (p.active && d < 2.25) {
        const block = this.batches[Math.floor(this.ring.cursor/capacity)]!
        const n = (this.ring.cursor%capacity)*4
        block.position.setXYZ(n,p.x-p.u,p.y,p.z-p.v)
        block.position.setXYZ(n+1,p.x+p.u,p.y,p.z+p.v)
        block.position.setXYZ(n+2,w.x-u,y,w.z-v)
        block.position.setXYZ(n+3,w.x+u,y,w.z+v)
        const tone = id === 'snow' ? .14 : id === 'sand' ? .098 : id === 'gravel' ? .048 : .009
        for (let j = n; j < n+4; j++) {
          block.color.setXYZ(j,tone,tone*(id === 'sand' ? .65 : 1),tone*(id === 'snow' ? 1.6 : .52))
        }
        block.position.needsUpdate = block.color.needsUpdate = true
        const range = block.geometry.drawRange
        range.count = Math.max(range.count,(n+4)*1.5)
        this.ring.cursor = (this.ring.cursor+1)%(capacity*chunks)
      }
      p.x = w.x; p.z = w.z; p.y = y; p.u = u; p.v = v; p.active = true
    }
  }
}
