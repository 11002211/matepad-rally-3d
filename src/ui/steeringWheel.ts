import type { Settings } from '../config/settings'
import type { Controls } from '../physics/carPhysics'

export function steeringWheel(host: HTMLElement, input: Controls, settings: Settings['controls']) {
  host.innerHTML = `<svg viewBox="-110 -110 220 220" role="img" aria-label="Steering wheel">
    <g stroke-linejoin="round">
      <circle r="89" fill="#0a101635" stroke="#ced9e1" stroke-width="29"/>
      <circle r="89" fill="none" stroke="#141b23" stroke-width="25"/>
      <path d="M-88 -13L-30 -12Q0 -34 30 -12L88 -13V7L24 20L10 89H-10L-24 20L-88 7Z"
        fill="#414d59" stroke="#121922" stroke-width="4"/>
      <path d="M-72 -2H-36M36 -2H72M0 36V70" stroke="#141a20" stroke-width="7"/>
      <circle r="28" fill="#10151c" stroke="#a1adb7" stroke-width="3"/>
      <path d="M-13 9L-4 -9H5L-4 9ZM0 9L9 -9H16L7 9Z" fill="#ff642f"/>
      <path d="M0 -102V-76" stroke="#ff642f" stroke-width="13"/>
    </g></svg>`
  const svg = host.querySelector('svg')!
  const rotation = svg.querySelector('g')!.transform.baseVal.initialize(svg.createSVGTransform())
  let pointer = -1, x = 0, y = 0, previous = 0, angle = 0, velocity = 0
  const limit = settings.maxWheelAngleDeg
  const bearing = (e: PointerEvent) => Math.atan2(e.clientY-y,e.clientX-x)
  host.onpointerdown = e => {
    if (pointer !== -1) return
    e.preventDefault()
    const rect = host.getBoundingClientRect()
    x = rect.left+rect.width/2
    y = rect.top+rect.height/2
    previous = bearing(e)
    pointer = e.pointerId
    host.setPointerCapture(pointer)
    velocity = 0
  }
  host.onpointermove = e => {
    if (pointer !== e.pointerId) return
    const next = bearing(e), delta = next-previous
    previous = next
    if (Math.hypot(e.clientX-x,e.clientY-y) < 15) return
    angle += Math.atan2(Math.sin(delta),Math.cos(delta))*180/Math.PI
    angle = Math.max(-limit,Math.min(limit,angle))
  }
  host.onlostpointercapture = host.onpointercancel = host.onpointerup = e => {
    if (pointer === e.pointerId) pointer = -1
  }
  function update(dt: number) {
    if (pointer === -1) {
      const target = (+input.right- +input.left)*limit
      velocity += ((target-angle)*225-30*velocity)*dt
      angle += velocity*dt
      if (Math.abs(angle-target)<.05) { angle = target; velocity = 0 }
    }
    rotation.setRotate(angle,0,0)
    const value = Math.max(0,Math.abs(angle)/limit-settings.deadzone)/(1-settings.deadzone)
    input.wheel = input.left || input.right ? 0 : -Math.sign(angle)*value
  }
  function reset() {
    pointer = -1
    angle = velocity = input.wheel = 0
    rotation.setRotate(0,0,0)
  }
  return { update,reset }
}
