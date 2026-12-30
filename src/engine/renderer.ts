import {
  ACESFilmicToneMapping, PCFSoftShadowMap, SRGBColorSpace, WebGLRenderer,
} from 'three'
import type { Settings } from '../config/settings'
import type { Telemetry } from './loop'

export function createRenderer(canvas: HTMLCanvasElement, graphics: Settings['graphics']) {
  const context = canvas.getContext('webgl2', { antialias: true, alpha: false })
  if (!context) throw new Error('WebGL2 unavailable')
  const renderer = new WebGLRenderer({ canvas, context })
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = 0.95
  renderer.outputColorSpace = SRGBColorSpace
  renderer.shadowMap.enabled = graphics.shadows !== 'off'
  renderer.shadowMap.type = PCFSoftShadowMap
  renderer.setPixelRatio(graphics.maxDpr)

  let sampleMs = 0
  function adapt(stats: Telemetry) {
    sampleMs += stats.frameMs
    if (sampleMs < 900) return
    sampleMs = 0
    const budget = 1000 / (graphics.profile === 'balanced60' ? 60 : 90)
    const current = renderer.getPixelRatio()
    // Hysteresis avoids repeated buffer resizes around the target.
    const delta = stats.smoothedMs > budget * 1.1 ? -0.05
      : stats.smoothedMs < budget * 1.025 ? 0.05 : 0
    const next = Math.max(graphics.minDpr, Math.min(graphics.maxDpr, current + delta))
    if (next !== current) renderer.setPixelRatio(next)
  }

  function observeSize(layout: (width: number, height: number) => void) {
    function resize() {
      const width = canvas.clientWidth
      const height = canvas.clientHeight
      if (!width || !height) return
      renderer.setSize(width, height, false)
      layout(width, height)
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(canvas)
    return () => observer.disconnect()
  }

  return { renderer, adapt, observeSize }
}
