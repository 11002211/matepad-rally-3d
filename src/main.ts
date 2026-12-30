import {
  Color, DirectionalLight, FogExp2, HemisphereLight, InstancedMesh, Mesh, Scene,
  type Group, type PerspectiveCamera,
} from 'three'
import type { VehicleId } from './config/economy'
import { tracks } from './config/modes'
import { loadCareer, loadSettings } from './config/settings'
import { AssetLoader } from './engine/assetLoader'
import { CameraRig } from './engine/cameraRig'
import { startLoop, type Telemetry } from './engine/loop'
import { createRenderer } from './engine/renderer'
import { createShowcase } from './graphics/showcase'
import { CarPhysics } from './physics/carPhysics'
import { loadTerrainMaps } from './terrain/terrainSurface'
import { TireTracks } from './terrain/tireTracks'
import { Track } from './terrain/trackBuilder'
import { mountBoot, type Selection } from './ui/boot'
import { mountHud } from './ui/testDriveHud'
import { loadCatalog } from './vehicles/vehicleCatalog'

const settings = loadSettings()
const career = loadCareer()
const root = document.querySelector<HTMLElement>('#boot')!
const canvas = document.querySelector<HTMLCanvasElement>('#scene')!
let catalog: Awaited<ReturnType<typeof loadCatalog>>
let showcase: Awaited<ReturnType<typeof createShowcase>>
let loader: AssetLoader
let terrain: Awaited<ReturnType<typeof loadTerrainMaps>> | undefined
let scene: Scene
let camera: PerspectiveCamera
let drive: ReturnType<typeof session> | undefined
let previewId: VehicleId | undefined

function preview(vehicle: VehicleId) {
  if (!catalog || !showcase || previewId === vehicle) return
  showcase.display(catalog(vehicle))
  previewId = vehicle
}

const boot = mountBoot(root,settings,career,preview,launch)

function layout(width: number,height: number) {
  if (drive) {
    camera.aspect = width / height
    camera.updateProjectionMatrix()
  } else showcase.layout(width,height)
}

function menu() {
  drive?.dispose()
  drive = undefined
  scene = showcase.scene
  camera = showcase.camera
  root.hidden = false
  root.inert = false
  canvas.classList.remove('driving')
  layout(canvas.clientWidth,canvas.clientHeight)
  boot.progress(100)
}

async function launch(selection: Selection) {
  if (drive || root.inert) return
  root.inert = true
  boot.progress(12)
  try {
    terrain ??= await loadTerrainMaps(loader,boot.progress)
    boot.progress(65)
    const environment = await loader.loadEnvironment(tracks[selection.id].hdri)
    boot.progress(85)
    drive = session(selection,catalog(selection.vehicle,true),new Track(selection.id,terrain),environment)
    scene = drive.scene
    camera = drive.camera
    root.hidden = true
    canvas.classList.add('driving')
    layout(canvas.clientWidth,canvas.clientHeight)
  } catch (error) {
    console.error(error)
    menu()
    boot.error('Could not load this stage. Check the connection and press Start to retry.')
  }
}

function session(
  selection: Selection, model: Group, track: Track,
  environment: Awaited<ReturnType<AssetLoader['loadEnvironment']>>,
) {
  const world = new Scene()
  const car = new CarPhysics(model,track,settings)
  const rig = new CameraRig(car,settings.gameplay.cameraFov)
  const marks = new TireTracks()
  const weather = tracks[selection.id].weather
  const gray = weather === 'rain' || weather === 'snow'
  world.background = environment.sky
  world.environment = environment.ibl.texture
  world.backgroundIntensity = .77
  world.environmentIntensity = settings.graphics.reflections === 'off' ? 0 : .91
  world.fog = new FogExp2(new Color(gray ? 0xb1bfcb : weather === 'sunset' ? 0xe4af86 : 0xcddce5),
    gray ? .008 : .0058)
  const sun = new DirectionalLight(gray ? 0xe6efff : 0xffe2ba, gray ? 1.25 : 2.25)
  sun.castShadow = settings.graphics.shadows !== 'off'
  const resolution = { off:512, low:512, medium:1024, high:2048 }[settings.graphics.shadows]
  sun.shadow.mapSize.set(resolution,resolution)
  const frustum = sun.shadow.camera
  frustum.left = frustum.bottom = -7
  frustum.right = frustum.top = 7
  frustum.far = 40
  frustum.updateProjectionMatrix()
  sun.shadow.normalBias = .022
  world.add(track.group,marks.group,model,sun,sun.target,new HemisphereLight(0xe8f4ff,0x867464,.6))

  const hud = mountHud(car,selection.mode,() => {
    car.reset()
    marks.interrupt()
    rig.update(0)
  },() => rig.toggle(),menu)

  function step(dt: number) {
    car.step(dt,hud.controls)
    marks.update(car)
    rig.update(dt)
    track.puddles.time.value += dt
  }

  function pose() {
    car.pose()
    sun.target.position.copy(model.position)
    sun.position.set(car.x-7,car.y+12,car.z+5)
  }

  function dispose() {
    hud.dispose()
    sun.shadow.dispose()
    environment.sky.dispose()
    environment.ibl.dispose()
    // Keep shared vehicle materials, wheel geometry and terrain arrays resident.
    model.getObjectByName('chassis')!.traverse(node => {
      if (node instanceof Mesh) node.geometry.dispose()
    })
    world.remove(model)
    world.traverse(node => {
      if (node instanceof InstancedMesh) node.dispose()
      if (node instanceof Mesh) {
        node.geometry.dispose()
        node.material.dispose()
      }
    })
  }
  return { scene: world, camera: rig.camera, step, pose, dispose }
}

async function start() {
  const { renderer, observeSize, adapt } = createRenderer(canvas,settings.graphics)
  loader = new AssetLoader(renderer)
  boot.progress(15)
  showcase = await createShowcase(loader,settings.graphics,boot.progress)
  catalog = await loadCatalog(loader)
  boot.refresh()
  menu()
  observeSize(layout)

  let latest: Telemetry | undefined
  const telemetryTimer = window.setInterval(() => {
    if (latest && !drive) boot.telemetry(latest,renderer.getPixelRatio())
  },500)

  const stop = startLoop(settings.graphics,dt => drive?.step(dt),(_alpha,stats) => {
    latest = stats
    adapt(stats)
    drive?.pose()
    renderer.render(scene,camera)
  })
  canvas.addEventListener('webglcontextlost',() => {
    stop()
    clearInterval(telemetryTimer)
    menu()
    boot.error('Graphics context lost. Reload to restart.')
  },{ once:true })
}

start().catch(error => {
  console.error(error)
  boot.error(error instanceof Error && error.message === 'WebGL2 unavailable'
    ? 'WebGL2 unavailable. Enable hardware acceleration to view the scene.'
    : 'Scene failed to load. Check the connection and reload.')
})
