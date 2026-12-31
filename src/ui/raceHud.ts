import { Vector3, type PerspectiveCamera } from 'three'
import type { RaceFeedback } from '../game/raceFeedback'
import { defaultRace } from '../config/modes'
import { clock, raceResults } from './raceResults'
import './race.css'

export function raceHud(feedback:RaceFeedback,camera:PerspectiveCamera,again:()=>void,exit:()=>void) {
  const {race}=feedback
  const host=document.querySelector<HTMLElement>('#drive')!
  const lap=host.querySelector('#lap')!
  const board=document.createElement('aside')
  board.className='timing'
  board.innerHTML='<b></b><em></em><span></span><canvas width="300" height="200"></canvas>'
  const signal=document.createElement('strong')
  signal.className='signal'
  const delta=document.createElement('output')
  delta.className='sector-delta'
  delta.hidden=true
  host.append(board,signal,delta)
  const gap=board.querySelector('em')!
  const point=new Vector3()
  const car=race.player.car
  const typed=typeof CSSTranslate!=='undefined' && typeof CSSTransformValue!=='undefined' &&
    'attributeStyleMap' in host
  const pips=race.entries.slice(1,6).map(entry=>{
    const node=document.createElement('i')
    node.hidden=true
    node.className='rival-pip'
    host.append(node)
    const x=typed ? CSS.px(0) : null, y=typed ? CSS.px(0) : null
    const transform=x && y ? new CSSTransformValue([new CSSTranslate(x,y,CSS.px(0))]) : null
    return {node,entry,x,y,transform,px:0,py:0,active:false}
  })
  // Called just after the camera matrix has been rendered. Typed OM reuses
  // the translation objects. Older WebViews use the HUD timer instead.
  function project() {
    const s=Math.sin(car.yaw), c=Math.cos(car.yaw)
    const enabled=race.time>.86 && car.settings.gameplay.rivalMarkers && !host.hidden && !host.classList.contains('paused')
    for (let i=0;i<pips.length;i++) {
      const pip=pips[i]!, other=pip.entry.car
      const dx=other.x-car.x, dy=other.y-car.y, dz=other.z-car.z
      let visible=enabled && other.model.visible && dx*s+dz*c>0 && dx*dx+dy*dy+dz*dz<65*65
      if (visible) {
        point.set(other.x,other.y+2.38,other.z).applyMatrix4(camera.matrixWorldInverse)
        visible=point.z < -camera.near
        point.applyMatrix4(camera.projectionMatrix)
        visible=visible && point.z<1 && point.z>=-1 && Math.abs(point.x)<.98 && Math.abs(point.y)<.97
      }
      const x=Math.round((point.x+1)*innerWidth*.5)
      let y=Math.round((1-point.y)*innerHeight*.5)
      // Cars can project onto exactly the same roofline in the grid column.
      // Stack only conflicting markers, leaving the banner area clear.
      for (let j=0;visible && j<i;j++) {
        const prior=pips[j]!
        if (prior.active && Math.abs(prior.px-x)<24 && Math.abs(prior.py-y)<27) {
          y=prior.py-27
          j=-1
        }
      }
      pip.px=x
      pip.py=y
      pip.active=visible && y>=32
      if (pip.node.hidden===pip.active) pip.node.hidden=!pip.active
      if (!pip.active) continue
      if (pip.transform) {
        pip.x!.value=x
        pip.y!.value=y
        pip.node.attributeStyleMap.set('transform',pip.transform)
      } else pip.node.style.transform='translate3d('+x+'px,'+y+'px,0)'
    }
  }
  const rank=board.querySelector('b')!, timing=board.querySelector('span')!
  const ctx=board.querySelector('canvas')!.getContext('2d')!
  const route=race.player.car.track.route
  let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity
  for (const r of route.rows) {
    left=Math.min(left,r.x)
    right=Math.max(right,r.x)
    top=Math.min(top,r.z)
    bottom=Math.max(bottom,r.z)
  }
  const scale=Math.min(262/(right-left),166/(bottom-top))
  const x=(v:number)=>150-((v-(right+left)/2)*scale)
  const y=(v:number)=>100-((v-(bottom+top)/2)*scale)
  const line=new Path2D()
  for (const r of route.rows) line.lineTo(x(r.x),y(r.z))
  line.closePath()
  const results=raceResults(feedback,again,exit)
  function refresh() {
    if (host.classList.contains("paused")) return
    if (race.finished) {
      host.hidden=true
      results.refresh()
      if (race.complete) clearInterval(timer)
      return
    }
    const p=race.player
    if (!typed) project()
    gap.textContent=feedback.gap()
    for (const pip of pips) {
      const rank=String(race.order.indexOf(pip.entry)+1)
      if (pip.node.textContent!==rank) pip.node.textContent=rank
    }
    const change=feedback.delta
    delta.hidden=race.time>=feedback.expires || !Number.isFinite(change)
    if (!delta.hidden) {
      delta.classList.toggle('slower',change>0)
      delta.textContent='S'+feedback.sector+'   '+(change>0?'+':'−')+Math.abs(change).toFixed(2)+'s'
    }
    lap.textContent=`Lap ${p.laps+1}/${defaultRace.laps}`
    rank.textContent=`P${race.position} / ${race.entries.length}`
    timing.textContent=(p.valid?'LAP   ':'VOID  ')+clock(p.next?race.time-p.start:0)+'\nBEST  '+clock(p.best)
    signal.textContent=race.time<0?String(Math.ceil(-race.time)):race.time<.86?'GO!':race.wrong>.7?'WRONG WAY':''
    ctx.clearRect(0,0,300,200)
    ctx.lineWidth=6
    ctx.strokeStyle='#bbc8d8'
    ctx.stroke(line)
    ctx.fillStyle='#69ebba'
    ctx.fillRect(x(route.rows[0]!.x)-5,y(route.rows[0]!.z)-5,10,10)
    for (let i=race.entries.length-1;i>=0;i--) {
      const car=race.entries[i]!.car
      if (!car.model.visible) continue
      ctx.save()
      ctx.translate(x(car.x),y(car.z))
      ctx.beginPath()
      if (i) ctx.arc(0,0,6,0,Math.PI*2)
      else {
        ctx.rotate(-car.yaw)
        ctx.moveTo(0,-15)
        ctx.lineTo(11,11)
        ctx.lineTo(0,6)
        ctx.lineTo(-11,11)
        ctx.closePath()
      }
      ctx.strokeStyle='#141925'
      ctx.lineWidth=3
      ctx.stroke()
      ctx.fillStyle=i?'white':'#ff622b'
      ctx.fill()
      ctx.restore()
    }
  }
  refresh()
  const timer=window.setInterval(refresh,90)
  return {
    project:typed ? project : undefined,
    dispose() { clearInterval(timer); results.box.remove() },
  }
}
