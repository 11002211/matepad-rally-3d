import type { Settings } from '../config/settings'

const lapPulse=[32,52,54]
const finishPulse=[49,50,49,60,100]

export function haptics(settings:Settings) {
  let cooldown=0
  function vibrate(ms:number | number[]) {
    if (!settings.gameplay.haptics) return
    try { globalThis.navigator?.vibrate?.(ms) } catch { /* Optional on embedded devices. */ }
  }
  return {
    countdown(n:number) { vibrate(n ? 25 : 82) },
    lap(finished:boolean) { vibrate(finished ? finishPulse : lapPulse) },
    impact(speed:number,dt:number) {
      cooldown=Math.max(0,cooldown-dt)
      if (speed<5.5 || cooldown>0) return
      vibrate(Math.min(105,Math.round(speed*6)))
      cooldown=.42
    },
    cancel() { vibrate(0) },
  }
}
