import { Group, Mesh, MeshBasicMaterial, type Scene } from 'three'
import { entries, type GarageId } from '../config/economy'
import { GhostLap, GhostRecorder, GhostStore, type Origin, type Pose } from './ghostSystem'
import { Leaderboards, type StorageLike } from './leaderboards'

type Catalog = (id: GarageId) => Group

export class GhostCar {
  private readonly root=new Group()
  private readonly material=new MeshBasicMaterial({
    name:'PB silhouette',color:0x54e9ff,transparent:true,opacity:.26,
    depthWrite:false,fog:true,
  })
  private readonly recorder: GhostRecorder
  private readonly store: GhostStore
  private readonly pose: Pose={x:0,y:0,z:0,yaw:0}
  private current: Pose | undefined
  private avatar=''
  private lap: GhostLap | null
  private enabled=true

  constructor(track: string,test: boolean,origin: Origin,vehicle: GarageId,
    private readonly catalog: Catalog,world: Scene,storage?: StorageLike) {
    this.recorder=new GhostRecorder(origin,vehicle)
    this.store=new GhostStore(track,test,storage)
    this.root.name='Personal best'
    this.root.visible=false
    world.add(this.root)
    this.lap=this.store.load()
    const best=new Leaderboards(track,test,storage).best()
    if (this.lap && best && this.lap.duration>best.time+.00001) this.lap=null
    if (this.lap) this.bind(this.lap)
  }

  // Flatten a pristine, non-driving template once. No car object, dynamic
  // materials, collider, shadow rig, controls or mutable body are referenced.
  private bind(lap: GhostLap) {
    if (this.avatar===lap.vehicle) return
    this.root.clear()
    this.avatar=''
    if (!Object.hasOwn(entries,lap.vehicle)) return
    const template=this.catalog(lap.vehicle as GarageId)
    template.updateMatrixWorld(true)
    template.traverse(node=>{
      if (!(node instanceof Mesh)) return
      const mesh=new Mesh(node.geometry,this.material)
      mesh.matrixAutoUpdate=false
      mesh.matrix.copy(node.matrixWorld)
      mesh.castShadow=mesh.receiveShadow=false
      this.root.add(mesh)
    })
    this.avatar=lap.vehicle
  }

  get visible() { return this.enabled }

  set visible(value: boolean) {
    this.enabled=value
    if (!value) this.root.visible=false
  }

  start(car: Pose) {
    this.current=car
    this.root.visible=false
    this.recorder.start(car)
  }

  invalidate() {
    this.recorder.invalidate()
  }

  update(elapsed: number,car: Pose) {
    if (!this.current) return
    this.current=car
    this.recorder.record(elapsed,car)
    const p=this.pose
    if (!this.enabled || !this.avatar || !this.lap?.pose(elapsed,p)) {
      this.root.visible=false
      return
    }
    // Fade out during overlaps so a virtual cockpit is never obscured.
    const d2=(p.x-car.x)**2+(p.z-car.z)**2
    this.root.visible=d2>2.25 && d2<220*220
    if (!this.root.visible) return
    this.material.opacity=.26*Math.min(1,(d2-2.25)/16,(220*220-d2)/12000)
    this.root.position.set(p.x,p.y+.018,p.z)
    this.root.rotation.y=p.yaw
  }

  // Called once at a valid PB crossing. Quota failure still permits a
  // session replay. Never replace a clean run with a truncated recording.
  save(seconds: number, finish=this.current) {
    this.root.visible=false
    if (!finish || (this.lap && this.lap.duration<=seconds)) return false
    const encoded=this.recorder.encode(seconds,finish)
    const lap=GhostLap.decode(encoded)
    if (!encoded || !lap) {
      this.lap=null
      return false
    }
    this.lap=lap
    this.bind(lap)
    return this.store.save(encoded)
  }

  dispose() {
    // Detach before the session's scene traversal. Geometry belongs to the
    // shared vehicle catalog and must remain available to the next race.
    this.root.removeFromParent()
    this.root.clear()
    this.material.dispose()
    this.current=undefined
  }
}
