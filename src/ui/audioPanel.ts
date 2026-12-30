import { saveSettings, type Settings } from '../config/settings'

export function volumeSliders(host:HTMLElement, s:Settings) {
  for (const key of ['master','engine','sfx','ambient'] as const) {
    const label=document.createElement('label')
    label.textContent=key==='sfx'?'SFX':key[0]!.toUpperCase()+key.slice(1)
    const slider=document.createElement('input'), value=document.createElement('small')
    Object.assign(slider,{type:'range',min:0,max:100,value:Math.round(s.audio[key]*100)})
    value.textContent=slider.value+'%'
    slider.oninput=()=>{
      s.audio[key]=slider.valueAsNumber/100
      value.textContent=slider.value+'%'
    }
    slider.onchange=()=>saveSettings(s)
    label.append(value,slider)
    host.append(label)
  }
}

export function driveAudio(s:Settings,pause:(value:boolean)=>void, inspect:()=>void) {
  const bar=document.querySelector('.drive-bar')!
  const sound=document.createElement('button'), stop=document.createElement('button')
  const panel=document.createElement('div')
  panel.className='sound-panel'
  panel.hidden=true
  sound.textContent='Audio'
  stop.className='pause-button'
  stop.textContent='Pause'
  volumeSliders(panel,s)
  const look=document.createElement('button')
  look.className='inspect'
  look.textContent='Inspect Car'
  look.hidden=true
  look.onclick=inspect
  bar.append(sound,look,stop,panel)
  sound.onclick=()=>{ panel.hidden=!panel.hidden }
  let paused=false
  stop.onclick=()=>{
    paused=!paused
    look.hidden=!paused
    panel.hidden=true
    stop.textContent=paused?'Resume':'Pause'
    document.querySelector('#drive')!.classList.toggle('paused',paused)
    pause(paused)
  }
  return ()=>{ if (paused) stop.click() }
}
