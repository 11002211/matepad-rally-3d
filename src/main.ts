import { loadCareer, loadSettings } from './config/settings'
import { AssetLoader } from './engine/assetLoader'
import { startLoop, type Telemetry } from './engine/loop'
import { createRenderer } from './engine/renderer'
import { createShowcase } from './graphics/showcase'
import { mountBoot } from './ui/boot'

const settings = loadSettings()
const boot = mountBoot(document.querySelector('#boot')!, settings, loadCareer())
const canvas = document.querySelector<HTMLCanvasElement>('#scene')!

async function start() {
  const { renderer, observeSize, adapt } = createRenderer(canvas, settings.graphics)
  boot.progress(15)
  const { scene, camera, layout } = await createShowcase(
    new AssetLoader(renderer), settings.graphics, boot.progress,
  )
  observeSize(layout)
  renderer.render(scene, camera)
  boot.progress(100)

  // DOM formatting stays off the render and simulation paths.
  let latest: Telemetry | undefined
  const telemetryTimer = window.setInterval(() => {
    if (latest) boot.telemetry(latest, renderer.getPixelRatio())
  }, 500)

  const stop = startLoop(settings.graphics, simulate, (_alpha, stats) => {
    latest = stats
    adapt(stats)
    renderer.render(scene, camera)
  })
  canvas.addEventListener('webglcontextlost', () => {
    stop()
    clearInterval(telemetryTimer)
    boot.error('Graphics context lost. Reload to restart.')
  }, { once: true })
}

// Phase 1 will attach the vehicle simulation here.
function simulate(_dt: number) {}

start().catch(error => {
  console.error(error)
  boot.error(error instanceof Error && error.message === 'WebGL2 unavailable'
    ? 'WebGL2 unavailable. Enable hardware acceleration to view the scene.'
    : 'Scene failed to load. Check the connection and reload.')
})
