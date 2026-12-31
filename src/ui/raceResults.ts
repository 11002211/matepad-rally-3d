import type { Leaderboards } from '../game/leaderboards'
import type { RaceFeedback } from '../game/raceFeedback'
import { vehicleName } from '../config/economy'

export function clock(t:number) {
  if (!Number.isFinite(t)) return '—'
  const cs=Math.floor(Math.max(0,t)*100)
  return Math.floor(cs/6000)+':'+String(Math.floor(cs/100)%60).padStart(2,'0')+'.'+String(cs%100).padStart(2,'0')
}

export function raceResults(feedback:RaceFeedback, again:()=>void, exit:()=>void) {
  const {race}=feedback
  const box=document.createElement('section')
  box.className='race-cover'
  box.hidden=true
  box.innerHTML=`<article><small>FINISH &nbsp; / &nbsp; CLASSIFICATION</small>
    <h2></h2><p></p><div class="classify"><table><thead><tr><th>Pos</th><th>Vehicle</th><th>Total</th><th>Best lap</th></tr></thead>
    <tbody></tbody></table><section class="local-times"><small></small><table>
    <thead><tr><th>#</th><th>Vehicle</th><th>Total</th><th>Lap</th></tr></thead>
    <tbody></tbody></table><p></p></section></div><footer><button>Back to Garage</button><button>Race Again</button></footer></article>`
  document.body.append(box)
  box.querySelector('button')!.onclick=exit
  box.querySelector<HTMLButtonElement>('footer button:last-child')!.onclick=again
  const rows=race.entries.map(()=>{
    const row=box.querySelector('tbody')!.insertRow()
    for (let i=0;i<4;i++) row.insertCell()
    return row
  })
  function refresh() {
    if (box.hidden) {
      box.hidden=false
      const c=race.player.car, d=c.damage
      box.querySelector('h2')!.textContent=(race.position===1?'Victory':race.position<=3?'Podium':'Finished')+' · P'+race.position
      box.querySelector('p')!.textContent=Math.round(100*Math.max(d.left,d.right,d.front,d.rear))+
        '% damage   /   '+(c.settings.testMode?'Test Mode · no payout':'+'+race.reward+' CR')+
        (race.saved?'':' · Session only')+(feedback.newBest?' · New lap PB':'')
      const local=box.querySelector('.local-times')!
      local.querySelector('small')!.textContent='TOP 5  /  '+(c.settings.testMode?'TEST MODE':'CAREER')
      const top=feedback.records.top()
      fillRows(local,top)
      local.querySelector('p')!.textContent=!feedback.recordsSaved ? 'Storage full or recording limit reached.' :
        race.player.recovered ? 'Invalid lap · race unranked' : !top.length ? 'No stored results' : 'Sorted by total race time'
    }
    for (let i=0;i<rows.length;i++) {
      const row=rows[i]!, e=race.order[i]!
      const mine=e===race.player
      row.classList.toggle('mine',mine)
      row.cells[0]!.textContent=String(i+1)
      row.cells[1]!.textContent=vehicleName(e.car.model.userData.entryId ?? e.car.model.name)+(mine?' · You':'')
      row.cells[2]!.textContent=e.finish!==Infinity?clock(e.finish):race.complete?'DNF':'Racing'
      row.cells[3]!.textContent=clock(e.best)
    }
  }
  return {box,refresh}
}

function fillRows(host:Element,rows:ReturnType<Leaderboards['top']>) {
  const body=host.querySelector('tbody')!
  for (const entry of rows) {
    const row=body.insertRow()
    row.insertCell().textContent=String(row.sectionRowIndex+1)
    row.insertCell().textContent=entry.vehicle
    row.insertCell().textContent=clock(entry.total)
    row.insertCell().textContent=clock(entry.bestLap)
  }
}

export function trackTimes(panel:HTMLElement,records:Leaderboards,label:string,test:boolean) {
  panel.innerHTML=`<section class="local-times"><small></small><h3></h3>
    <table><thead><tr><th>#</th><th>Vehicle</th><th>Total</th><th>Best lap</th></tr></thead>
    <tbody></tbody></table><p></p></section>`
  const best=records.best(), top=records.top()
  panel.querySelector('small')!.textContent=test ? 'TEST MODE' : 'CAREER'
  panel.querySelector('h3')!.textContent=label
  fillRows(panel,top)
  panel.querySelector('p')!.textContent=best ? 'Lap PB  '+clock(best.time)+' · '+best.vehicle :
    'Complete a clean lap to set your first record.'
}
