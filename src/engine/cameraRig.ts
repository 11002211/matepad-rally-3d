import { BoxGeometry, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, Quaternion,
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

const up = new Vector3(0,1,0)
const blendSeconds = .28
const clampG = (x: number) => Math.max(-1.5,Math.min(1.5,x))

export class CameraRig {
  readonly camera: PerspectiveCamera
  private readonly target = new Vector3()
  private readonly velocity = new Vector3()
  private readonly offset = new Vector3()
  private readonly chase = new Vector3()
  private readonly ground = new Sample()
  private readonly interior: ReturnType<typeof dashboard>
  private hoodHeight = 1.08
  private roofHeight = 1.35
  private readonly shadowOnly = new MeshBasicMaterial({colorWrite:false,depthWrite:false})
  private readonly exterior: {mesh: Mesh, material: Mesh['material']}[] = []
  private readonly fromEye = new Vector3()
  private readonly fromRotation = new Quaternion()
  private readonly rotation = new Quaternion()
  private fromFov = 0
  private fromDash = 0
  private fromCockpit = false
  private dash = 0
  private blend = 1
  private masked = false
  private inspecting = false
  private index = 0
  private time = 0
  private kick = 0
  private shift = 0
  private gear = 0
  private previousX = 0
  private previousZ = 0
  private acceleration = 0
  private corner = 0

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
        this.roofHeight = Math.max(this.roofHeight,p.getY(i)+.15)
        if (p.getZ(i)>.94) this.hoodHeight = Math.max(this.hoodHeight,p.getY(i)+.19)
      }
    })
    this.update(0)
  }

  get cockpit() {
    return views[this.index]==='cockpit' || (this.blend<1 && this.fromCockpit)
  }

  toggle() {
    if (this.inspecting) return
    // Express the current view in the car's yaw frame. Even an interrupted
    // blend follows the moving car instead of flying back to an old pose.
    const {car,camera} = this
    const s = Math.sin(car.yaw), c = Math.cos(car.yaw)
    const x = camera.position.x-car.x, z = camera.position.z-car.z
    this.fromEye.set(c*x-s*z,camera.position.y-car.y,s*x+c*z)
    this.fromRotation.setFromAxisAngle(up,-car.yaw).multiply(camera.quaternion)
    this.fromFov = camera.fov
    this.fromDash = this.dash
    this.fromCockpit = this.masked || this.dash>.01
    this.blend = 0
    this.index = (this.index+1)%views.length
  }

  private showBody(hidden: boolean) {
    // Hide opaque windows from cockpit view, retaining the car's shadow.
    for (let i=0;i<this.exterior.length;i++) {
      const part = this.exterior[i]!
      part.mesh.material = hidden ? this.shadowOnly : part.material
    }
  }

  setInspecting(active: boolean) {
    this.inspecting = active
    this.showBody(!active && this.masked)
    this.interior.dash.visible = !active && this.dash>.001
  }

  dispose() {
    this.showBody(false)
    this.shadowOnly.dispose()
  }

  private feel(dt: number,s: number,c: number) {
    const car = this.car
    if (dt) {
      // Differentiate world velocity, then project into the car's frame.
      // A changing heading alone must not register as acceleration.
      const gx = (car.vx-this.previousX)/(9.81*dt)
      const gz = (car.vz-this.previousZ)/(9.81*dt)
      const alpha = 1-Math.exp(-dt*9)
      this.acceleration += (clampG(gx*s+gz*c)-this.acceleration)*alpha
      this.corner += (clampG(gx*c-gz*s)-this.corner)*alpha
      this.kick = Math.max(this.kick*Math.exp(-dt*9),Math.min(.8,car.impact*.05))
      this.shift = car.gear>this.gear && this.gear>0 && car.speed>3
        ? 1 : Math.max(0,this.shift-dt/.17)
    } else {
      this.blend = 1
      this.kick = this.shift = this.acceleration = this.corner = 0
    }
    this.previousX = car.vx
    this.previousZ = car.vz
    this.gear = car.gear
  }

  update(dt: number) {
    if (this.inspecting) return
    const { car,camera,offset,velocity,target,chase } = this
    const view = views[this.index], cockpit = view==='cockpit'
    const s = Math.sin(car.yaw), c = Math.cos(car.yaw)
    const fast = Math.min(1,car.speed/48)
    this.feel(dt,s,c)
    this.time += dt
    const entering = this.blend===0
    this.blend = Math.min(1,this.blend+dt/blendSeconds)
    const t = this.blend*this.blend*(3-2*this.blend)
    const goal = this.fov+(view==='chase' ? fast*9 : view==='bumper' ? 12 : 0)
    const fov = t<1 ? this.fromFov+(goal-this.fromFov)*t :
      dt ? camera.fov+(goal-camera.fov)*(1-Math.exp(-dt*5)) : goal
    if (Math.abs(fov-camera.fov)>.001) {
      camera.fov = fov
      camera.updateProjectionMatrix()
    }
    const feel = car.settings.gameplay.shakeIntensity
    const shift = this.shift*Math.sin((1-this.shift)*Math.PI*2)
    const squat = feel*(.057*this.acceleration+.055*shift)
    if (view!=='chase') {
      const hood = view==='hood'
      const z = hood ? 1.02 : cockpit ? .16 : car.halfLength+.16
      const x = cockpit ? car.radius*.38-.115*this.corner*feel : 0
      const y = car.y+(hood ? this.hoodHeight : cockpit ? 1.22 : .41)+car.pitch*z+car.roll*x-squat
      camera.position.set(car.x+s*z+c*x,y,car.z+c*z-s*x)
      target.set(camera.position.x+s*15,y+car.pitch*15-(hood ? 1.55 : .43),camera.position.z+c*15)
    } else {
      const lead = 4+fast*4, distance = 5.65+fast*.85
      offset.set(car.x-s*distance,car.y+2.23-car.pitch*distance*.68,car.z-c*distance)
      if (!dt || entering) {
        velocity.setScalar(0)
        chase.copy(offset)
      } else {
        chase.x += car.vx*dt
        chase.z += car.vz*dt
        velocity.addScaledVector(offset.sub(chase),169*dt).multiplyScalar(Math.exp(-26*dt))
        chase.addScaledVector(velocity,dt)
      }
      car.track.route.sample(chase.x,chase.z,this.ground)
      camera.position.copy(chase)
      camera.position.y = Math.max(chase.y-squat,this.ground.y+1.1)
      target.set(car.x+s*lead,car.y+.55+car.pitch*lead*.7,car.z+c*lead)
    }
    const rough = car.center.surface==='asphalt' || car.center.surface==='concrete' ? .012 : .095
    const shake = (this.kick+rough*fast)*feel
    target.y += shake*Math.sin(this.time*91)
    camera.lookAt(target)
    camera.rotateX(feel*(.044*this.acceleration+.05*shift))
    camera.rotateZ(car.roll*(view==='chase' ? .12 : .65)+shake*.046*Math.sin(this.time*68)
      +(cockpit ? this.corner*feel*.066 : 0))

    if (t<1) {
      const a = this.fromEye
      offset.set(car.x+c*a.x+s*a.z,car.y+a.y,car.z-s*a.x+c*a.z)
      camera.position.lerp(offset,1-t)
      // Arc over the roof on entry and over the leading edge of the hood.
      const rise = view==='hood' ? this.roofHeight*.41 : view==='bumper'
        ? this.hoodHeight*.56 : view==='chase' ? .66 : 0
      camera.position.y += 4*t*(1-t)*rise
      this.rotation.setFromAxisAngle(up,car.yaw).multiply(this.fromRotation)
      camera.quaternion.slerp(this.rotation,1-t)
    }
    const masked = cockpit || (this.fromCockpit && t<1 && camera.position.y<car.y+this.roofHeight)
    if (masked!==this.masked) {
      this.masked = masked
      this.showBody(masked)
    }
    this.dash = this.fromDash+(Number(cockpit)-this.fromDash)*t
    this.interior.dash.visible = this.dash>.001
    if (this.interior.dash.visible) {
      this.interior.dash.scale.y = Math.tan(camera.fov*Math.PI/360)/.637
      this.interior.dash.position.y = (this.dash-1)*.64*this.interior.dash.scale.y
      this.interior.wheel.rotation.z = car.wheelRotation
    }
  }
}
