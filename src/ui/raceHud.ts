import type { RaceManager } from '../game/raceManager'
import { defaultRace } from '../config/modes'
import { clock, raceResults } from './raceResults'
import './race.css'

export function raceHud(race:RaceManager,again:()=>void,exit:()=>void) {
  const host=document.querySelector<HTMLElement>('#drive')!
  const lap=host.querySelector('#lap')!
  const board=document.createElement('aside')
  board.className='timing'
  board.innerHTML='<b></b><span></span><canvas width="300" height="200"></canvas>'
  const signal=document.createElement('strong')
  signal.className='signal'
  host.append(board,signal)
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
  const results=raceResults(race,again,exit)
  function refresh() {
    if (host.classList.contains("paused")) return
    if (race.finished) {
      host.hidden=true
      results.refresh()
      if (race.complete) clearInterval(timer)
      return
    }
    const p=race.player
    lap.textContent=`Lap ${p.laps+1}/${defaultRace.laps}`
    rank.textContent=`P${race.position} / ${race.entries.length}`
    timing.textContent='LAP   '+clock(p.next?race.time-p.start:0)+'\nBEST  '+clock(p.best)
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
  return ()=>{ clearInterval(timer); results.box.remove() }
}
