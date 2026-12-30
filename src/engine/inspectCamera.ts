import { Quaternion, Vector3 } from 'three'
import type { CameraRig } from './cameraRig'
import type { CarPhysics } from '../physics/carPhysics'
import { Sample } from '../terrain/route'

const distance = (v: number) => Math.min(11,Math.max(3.15,v))
const elevation = (v: number) => Math.min(1.37,Math.max(-.12,v))

// The session remains paused. open() lends the driving camera to this orbit,
// update() precedes the ordinary scene render, close() restores the exact
// interrupted camera pose. Resume and Escape close before notifying the host.
export function inspectCamera(car: CarPhysics,rig: CameraRig,onResume: ()=>void) {
  const camera = rig.camera
  const position = new Vector3(), rotation = new Quaternion(), target = new Vector3()
  const ground = new Sample()
  const drive = document.querySelector<HTMLElement>('#drive')!
  const layer = document.createElement('section')
  layer.setAttribute('aria-label','Inspect car')
  layer.tabIndex = -1
  layer.style.cssText = 'position:fixed;inset:0;z-index:10000;touch-action:none;' +
    'user-select:none;cursor:grab;overscroll-behavior:none;outline:0;pointer-events:auto'
  const bar = document.createElement('div')
  bar.style.cssText = 'position:absolute;bottom:max(14px,env(safe-area-inset-bottom));' +
    'left:50%;transform:translateX(-50%);width:max-content;max-width:96%;' +
    'display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:6px;' +
    'border:1px solid #bdd7fa35;background:#0b101fea;color:white;padding:7px;' +
    'border-radius:18px;box-shadow:0 6px 28px #0006;cursor:default'
  const note = document.createElement('span')
  note.style.cssText = 'width:100%;text-align:center;font:600 12px/1.6 system-ui;color:#d4e0ed'
  note.textContent = 'Drag to orbit · Pinch or scroll to zoom'
  bar.append(note)
  function button(text: string, action: ()=>void) {
    const b = document.createElement('button')
    b.textContent = text
    b.style.cssText = 'border:0;border-radius:11px;background:#293448;color:white;' +
      'font:700 13px/1 system-ui;min-height:44px;padding:0 clamp(9px,2vw,22px);' +
      'white-space:nowrap;cursor:pointer'
    b.onclick = action
    bar.append(b)
    return b
  }
  const auto = button('Auto Orbit',()=>setOrbit(!orbit))
  button('Hide UI',toggleUI).title = 'Tap the image or press H to restore'
  const resume = button('Resume',finish)
  resume.style.background = '#ff642f'
  resume.style.color = '#170e09'
  layer.append(bar)

  let active = false, orbit = false, hidden = false
  let fov = 0, last = 0
  let yaw = 0, pitch = 0, zoom = 0, heading = 0, angle = 0, radius = 0
  let display = '', events = '', inert = false
  let movement = 0
  const a = { id:-1,x:0,y:0 }, b = { id:-1,x:0,y:0 }

  function setOrbit(enabled: boolean) {
    if (orbit===enabled) return
    orbit = enabled
    auto.setAttribute('aria-pressed',String(orbit))
    auto.style.color = orbit ? '#85ffd8' : '#fff'
    auto.textContent = orbit ? 'Stop Orbit' : 'Auto Orbit'
  }
  function toggleUI() {
    hidden = !hidden
    bar.style.display = hidden ? 'none' : 'flex'
    layer.focus()
  }
  function down(e: PointerEvent) {
    if (e.target!==layer || e.button!==0 || (a.id!==-1 && b.id!==-1)) return
    const p = a.id===-1 ? a : b
    p.id = e.pointerId
    p.x = e.clientX
    p.y = e.clientY
    movement = a.id!==-1 && b.id!==-1 ? Infinity : 0
    layer.setPointerCapture(p.id)
    layer.style.cursor = 'grabbing'
  }
  function move(e: PointerEvent) {
    const p = a.id===e.pointerId ? a : b.id===e.pointerId ? b : null
    if (!p) return
    const x = e.clientX, y = e.clientY
    const dx = x-p.x, dy = y-p.y
    movement += Math.abs(dx)+Math.abs(dy)
    if (a.id!==-1 && b.id!==-1) {
      const other = p===a ? b : a
      const old = Math.max(8,Math.hypot(p.x-other.x,p.y-other.y))
      const span = Math.max(8,Math.hypot(x-other.x,y-other.y))
      zoom = distance(zoom*old/span)
    } else {
      if (movement>4) setOrbit(false)
      yaw -= dx*5.5/Math.max(540,Math.min(1250,innerWidth))
      pitch = elevation(pitch+dy*2.2/Math.max(440,innerHeight))
    }
    p.x = x
    p.y = y
  }
  function up(e: PointerEvent) {
    const p = a.id===e.pointerId ? a : b.id===e.pointerId ? b : null
    if (!p) return
    p.id = -1
    if (a.id===-1 && b.id===-1) {
      layer.style.cursor = 'grab'
      if (e.type==='pointerup' && hidden && movement<6) toggleUI()
    }
  }
  function wheel(e: WheelEvent) {
    e.preventDefault()
    const unit = e.deltaMode===1 ? 16 : e.deltaMode===2 ? innerHeight : 1
    zoom = distance(zoom*Math.exp(e.deltaY*unit*.001))
  }
  function key(e: KeyboardEvent) {
    if (e.type==='keyup') { e.stopImmediatePropagation(); return }
    if (e.ctrlKey || e.altKey || e.metaKey) return
    e.stopImmediatePropagation()
    if (e.code==='Tab' || e.code==='Enter' || e.code==='Space') return
    e.preventDefault()
    switch (e.code) {
      case 'Escape': finish(); break
      case 'KeyH': if (!e.repeat) toggleUI(); break
      case 'ArrowLeft': setOrbit(false); yaw += .11; break
      case 'ArrowRight': setOrbit(false); yaw -= .11; break
      case 'ArrowUp': pitch = elevation(pitch+.08); break
      case 'ArrowDown': pitch = elevation(pitch-.08); break
      case 'Equal': zoom = distance(zoom-.4); break
      case 'Minus': zoom = distance(zoom+.4); break
    }
  }

  function update() {
    if (!active) return
    const now = performance.now()
    const dt = Math.min(.06,(now-last)*.001)
    last = now
    if (orbit) yaw += dt*.205
    const alpha = 1-Math.exp(-dt*14)
    heading += (yaw-heading)*alpha
    angle += (pitch-angle)*alpha
    radius += (zoom-radius)*alpha
    const reach = Math.cos(angle)*radius
    const eye = camera.position
    eye.set(target.x+Math.sin(heading)*reach,target.y+Math.sin(angle)*radius,
      target.z+Math.cos(heading)*reach)
    car.track.route.sample(eye.x,eye.z,ground)
    eye.y = Math.max(eye.y,ground.y+.55)
    camera.lookAt(target)
  }

  function open() {
    if (active) return
    active = true
    position.copy(camera.position)
    rotation.copy(camera.quaternion)
    fov = camera.fov
    rig.setInspecting(true)
    camera.fov = 46
    camera.updateProjectionMatrix()
    target.set(car.x,car.y+.79,car.z)
    heading = yaw = car.yaw+Math.PI+.79
    angle = pitch = .29
    radius = zoom = distance(2.85*car.halfLength/Math.min(1,camera.aspect))
    last = performance.now()
    update()
    display = drive.style.display
    events = drive.style.pointerEvents
    inert = drive.inert
    drive.inert = true
    drive.style.pointerEvents = 'none'
    drive.style.display = 'none'
    document.body.append(layer)
    layer.addEventListener('pointerdown',down)
    layer.addEventListener('pointermove',move)
    layer.addEventListener('pointerup',up)
    layer.addEventListener('pointercancel',up)
    layer.addEventListener('lostpointercapture',up)
    layer.addEventListener('wheel',wheel,{passive:false})
    window.addEventListener('keydown',key,true)
    window.addEventListener('keyup',key,true)
    layer.focus()
  }

  function close() {
    if (!active) return
    active = false
    layer.removeEventListener('pointerdown',down)
    layer.removeEventListener('pointermove',move)
    layer.removeEventListener('pointerup',up)
    layer.removeEventListener('pointercancel',up)
    layer.removeEventListener('lostpointercapture',up)
    layer.removeEventListener('wheel',wheel)
    window.removeEventListener('keydown',key,true)
    window.removeEventListener('keyup',key,true)
    a.id = b.id = -1
    setOrbit(false)
    if (hidden) toggleUI()
    layer.style.cursor = 'grab'
    layer.remove()
    drive.inert = inert
    drive.style.display = display
    drive.style.pointerEvents = events
    camera.position.copy(position)
    camera.quaternion.copy(rotation)
    camera.fov = fov
    camera.updateProjectionMatrix()
    rig.setInspecting(false)
  }

  function finish() {
    if (!active) return
    close()
    onResume()
  }
  return {open,update,close,get active(){return active}}
}
