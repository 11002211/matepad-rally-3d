import { biomes } from './biomes'
import {
  DirectionalLight, FogExp2, HemisphereLight, Mesh, SpotLight,
  HalfFloatType, UnsignedByteType, WebGLRenderTarget, Vector2, Vector3,
  type PerspectiveCamera, type Scene, type WebGLRenderer,
} from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { postPass } from './postPass'
import { horizonRing } from './horizonRing'
import { sunShafts } from './sunShafts'
import { skyDome, weatherNoise } from './skyDome'
import type { CarPhysics } from '../physics/carPhysics'
import { headlightPower } from '../vehicles/damageFx'
import { contactShadow } from '../vehicles/contactShadow'
export { contactShadow } from '../vehicles/contactShadow'

const skies = {
  sunsetAsphaltMeadow: { sun:0xffc074, power:6.1, dir:[7.3,5.5,16], sky:0x89b4f5,
    haze:0x998e82, density:.0058, exposure:.94, ibl:.47, bounce:.5 },
  rainyMudForest: { sun:0xffeed7, power:2.75, dir:[6,15,-4], sky:0x91b9e7,
    haze:0x758999, density:.012, exposure:.95, ibl:.68, bounce:.74 },
  snowyMountain: { sun:0xffe7c7, power:4.48, dir:[12,14,7], sky:0x82b9ff,
    haze:0x99b7d6, density:.0048, exposure:.88, ibl:.63, bounce:.74 },
  mixedRally: { sun:0xffdba3, power:4.6, dir:[-8,13,-11], sky:0x91c3fc,
    haze:0xabc5d6, density:.0066, exposure:.96, ibl:.59, bounce:.75 },
} as const

// Three r179 rounds width/2 internally. Round odd inputs down first so
// even an odd adaptive framebuffer never exceeds half size.
class HalfBloom extends UnrealBloomPass {
  override setSize(w:number,h:number) {
    super.setSize(Math.max(2,w-w%2),Math.max(2,h-h%2))
  }
}

// The desktop preset spends its extra light budget on the ground in the
// driver's path. Both projectors follow body pitch without shadow passes.
function projectors(car:CarPhysics) {
  const wet=car.track.route.id==='rainyMudForest'
  const power=wet ? 205 : 125
  const lamps=[]
  for (const side of [-1,1]) {
    const light=new SpotLight(0xffedd8,power,39,.43,.76,1.68)
    light.position.set(side*car.radius*.68,car.wheels[0]!.radius*1.92,car.halfLength+.04)
    light.target.position.set(side*1.65,-.25,15)
    car.model.add(light,light.target)
    lamps.push(light)
  }
  const left=lamps[0]!, right=lamps[1]!
  return ()=>{
    const glow=power*headlightPower(car)
    left.intensity=right.intensity=glow
  }
}

// Bound MSAA to native HD-sized buffers. Never request unsupported sample
// counts for half-float targets, particularly on integrated WebGL drivers.
function pcSamples(renderer:WebGLRenderer,hdr:boolean) {
  const gl=renderer.getContext() as WebGL2RenderingContext
  if (!gl.getInternalformatParameter || gl.drawingBufferWidth*gl.drawingBufferHeight>2100000) return 0
  const format=hdr ? gl.RGBA16F : gl.RGBA8
  const samples=gl.getInternalformatParameter(gl.RENDERBUFFER,format,gl.SAMPLES) as Int32Array | null
  if (!samples) return 0
  if (samples.includes(2)) return 2
  if (samples.includes(4) && gl.drawingBufferWidth*gl.drawingBufferHeight<=1450000) return 4
  return 0
}

export function lightingAndAtmosphere(world: Scene, car: CarPhysics, camera: PerspectiveCamera,
  renderer: WebGLRenderer) {
  const p = skies[car.track.route.id], gfx = car.settings.graphics
  const pc=gfx.pcMode
  const land=biomes(car.track,pc,{auto:pc ? 1 : .72,high:1,medium:.63,low:.3}[gfx.foliage])
  const beams=pc ? projectors(car) : undefined
  const exposure = renderer.toneMappingExposure
  renderer.toneMappingExposure = p.exposure
  renderer.shadowMap.enabled = pc || gfx.shadows !== 'off'
  const hdrSky=world.background as import('three').Texture
  world.background=null
  world.environmentIntensity = pc ? p.ibl*1.12 : gfx.reflections === 'off' ? 0 : p.ibl
  world.fog = new FogExp2(p.haze,p.density*(pc ? .77 : 1))
  const sun = new DirectionalLight(p.sun,p.power*(pc ? 1.09 : 1))
  const direction = new Vector3(...p.dir).normalize().multiplyScalar(41)
  sun.castShadow = renderer.shadowMap.enabled
  const resolution = pc ? 2048 : {off:512,low:512,medium:1024,high:2048}[gfx.shadows]
  sun.shadow.mapSize.set(resolution,resolution)
  const frustum = sun.shadow.camera
  const reach=pc ? 21 : 14
  frustum.left = frustum.bottom = -reach
  frustum.right = frustum.top = reach
  frustum.far = 90
  frustum.updateProjectionMatrix()
  sun.shadow.normalBias = pc ? .012 : .018
  sun.shadow.bias = -.00018
  const contact = contactShadow(car)
  car.model.traverse(node => { if (node instanceof Mesh) node.castShadow = true })
  world.add(sun,sun.target,new HemisphereLight(p.sky,0x6d5f60,p.bounce),contact.mesh)

  const water = car.track.puddles
  water.sky.value=hdrSky
  water.horizon.copy(world.fog.color)
  water.sunTint.copy(sun.color)
  water.sunDir.copy(direction).normalize()
  const noise=weatherNoise()
  const ridge = horizonRing(car.track.route.id,water.horizon,water.sunDir,noise,pc)
  const shafts = sunShafts(car.track.route.id,water.sunDir)
  world.add(ridge,shafts)
  world.add(skyDome(water.sunDir,water.sunTint,water.horizon,car.track.route.id,noise,hdrSky,water.time))

  const hdr = renderer.extensions.has('EXT_color_buffer_float')
  const samples = pc ? pcSamples(renderer,hdr) : 0
  const target = new WebGLRenderTarget(1,1,{type: hdr ? HalfFloatType : UnsignedByteType,
    samples,resolveDepthBuffer:false})
  const composer = new EffectComposer(renderer,target)
  composer.setPixelRatio(1)
  const bloom = hdr ? new HalfBloom(new Vector2(2,2),.18,.32,1.72) : undefined
  const output = postPass(car.track.route.id)
  composer.addPass(new RenderPass(world,camera))
  if (bloom) composer.addPass(bloom)
  composer.addPass(output)
  let width = 0, height = 0
  function render() {
    land(car.x,car.z,car.track.puddles.time.value)
    car.track.ruts.flush()
    beams?.()
    contact.update()
    ridge.position.copy(camera.position)
    sun.target.position.copy(car.model.position)
    sun.position.copy(sun.target.position).add(direction)
    water.sunDir.subVectors(sun.position,sun.target.position).normalize()
    // Correct only floating-point drift from repeated 0.05 DPR steps.
    const dpr = renderer.getPixelRatio() + Number.EPSILON
    if (bloom) bloom.enabled = dpr >= (gfx.profile==='balanced60' ? .85 : .95)
    const canvas = renderer.domElement
    if (canvas.width!==width || canvas.height!==height) {
      width = canvas.width
      height = canvas.height
      composer.setSize(width,height)
    }
    composer.render(0)
  }
  function dispose() {
    renderer.toneMappingExposure = exposure
    composer.dispose()
    bloom?.dispose()
    output.dispose()
    contact.map.dispose()
    sun.shadow.dispose()
  }
  return {render,dispose}
}
