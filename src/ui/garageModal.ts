import { ratings, vehicles, type VehicleId } from '../config/economy'
import { saveCareer, type Settings, type Career } from '../config/settings'
import './garage.css'

export function garageModal(panel:HTMLElement, settings:Settings, career:Career, equipped:VehicleId,
  preview:(id:VehicleId)=>void, equip:(id:VehicleId)=>void) {
  const ids=Object.keys(vehicles) as VehicleId[]
  let index=ids.indexOf(equipped)
  function draw() {
    const id=ids[index]!, price=vehicles[id].price
    const owned=settings.testMode || career.ownedVehicles.includes(id)
    const locked=!owned && career.credits<price
    const stats=ratings[id]
    panel.innerHTML=`<div class="garage">
      <div class="row"><small>${index+1} / ${ids.length}</small>
      <strong>${settings.testMode?'∞':career.credits.toLocaleString()} CR</strong></div>
      <div class="row"><button aria-label="Previous vehicle">‹</button>
      <b>${id==='asti'?"Asti Stradale ’89":id}</b><button aria-label="Next vehicle">›</button></div>
      ${['Power','Grip','Off-Road','Handling'].map((label,i)=>
        `<div class="stat">${label}<meter min="0" max="100" value="${stats[i]}"></meter>${stats[i]}</div>`).join('')}
      <button class="purchase" ${locked || id===equipped?'disabled':''}>
      ${id===equipped?'Equipped':owned?'Select':(locked?'Locked':'Buy & equip')+' · '+price.toLocaleString()+' CR'}</button>
      <p>${locked?(price-career.credits).toLocaleString()+' CR needed · Earn credits on the podium.':
        settings.testMode?'Test Mode · Temporary selection':'Owned vehicles stay in your garage.'}</p></div>`
    preview(id)
    const buttons=panel.querySelectorAll('button')
    buttons[0]!.onclick=()=>{ index=(index+ids.length-1)%ids.length; draw() }
    buttons[1]!.onclick=()=>{ index=(index+1)%ids.length; draw() }
    buttons[2]!.onclick=()=>{
      if (locked || id===equipped) return
      if (!settings.testMode) {
        const next={...career,selectedVehicleId:id}
        if (!owned) {
          next.credits-=price
          next.ownedVehicles=[...career.ownedVehicles,id]
        }
        if (!saveCareer(settings,next)) {
          panel.querySelector('p')!.textContent='Storage unavailable. No credits spent.'
          return
        }
        Object.assign(career,next)
      }
      equip(id)
    }
  }
  draw()
}
