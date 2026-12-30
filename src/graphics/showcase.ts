import {
  CanvasTexture, DirectionalLight, HemisphereLight, Mesh, MeshBasicMaterial,
  MeshPhysicalMaterial, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry,
  RepeatWrapping, Scene, SphereGeometry, SRGBColorSpace,
} from 'three'
import { skies, surfaces } from '../config/assets'
import type { AssetLoader } from '../engine/assetLoader'
import type { Settings } from '../config/settings'

// A lacquer finish with two offset racing stripes makes the highlight easy to inspect.
function paint() {
  const canvas = document.createElement('canvas')
  canvas.width = 8
  canvas.height = 1024
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fb450b'
  ctx.fillRect(0, 0, 8, 1024)
  ctx.fillStyle = '#fff6e4'
  ctx.fillRect(0, 362, 8, 12)
  ctx.fillRect(0, 387, 8, 67)
  const map = new CanvasTexture(canvas)
  map.colorSpace = SRGBColorSpace
  return map
}

function contactShadow() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')!
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  gradient.addColorStop(0, 'rgba(0,0,0,0.95)')
  gradient.addColorStop(0.36, 'rgba(0,0,0,0.55)')
  gradient.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 128, 128)
  const shadow = new Mesh(new PlaneGeometry(3, 3), new MeshBasicMaterial({
    map: new CanvasTexture(canvas), transparent: true, depthWrite: false,
  }))
  shadow.rotation.x = -Math.PI / 2
  shadow.position.y = 0.004
  return shadow
}

export async function createShowcase(
  loader: AssetLoader, graphics: Settings['graphics'], progress: (percent: number) => void,
) {
  const scene = new Scene()
  const camera = new PerspectiveCamera(36, 1, 0.1, 100)
  camera.position.set(0, 1.43, 5.55)
  camera.lookAt(0, 1, 0)

  const { sky, ibl } = await loader.loadEnvironment(skies.sunset)
  scene.background = sky
  scene.environment = ibl.texture
  scene.backgroundRotation.y = scene.environmentRotation.y = 2.48
  scene.backgroundIntensity = 0.68
  scene.environmentIntensity = 0.88
  progress(55)

  const maps = await loader.loadSurface(surfaces.concrete)
  for (const texture of Object.values(maps)) {
    texture.wrapS = texture.wrapT = RepeatWrapping
    texture.repeat.set(24, 24)
  }
  const ground = new Mesh(new PlaneGeometry(96, 96), new MeshStandardMaterial({
    ...maps, color: 0x797d85, roughness: 0.72,
  }))
  ground.material.normalScale.setScalar(0.65)
  ground.rotation.x = -Math.PI / 2
  ground.receiveShadow = true

  const sphere = new Mesh(new SphereGeometry(1, 96, 64), new MeshPhysicalMaterial({
    map: paint(), metalness: 0.76, roughness: 0.17,
    clearcoat: 1, clearcoatRoughness: 0.08,
  }))
  sphere.position.y = 1
  sphere.rotation.z = 1.25
  sphere.castShadow = true

  const sun = new DirectionalLight(0xffdbac, 2.4)
  sun.position.set(-4, 4, -3)
  sun.castShadow = true
  const size = { off: 0, low: 512, medium: 1024, high: 2048 }[graphics.shadows]
  sun.shadow.mapSize.set(size, size)
  sun.shadow.camera.left = sun.shadow.camera.bottom = -3
  sun.shadow.camera.right = sun.shadow.camera.top = 3
  sun.shadow.camera.far = 14
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.normalBias = 0.015
  sun.shadow.autoUpdate = false
  sun.shadow.needsUpdate = true
  scene.add(ground, contactShadow(), sphere, sun, new HemisphereLight(0xfff6ed, 0x474756, 0.5))
  progress(90)

  function layout(width: number, height: number) {
    // Shift the frustum to keep the sphere circular beside the track controls.
    const narrow = width / height < 1.4
    camera.fov = narrow ? 50 : 36
    camera.setViewOffset(width, height, width * (narrow ? -0.25 : -0.21), -height * 0.04, width, height)
  }

  return { scene, camera, layout }
}
