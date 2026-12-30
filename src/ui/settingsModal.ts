import { volumeSliders } from './audioPanel'
import type { Settings } from '../config/settings'

export function addSettings(panel: HTMLElement, s: Settings, save: () => void) {
  function row(title: string) {
    const label = document.createElement('label')
    label.textContent = title
    panel.querySelector('#debug')!.before(label)
    return label
  }
  function choice<T extends string>(title: string, current: T, values: Record<T,string>, set: (v:T)=>void) {
    const select = document.createElement('select')
    for (const key in values) select.add(new Option(values[key],key))
    select.value = current
    select.onchange = () => { set(select.value as T); save() }
    row(title).append(select)
  }
  function range(title: string, current: number, min: number, max: number, step: number,
    set: (v:number)=>void) {
    const value = document.createElement('small')
    const input = document.createElement('input')
    Object.assign(input,{ type:'range',min,max,step,value:current })
    value.textContent = input.value
    input.oninput = () => { value.textContent = input.value; set(input.valueAsNumber) }
    input.onchange = save
    row(title).append(value,input)
  }
  const { graphics:g,controls:c,gameplay:p } = s
  function toggle(name:string, on:boolean, change:(checked:boolean)=>void) {
    const input=document.createElement('input')
    input.type='checkbox'
    input.setAttribute('role','switch')
    input.checked=on
    input.onchange=()=>{change(input.checked);save()}
    row(name).append(input)
  }
  toggle('PC Mode · RX 550',g.pcMode,v=>g.pcMode=v)
  const note=document.createElement('p')
  note.className='pc-note'
  note.textContent='Desktop scenery, 2K shadows and headlight beams. Changes apply on stage start. Press H to hide the HUD for video.'
  panel.querySelector('#debug')!.before(note)
  choice('FPS Profile',g.profile,{balanced60:'60',high120:'90–120'},v=>g.profile=v)
  choice('Shadow Quality',g.shadows,{off:'Off',low:'Low',medium:'Medium',high:'High'},v=>g.shadows=v)
  choice('Foliage Density',g.foliage,{auto:'Auto',high:'High',medium:'Medium',low:'Low'},v=>g.foliage=v)
  toggle('Ghost Car',p.ghostCar,v=>p.ghostCar=v)
  toggle('Rival Markers',p.rivalMarkers,v=>p.rivalMarkers=v)
  toggle('Speed Lines',p.speedLines,v=>p.speedLines=v)
  toggle('Haptics',p.haptics,v=>p.haptics=v)
  const audio=document.createElement('section')
  panel.querySelector('#debug')!.before(audio)
  volumeSliders(audio,s)
  range('Steering Sensitivity',c.sensitivity,.1,3,.05,v=>c.sensitivity=v)
  range('Wheel travel ±°',c.maxWheelAngleDeg,90,1080,15,v=>c.maxWheelAngleDeg=v)
  range('Camera FOV',p.cameraFov,40,100,1,v=>p.cameraFov=v)
  range('Camera Shake',p.shakeIntensity,0,1,.05,v=>p.shakeIntensity=v)
  choice('NPC Difficulty',p.difficulty,{competitive:'Competitive',pro:'Pro',legend:'Legend'},v=>p.difficulty=v)
}
