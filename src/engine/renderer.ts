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

  const dpr=new ResolutionController()
  function adapt(stats: Telemetry) {
    const current=renderer.getPixelRatio()
    const next=dpr.sample(performance.now(),stats.smoothedMs,current,graphics)
    if (next!==current) renderer.setPixelRatio(next)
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

// Evaluate sustained load. A 60 Hz panel cannot report sub-16 ms frames
// when VSync is active, so allow a small positive recovery margin.
export class ResolutionController {
  private changed=-Infinity
  private direction=0
  private since=0

  sample(now:number, ms:number, current:number, graphics:Settings['graphics']) {
    const budget=1000/(graphics.profile==='balanced60' ? 60 : 90)
    const demand=ms>budget*1.14 ? -1 : ms>0 && ms<budget*1.025 ? 1 : 0
    if (demand!==this.direction) {
      this.direction=demand
      this.since=now
    }
    if (!demand || now-this.changed<2100 || now-this.since<(demand<0 ? 450 : 1400)) return current
    const next=Math.max(graphics.minDpr,Math.min(graphics.maxDpr,Math.round((current+.05*demand)*100)/100))
    if (current!==next) this.changed=now
    return next
  }
}
