import { pcScenery } from './graphics/pcScenery'
import { RaceFeedback } from './game/raceFeedback'
import { haptics } from './ui/haptics'
import { inspectCamera } from './engine/inspectCamera'
import { speedLines } from './graphics/speedLines'
import { vehicleDirt } from './vehicles/vehicleDirt'
import { updateWind } from './graphics/environmentProps'
import { raceGrid } from './ai/raceGrid'
import { RaceManager } from './game/raceManager'
import { raceHud } from './ui/raceHud'
import { driveAudio } from './ui/audioPanel'
import { audioEngine } from './audio/audioEngine'
import {
  type WebGLRenderer, InstancedMesh, Mesh, Scene,
  type Group, type PerspectiveCamera,
} from 'three'
import { lightingAndAtmosphere } from './graphics/lightingAndAtmosphere'
import { particles } from './graphics/particles'
import { vehicleLights } from './vehicles/vehicleLights'
import type { GarageId } from './config/economy'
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
let engine: WebGLRenderer
let loader: AssetLoader
let terrain: Awaited<ReturnType<typeof loadTerrainMaps>> | undefined
let scene: Scene
let camera: PerspectiveCamera
let drive: ReturnType<typeof session> | undefined
let previewId: GarageId | undefined

function preview(vehicle: GarageId) {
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
  boot.refresh()
  boot.progress(100)
}

async function launch(selection: Selection) {
  if (drive || root.inert) return
  root.inert = true
  boot.progress(12)
  let sound: ReturnType<typeof audioEngine>
  try { sound=audioEngine(settings,selection.id) } catch { console.warn('Audio unavailable') }
  try {
    if (terrain?.id !== selection.id) {
      terrain?.color.dispose()
      terrain?.detail.dispose()
      terrain = undefined
      terrain = await loadTerrainMaps(loader,boot.progress,selection.id)
    }
    boot.progress(65)
    const environment = await loader.loadEnvironment(tracks[selection.id].hdri)
    boot.progress(85)
    const gfx=settings.graphics
    const density={auto:gfx.pcMode ? 1 : gfx.profile==='high120' ? .48 : .78,high:1,medium:.63,low:.3}[gfx.foliage]
    drive = session(selection,catalog(selection.vehicle,true),new Track(selection.id,terrain,density),environment,sound)
    scene = drive.scene
    camera = drive.camera
    root.hidden = true
    canvas.classList.add('driving')
    layout(canvas.clientWidth,canvas.clientHeight)
  } catch (error) {
    sound?.dispose()
    console.error(error)
    menu()
    boot.error('Could not load this stage. Check the connection and press Start to retry.')
  }
}

function session(
  selection: Selection, model: Group, track: Track,
  environment: Awaited<ReturnType<AssetLoader['loadEnvironment']>>,
  sound: ReturnType<typeof audioEngine>,
) {
  if (settings.graphics.pcMode) pcScenery(track)
  const world = new Scene()
  const car = new CarPhysics(model,track,settings)
  const grid=selection.mode==='race' ? raceGrid(car,world,catalog) : undefined
  const race=grid ? new RaceManager(grid.cars,career) : undefined
  // Capture driving materials before the cockpit camera caches the exterior.
  const fleet = grid?.cars ?? [car]
  const coatings = fleet.map(vehicleDirt)
  const rig = new CameraRig(car,settings.gameplay.cameraFov)
  const marks = new TireTracks()
  world.background = environment.sky
  world.environment = environment.ibl.texture
  const atmosphere = lightingAndAtmosphere(world,car,rig.camera,engine)
  const effects = particles(car,fleet)
  const lights = vehicleLights(world,car)
  world.add(track.group,marks.group,model,rig.camera,effects.points)

  track.landmarks.signals(race ? 3 : 0)
  let paused=false, count=4
  const hud = mountHud(car,selection.mode,() => {
    if (paused || race?.finished) return
    if (race) race.recover()
    else car.reset()
    coatings[0]!.reset()
    marks.interrupt()
    effects.reset()
    rig.update(0)
  },() => { if (!paused && !race?.finished) rig.toggle() },menu)
  const feedback=race ? new RaceFeedback(race,selection.vehicle,catalog,world) : undefined
  const pulse=haptics(settings)
  const lines=speedLines()
  const inspect=inspectCamera(car,rig,()=>resume())
  const resume=driveAudio(settings,value=>{
    paused=value
    hud.clear()
    if (value) pulse.cancel()
    else inspect.close()
    if (feedback) feedback.ghost.visible=settings.gameplay.ghostCar && !paused
    sound?.pause(value)
  },inspect.open)
  function again() {
    menu()
    void launch(selection)
  }
  const timing=feedback ? raceHud(feedback,rig.camera,again,menu) : undefined

  function step(dt: number) {
    if (paused || document.hidden || race?.complete) return
    if (!race?.finished) {
      track.puddles.time.value += dt
      updateWind(track.group,track.puddles.time.value)
    }
    if (race) {
      race.time+=dt
      const next=Math.max(0,Math.ceil(-race.time))
      if (next!==count) {
        count=next
        pulse.countdown(count)
        track.landmarks.signals(count)
        sound?.cue(count ? 485 : 970,count ? .13 : .39)
      }
      if (race.time<0) {
        rig.update(dt)
        sound?.update(car,false,dt,0,false)
        return
      }
    }
    const finished=race?.finished ?? false
    if (!finished) {
      hud.update(dt)
      car.step(dt,hud.controls)
      marks.update(car)
    }
    grid?.step(dt)
    const laps=race?.player.laps
    race?.update(dt)
    feedback?.update()
    if (!finished) pulse.impact(car.impact,dt)
    if (race && race.player.laps!==laps) {
      pulse.lap(race.finished)
      sound?.cue(race.finished ? 1320 : 790,race.finished ? .85 : .26)
      if (race.finished) {
        hud.clear()
        model.visible=false
      }
    }
    if (finished) return
    sound?.update(car,hud.controls.gas,dt,car.impact,!!race?.finished)
    for (let i=0;i<coatings.length;i++) coatings[i]!.update(dt)
    effects.update(dt)
    rig.update(dt)
  }

  function pose() {
    lines.update(car.speed,settings.gameplay.speedLines && !document.hidden && !paused && !race?.finished && !rig.cockpit)
    if (document.hidden || race?.finished) return
    if (inspect.active) {
      inspect.update()
      atmosphere.render()
      return
    }
    if (paused) return
    for (let i=0;i<coatings.length;i++) coatings[i]!.apply()
    car.pose()
    grid?.pose()
    lights.update(hud.controls)
    atmosphere.render()
    timing?.project?.()
  }

  function dispose() {
    inspect.close()
    lines.dispose()
    pulse.cancel()
    timing?.dispose()
    feedback?.ghost.dispose()
    sound?.dispose()
    hud.dispose()
    rig.dispose()
    for (const coating of coatings) coating.dispose()
    for (const c of fleet) c.damage.glass.dispose()
    grid?.dispose()
    atmosphere.dispose()
    effects.dispose()
    lights.dispose()
    environment.sky.dispose()
    environment.ibl.dispose()
    // Keep shared vehicle materials, wheel geometry and terrain arrays resident.
    function release(body:Group) {
      body.getObjectByName('chassis')!.traverse(node=>{
        if (node instanceof Mesh) node.geometry.dispose()
      })
      world.remove(body)
    }
    if (grid) grid.cars.forEach(c=>release(c.model))
    else release(model)
    world.traverse(node => {
      if (node instanceof InstancedMesh) node.dispose()
      if (node instanceof Mesh) {
        node.geometry.dispose()
        node.material.dispose()
      }
    })
  }
  return { scene: world, camera: rig.camera, step, pose, dispose,
    get frozen() { return paused || race?.finished } }
}

async function start() {
  const { renderer, observeSize, adapt } = createRenderer(canvas,settings.graphics)
  engine = renderer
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
    if (!drive?.frozen) adapt(stats)
    if (drive) drive.pose()
    else renderer.render(scene,camera)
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
