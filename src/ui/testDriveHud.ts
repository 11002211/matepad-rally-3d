import { steeringWheel } from './steeringWheel'
import { tracks, type Mode } from '../config/modes'
import type { CarPhysics, Controls } from '../physics/carPhysics'
import './testDrive.css'

type Action = Exclude<keyof Controls,'wheel'>
const keys: Record<string,Action> = {
  KeyA:'left', ArrowLeft:'left', KeyD:'right', ArrowRight:'right',
  KeyW:'gas', ArrowUp:'gas', KeyS:'brake', ArrowDown:'brake', Space:'handbrake',
}

const actions = ['gas','brake','handbrake'] as const
const labels = { gas:'Gas', brake:'Brake', handbrake:'Handbrake' }

export function mountHud(car: CarPhysics, mode: Mode, resetCar: () => void,
  camera: () => void, exit: () => void) {
  const hud = document.createElement('section')
  hud.id = 'drive'
  hud.classList.toggle('pc',car.settings.graphics.pcMode)
  const pedal = (key: keyof typeof labels) =>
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
    <div class="steering"></div>
    <div class="pedals">${pedal('handbrake')}${pedal('brake')}${pedal('gas')}</div>`
  document.body.append(hud)
  const el = (q: string) => hud.querySelector<HTMLElement>(q)!
  const lap = el('#lap'), speed = el('#speed'), gear = el('#gear')
  const damage = el('#damage'), surface = el('#surface')
  const controller = new AbortController()
  const options = { signal: controller.signal }
  const controls: Controls = { wheel:0,left:false,right:false,gas:false,brake:false,handbrake:false }
  const wheel = steeringWheel(el('.steering'),controls,car.settings.controls)
  const pressed = new Set<string>()
  const touches = new Map<number,Action>()
  function sync() {
    controls.left = controls.right = false
    for (const key of actions) controls[key] = false
    for (const key of pressed) controls[keys[key]!] = true
    for (const key of touches.values()) controls[key] = true
    for (const key of actions) el(`[data-control="${key}"]`).classList.toggle('held',controls[key])
  }
  function clear() {
    wheel.reset()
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
    if (hud.hidden || hud.inert) return
    if (!event.repeat && event.code==='KeyP') {
      hud.querySelector<HTMLButtonElement>('.pause-button')?.click()
      return
    }
    if (hud.classList.contains('paused')) return
    if (keys[event.code]) {
      event.preventDefault()
      if (!event.repeat) {
        pressed.add(event.code)
        sync()
      }
    } else if (!event.repeat) {
      if (event.code==='KeyH') hud.classList.toggle('clean')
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

  function reset() {
    clear()
    resetCar()
  }

  if (mode==="freeRoam") lap.textContent="Free roam"
  function refresh() {
    if (hud.hidden) return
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
    clear,
    update: wheel.update,
    dispose() {
      clearInterval(timer)
      controller.abort()
      hud.remove()
    },
  }
}
