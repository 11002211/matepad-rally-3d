import { Mesh, PerspectiveCamera, Vector3 } from 'three'
import type { CarPhysics } from '../physics/carPhysics'
import { Sample } from '../terrain/route'

export class CameraRig {
  readonly camera: PerspectiveCamera
  private readonly target = new Vector3()
  private readonly velocity = new Vector3()
  private readonly offset = new Vector3()
  private readonly ground = new Sample()
  private hoodHeight = 1.08
  hood = false

  constructor(private readonly car: CarPhysics, fov: number) {
    this.camera = new PerspectiveCamera(fov,1,.07,540)
    // Clear the windshield and bonnet even on the taller vans and pickups.
    car.model.getObjectByName('chassis')!.traverse(node => {
      if (!(node instanceof Mesh)) return
      const p = node.geometry.attributes.position!
      for (let i = 0; i < p.count; i++) {
        if (p.getZ(i) > .94) this.hoodHeight = Math.max(this.hoodHeight,p.getY(i)+.21)
      }
    })
    this.update(0)
  }

  toggle() {
    this.hood = !this.hood
    this.update(0)
  }

  update(dt: number) {
    const { car, camera, offset, velocity, target } = this
    const s = Math.sin(car.yaw), c = Math.cos(car.yaw)
    const lead = 6+car.speed*.12
    if (this.hood) {
      const y = car.y+this.hoodHeight+car.pitch
      camera.position.set(car.x+s*1.05,y,car.z+c*1.05)
      target.set(car.x+s*15,y+car.pitch*14-.76,car.z+c*15)
    } else {
      const distance = 6.65+Math.min(1.4,car.speed*.033)
      offset.set(car.x-s*distance,car.y+2.98-car.pitch*distance*.66,car.z-c*distance)
      if (!dt) {
        velocity.setScalar(0)
        camera.position.copy(offset)
      } else {
        // Critically damped spring on a moving target with velocity feed-forward.
        offset.sub(camera.position)
        velocity.addScaledVector(offset,225*dt).addScaledVector(velocity,-30*dt)
        camera.position.addScaledVector(velocity,dt)
        camera.position.x += car.vx*dt
        camera.position.z += car.vz*dt
      }
      car.track.route.sample(camera.position.x,camera.position.z,this.ground)
      camera.position.y = Math.max(camera.position.y,this.ground.y+1.1)
      target.set(car.x+s*lead,car.y+.65+car.pitch*lead*.68,car.z+c*lead)
    }
    camera.lookAt(target)
  }
}
