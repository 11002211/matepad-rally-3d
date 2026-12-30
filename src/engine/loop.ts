import type { Settings } from '../config/settings'

export const physicsStep = 1 / 120

export interface Telemetry {
  fps: number
  frameMs: number
  smoothedMs: number
}

export function startLoop(
  graphics: Settings['graphics'],
  simulate: (dt: number) => void,
  render: (alpha: number, stats: Telemetry) => void,
) {
  const stats: Telemetry = { fps: 0, frameMs: 0, smoothedMs: 0 }
  let previous = 0
  let accumulated = 0
  let lastRender = 0
  let deadline = 0
  let request = 0

  function frame(now: number) {
    request = requestAnimationFrame(frame)
    const dt = previous ? Math.min(0.05, (now - previous) / 1000) : 0
    previous = now
    accumulated += dt
    while (accumulated >= physicsStep) {
      simulate(physicsStep)
      accumulated -= physicsStep
    }

    // Carry the fractional refresh interval forward on e.g. 144 Hz panels.
    if (now + 0.5 < deadline) return
    const interval = 1000 / (graphics.profile === 'balanced60' ? 60 : 120)
    if (lastRender) {
      const ms = now - lastRender
      stats.frameMs = ms
      stats.smoothedMs = stats.smoothedMs && ms < 100
        ? stats.smoothedMs + (ms - stats.smoothedMs) * 0.06 : interval
      stats.fps = 1000 / stats.smoothedMs
    }
    lastRender = now
    deadline = (now - deadline >= interval ? now : deadline) + interval
    render(accumulated / physicsStep, stats)
  }

  request = requestAnimationFrame(frame)
  return () => cancelAnimationFrame(request)
}
