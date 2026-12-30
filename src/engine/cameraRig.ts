import { BoxGeometry, Group, Mesh, MeshBasicMaterial, PerspectiveCamera,
  TorusGeometry, Vector3 } from 'three'
import type { CarPhysics } from '../physics/carPhysics'
import { Sample } from '../terrain/route'

const views = ['chase','hood','bumper','cockpit'] as const

function dashboard(camera: PerspectiveCamera) {
  const dash = new Group(), wheel = new Group()
  const rubber = new MeshBasicMaterial({color:0x151921})
  const trim = new MeshBasicMaterial({color:0x454e5b})
  const stripe = new MeshBasicMaterial({color:0xff5626})
  const bar = new Mesh(new BoxGeometry(3,.32,.22),rubber)
  bar.position.set(0,-.51,-.79)
  dash.add(bar,wheel)
  const rim = new Mesh(new TorusGeometry(.152,.015,6,40),rubber)
  const spoke = new Mesh(new BoxGeometry(.3,.032,.025),trim)
  const hub = new Mesh(new BoxGeometry(.092,.075,.04),rubber)
  const mark = new Mesh(new BoxGeometry(.017,.033,.034),stripe)
  mark.position.y = .152
  wheel.add(rim,spoke,hub,mark)
  wheel.position.set(-.08,-.295,-.48)
  camera.add(dash)
  return {dash,wheel}
}

export class CameraRig {
  readonly camera: PerspectiveCamera
  private readonly target = new Vector3()
  private readonly velocity = new Vector3()
  private readonly offset = new Vector3()
  private readonly ground = new Sample()
  private readonly interior: ReturnType<typeof dashboard>
  private hoodHeight = 1.08
  private readonly shadowOnly = new MeshBasicMaterial({colorWrite:false,depthWrite:false})
  private readonly exterior: {mesh: Mesh, material: Mesh['material']}[] = []
  private index = 0
  private time = 0
  private kick = 0

  constructor(private readonly car: CarPhysics, private readonly fov: number) {
    this.camera = new PerspectiveCamera(fov,1,.055,540)
    this.interior = dashboard(this.camera)
    car.model.traverse(node => {
      if (node instanceof Mesh) this.exterior.push({mesh:node,material:node.material})
    })
    car.model.getObjectByName('chassis')!.traverse(node => {
      if (!(node instanceof Mesh)) return
      const p = node.geometry.attributes.position!
      for (let i=0;i<p.count;i++) {
        if (p.getZ(i)>.94) this.hoodHeight = Math.max(this.hoodHeight,p.getY(i)+.19)
      }
    })
    this.update(0)
  }

  toggle() {
    this.index = (this.index+1)%views.length
    // Hide opaque cabin geometry from the main pass but keep its depth shadow.
    for (const part of this.exterior) {
      part.mesh.material = views[this.index]==='cockpit' ? this.shadowOnly : part.material
    }
    this.update(0)
  }

  dispose() {
    for (const part of this.exterior) part.mesh.material = part.material
    this.shadowOnly.dispose()
  }

  update(dt: number) {
    const { car,camera,offset,velocity,target } = this
    const view = views[this.index], cockpit = view==='cockpit'
    const s = Math.sin(car.yaw), c = Math.cos(car.yaw)
    const fast = Math.min(1,car.speed/48)
    const goal = this.fov+(view==='chase' ? fast*9 : view==='bumper' ? 12 : 0)
    if (Math.abs(goal-camera.fov)>.01) {
      camera.fov += (goal-camera.fov)*(dt ? dt*5 : 1)
      camera.updateProjectionMatrix()
    }
    // Some source vehicles have opaque windows and no cabin.
    this.interior.dash.visible = cockpit
    if (cockpit) {
      this.interior.dash.scale.y = Math.tan(camera.fov*Math.PI/360)/.637
      this.interior.wheel.rotation.z = car.wheelRotation
    }
    if (view!=='chase') {
      const hood = view==='hood'
      const z = hood ? 1.02 : cockpit ? .16 : car.halfLength+.16
      const x = cockpit ? car.radius*.38 : 0
      const y = car.y+(hood ? this.hoodHeight : cockpit ? 1.22 : .41)+car.pitch*z+car.roll*x
      camera.position.set(car.x+s*z+c*x,y,car.z+c*z-s*x)
      target.set(camera.position.x+s*15,y+car.pitch*15-(hood ? 1.55 : .43),camera.position.z+c*15)
    } else {
      const lead = 4+fast*4, distance = 5.65+fast*.85
      offset.set(car.x-s*distance,car.y+2.23-car.pitch*distance*.68,car.z-c*distance)
      if (!dt) {
        velocity.setScalar(0)
        camera.position.copy(offset)
      } else {
        offset.sub(camera.position)
        velocity.addScaledVector(offset,169*dt).addScaledVector(velocity,-26*dt)
        camera.position.addScaledVector(velocity,dt)
        camera.position.x += car.vx*dt
        camera.position.z += car.vz*dt
      }
      car.track.route.sample(camera.position.x,camera.position.z,this.ground)
      camera.position.y = Math.max(camera.position.y,this.ground.y+1.1)
      target.set(car.x+s*lead,car.y+.55+car.pitch*lead*.7,car.z+c*lead)
    }
    this.time += dt
    this.kick = dt ? Math.max(this.kick*(1-8*dt),Math.min(.8,car.impact*.05)) : 0
    const rough = car.center.surface==='asphalt' || car.center.surface==='concrete' ? .012 : .095
    const shake = (this.kick+rough*fast)*car.settings.gameplay.shakeIntensity
    target.y += shake*Math.sin(this.time*91)
    camera.lookAt(target)
    camera.rotateZ(car.roll*(view==='chase' ? .12 : .65)+shake*.046*Math.sin(this.time*68))
  }
}
