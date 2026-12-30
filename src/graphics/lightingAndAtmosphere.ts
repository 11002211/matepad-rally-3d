import {
  CanvasTexture, DirectionalLight, FogExp2, HemisphereLight, Mesh, MeshBasicMaterial,
  HalfFloatType, UnsignedByteType, WebGLRenderTarget, PlaneGeometry, Vector2, Vector3,
  type PerspectiveCamera, type Scene, type WebGLRenderer,
} from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { postPass } from './postPass'
import { skyDome } from './skyDome'
import type { CarPhysics } from '../physics/carPhysics'

const skies = {
  sunsetAsphaltMeadow: { sun:0xffae59, power:4.2, dir:[-17,6,8], sky:0xc5abed,
    haze:0xcf9396, density:.0058, exposure:1.04, ibl:.69, bounce:.61 },
  rainyMudForest: { sun:0xbcdbff, power:1.12, dir:[6,15,-4], sky:0xa5bedc,
    haze:0x758999, density:.012, exposure:.81, ibl:.84, bounce:.74 },
  snowyMountain: { sun:0xfff4de, power:3.25, dir:[12,14,7], sky:0x92caff,
    haze:0xcce5ff, density:.0048, exposure:1.09, ibl:.91, bounce:1.13 },
  mixedRally: { sun:0xffe6bc, power:3.1, dir:[-8,13,-11], sky:0xb4dfff,
    haze:0xabc5d6, density:.0066, exposure:.97, ibl:.78, bounce:.75 },
} as const

export function contactShadow(car: CarPhysics) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')!
  const falloff = ctx.createRadialGradient(64,64,0,64,64,64)
  falloff.addColorStop(0,'#000')
  falloff.addColorStop(.56,'#000e')
  falloff.addColorStop(1,'#0000')
  ctx.fillStyle = falloff
  ctx.fillRect(0,0,128,128)
  const map = new CanvasTexture(canvas)
  const mesh = new Mesh(new PlaneGeometry(car.radius*3.35,car.halfLength*2.98).rotateX(-Math.PI/2),
    new MeshBasicMaterial({map,transparent:true,depthWrite:false,polygonOffset:true,
      polygonOffsetFactor:-1,polygonOffsetUnits:-2}))
  mesh.renderOrder = 2
  function update() {
    const q = car.center, s = Math.sin(car.yaw), c = Math.cos(car.yaw)
    const height = Math.max(0,car.y-q.y)
    mesh.position.set(car.x,q.y+.026,car.z)
    mesh.rotation.set(Math.atan2(q.nx*s+q.nz*c,q.ny),car.yaw,
      Math.atan2(q.nz*s-q.nx*c,q.ny),'YXZ')
    mesh.material.opacity = .82/(1+height*3)
    mesh.scale.setScalar(1+Math.min(.42,height*.24))
  }
  return {mesh,map,update}
}

// Three r179 rounds width/2 internally. Round odd inputs down first so
// even an odd adaptive framebuffer never exceeds half size.
class HalfBloom extends UnrealBloomPass {
  override setSize(w:number,h:number) {
    super.setSize(Math.max(2,w-w%2),Math.max(2,h-h%2))
  }
}

export function lightingAndAtmosphere(world: Scene, car: CarPhysics, camera: PerspectiveCamera,
  renderer: WebGLRenderer) {
  const p = skies[car.track.route.id], gfx = car.settings.graphics
  const exposure = renderer.toneMappingExposure
  renderer.toneMappingExposure = p.exposure
  renderer.shadowMap.enabled = gfx.shadows !== 'off'
  world.backgroundIntensity = p.ibl
  world.environmentIntensity = gfx.reflections === 'off' ? 0 : p.ibl
  world.fog = new FogExp2(p.haze,p.density)
  const sun = new DirectionalLight(p.sun,p.power)
  const direction = new Vector3(...p.dir)
  sun.castShadow = renderer.shadowMap.enabled
  const resolution = {off:512,low:512,medium:1024,high:2048}[gfx.shadows]
  sun.shadow.mapSize.set(resolution,resolution)
  const frustum = sun.shadow.camera
  frustum.left = frustum.bottom = -10
  frustum.right = frustum.top = 10
  frustum.far = 48
  frustum.updateProjectionMatrix()
  sun.shadow.normalBias = .018
  sun.shadow.bias = -.00018
  const contact = contactShadow(car)
  car.model.traverse(node => { if (node instanceof Mesh) node.castShadow = true })
  world.add(sun,sun.target,new HemisphereLight(p.sky,0x786359,p.bounce),contact.mesh)

  const water = car.track.puddles
  water.horizon.copy(world.fog.color)
  water.sunTint.copy(sun.color)
  world.add(skyDome(water.sunDir,water.sunTint,water.horizon,car.track.route.id==='rainyMudForest'))

  const hdr = renderer.extensions.has('EXT_color_buffer_float')
  const target = new WebGLRenderTarget(1,1,{type: hdr ? HalfFloatType : UnsignedByteType})
  const composer = new EffectComposer(renderer,target)
  composer.setPixelRatio(1)
  const bloom = hdr ? new HalfBloom(new Vector2(2,2),.18,.32,1.72) : undefined
  const output = postPass(car.track.route.id)
  composer.addPass(new RenderPass(world,camera))
  if (bloom) composer.addPass(bloom)
  composer.addPass(output)
  let width = 0, height = 0
  function render() {
    contact.update()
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
