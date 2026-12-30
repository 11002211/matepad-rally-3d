import type { RaceManager } from '../game/raceManager'

export function clock(t:number) {
  if (!Number.isFinite(t)) return '—'
  const cs=Math.floor(Math.max(0,t)*100)
  return Math.floor(cs/6000)+':'+String(Math.floor(cs/100)%60).padStart(2,'0')+'.'+String(cs%100).padStart(2,'0')
}

export function raceResults(race:RaceManager, again:()=>void, exit:()=>void) {
  const box=document.createElement('section')
  box.className='race-cover'
  box.hidden=true
  box.innerHTML=`<article><small>FINISH &nbsp; / &nbsp; CLASSIFICATION</small>
    <h2></h2><p></p><table><thead><tr><th>Pos</th><th>Vehicle</th><th>Total</th><th>Best lap</th></tr></thead>
    <tbody></tbody></table><footer><button>Back to Garage</button><button>Race Again</button></footer></article>`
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
        (race.saved?'':' · Session only')
    }
    for (let i=0;i<rows.length;i++) {
      const row=rows[i]!, e=race.order[i]!
      const mine=e===race.player
      row.classList.toggle('mine',mine)
      row.cells[0]!.textContent=String(i+1)
      row.cells[1]!.textContent=(e.car.model.name==='asti'?"Asti Stradale ’89":e.car.model.name)+(mine?' · You':'')
      row.cells[2]!.textContent=e.finish!==Infinity?clock(e.finish):race.complete?'DNF':'Racing'
      row.cells[3]!.textContent=clock(e.best)
    }
  }
  return {box,refresh}
}
