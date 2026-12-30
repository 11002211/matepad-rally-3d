import { defaultRace, tracks, type Mode } from '../config/modes'
import type { CarPhysics, Controls } from '../physics/carPhysics'
import './testDrive.css'

const keys: Record<string,keyof Controls> = {
  KeyA:'left', ArrowLeft:'left', KeyD:'right', ArrowRight:'right',
  KeyW:'gas', ArrowUp:'gas', KeyS:'brake', ArrowDown:'brake', Space:'handbrake',
}

const actions = ['left','right','gas','brake','handbrake'] as const
const labels = { left:'❮', right:'❯', gas:'Gas', brake:'Brake', handbrake:'Handbrake' }

export function mountHud(car: CarPhysics, mode: Mode, resetCar: () => void,
  camera: () => void, exit: () => void) {
  const hud = document.createElement('section')
  hud.id = 'drive'
  const pedal = (key: keyof Controls) =>
    `<button data-control="${key}" aria-label="${key}">${labels[key]}</button>`
  hud.innerHTML = `
    <div class="drive-bar">
      <button data-action="exit">‹ Menu</button>
      <div class="stage-name">${tracks[car.track.route.id].label}<span id="lap"></span></div>
      <button data-action="camera">Camera</button>
      <button data-action="reset">Reset</button>
    </div>
    <div class="instruments">
      <strong id="speed"></strong><span>km/h</span><b id="gear"></b>
      <div><span id="surface"></span> · <span id="damage"></span></div>
    </div>
    <div class="steering">${pedal('left')}${pedal('right')}</div>
    <div class="pedals">${pedal('handbrake')}${pedal('brake')}${pedal('gas')}</div>`
  document.body.append(hud)
  const el = (q: string) => hud.querySelector<HTMLElement>(q)!
  const lap = el('#lap'), speed = el('#speed'), gear = el('#gear')
  const damage = el('#damage'), surface = el('#surface')
  const controller = new AbortController()
  const options = { signal: controller.signal }
  const controls: Controls = { left:false,right:false,gas:false,brake:false,handbrake:false }
  const pressed = new Set<string>()
  const touches = new Map<number,keyof Controls>()
  function sync() {
    for (const key of actions) controls[key] = false
    for (const key of pressed) controls[keys[key]!] = true
    for (const key of touches.values()) controls[key] = true
    for (const key of actions) el(`[data-control="${key}"]`).classList.toggle('held',controls[key])
  }
  function clear() {
    touches.clear()
    pressed.clear()
    sync()
  }
  function release(event: PointerEvent) {
    if (touches.delete(event.pointerId)) sync()
  }
  for (const key of actions) {
    const button = el(`[data-control="${key}"]`)
    button.onpointerdown = event => {
      event.preventDefault()
      button.setPointerCapture(event.pointerId)
      touches.set(event.pointerId,key)
      sync()
    }
    button.onpointerup = release
    button.onpointercancel = release
    button.onlostpointercapture = release
  }
  hud.oncontextmenu = event => event.preventDefault()
  window.addEventListener('blur',clear,options)
  document.addEventListener('visibilitychange',clear,options)
  window.addEventListener('keydown',event => {
    if (event.altKey || event.metaKey || event.ctrlKey) return
    if (keys[event.code]) {
      event.preventDefault()
      if (!event.repeat) {
        pressed.add(event.code)
        sync()
      }
    } else if (!event.repeat) {
      if (event.code === 'KeyR') reset()
      if (event.code === 'KeyC') camera()
      if (event.code === 'Escape') exit()
    }
  },options)
  window.addEventListener('keyup',event => {
    if (pressed.delete(event.code)) sync()
  },options)
  el('[data-action="reset"]').onclick = reset
  el('[data-action="camera"]').onclick = camera
  el('[data-action="exit"]').onclick = exit

  let previous = 0, progress = 0
  function reset() {
    progress = previous = 0
    clear()
    resetCar()
  }

  // Poll independently of rendering. Unwrap signed progress to avoid counting
  // repeated crossings of the line or a lap driven in reverse.
  function refresh() {
    const now = car.center.progress
    const delta = now-previous
    progress += delta-Math.round(delta)
    previous = now
    lap.textContent = mode === 'freeRoam' ? 'Free roam' : progress >= defaultRace.laps
      ? 'Finished' : `Lap ${Math.max(1,1+Math.floor(progress))} / ${defaultRace.laps}`
    speed.textContent = String(Math.round(car.speed*3.6))
    gear.textContent = car.gear ? `D${car.gear}` : 'R'
    const d = car.damage
    damage.textContent = d.mode === 'off' ? 'Damage off' :
      `${Math.round(100*Math.max(d.front,d.rear,d.left,d.right))}% damage`
    surface.textContent = car.wheels[0]!.q.surface
  }
  refresh()
  const timer = window.setInterval(refresh,100)
  return {
    controls,
    dispose() {
      clearInterval(timer)
      controller.abort()
      hud.remove()
    },
  }
}
