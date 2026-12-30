import {
  BoxGeometry, CanvasTexture, Color, CylinderGeometry, Float32BufferAttribute, MeshBasicMaterial,
  MeshLambertMaterial, TorusGeometry,
  MeshStandardMaterial, PlaneGeometry, SRGBColorSpace,
} from 'three'
import { barrierOffset, roadEdge } from '../terrain/route'
import type { Anchor, Scenery } from './scenery'

const outside = barrierOffset-roadEdge+.15
const wood = 0x95603c, steel = 0x394355, white = 0xf3f0e3, red = 0xe74222

function distanceFace(metres: number) {
  const canvas=document.createElement('canvas')
  canvas.width=256
  canvas.height=128
  const ctx=canvas.getContext('2d')!
  ctx.fillStyle='#121923'
  ctx.fillRect(0,0,256,128)
  ctx.fillStyle='#fffbe8'
  ctx.fillRect(6,6,244,116)
  ctx.fillStyle=metres===50 ? '#eb3d18' : '#ffb516'
  ctx.fillRect(6,6,13,116)
  ctx.fillStyle='#151d28'
  ctx.textAlign='right'
  ctx.font='900 88px sans-serif'
  ctx.fillText(String(metres),191,96,164)
  ctx.font='bold 44px sans-serif'
  ctx.fillText('m',239,96)
  const map=new CanvasTexture(canvas)
  map.colorSpace=SRGBColorSpace
  map.anisotropy=2
  const material=new MeshBasicMaterial({map})
  material.addEventListener('dispose',()=>map.dispose())
  return material
}

function servicePark(stage: Scenery) {
  const box=new BoxGeometry()
  const painted=new MeshLambertMaterial()
  const part=stage.shape('Service park',box,painted,true)
  const glass=stage.shape('Timing windows',box,new MeshStandardMaterial({
    roughness:.12,metalness:.45,color:0x374b5b,
  }))
  const canopy=new CylinderGeometry(.12,Math.SQRT1_2,1,4).rotateY(Math.PI/4)
  const tent=stage.shape('Service canopies',canopy,painted,true)

  // Reserve the full footprint, including corners, before adding any pieces.
  // The plinth follows the high side of the slope and extends to the low side.
  function site(row: number,side: number,radius: number) {
    const d=side*(roadEdge+6.5+radius+.52)
    for (let k=0;k<32;k++) {
      const p=stage.anchor(row+Math.sign(row)*k,d)
      if (!stage.clear(p,radius)) continue
      const r=radius*.7
      let high=p.y,low=p.y
      for (const j of [-1,0,1]) for (const sign of [-1,1]) {
        const y=stage.anchor(p.row+j,d+sign*r).y
        high=Math.max(high,y)
        low=Math.min(low,y)
      }
      const deck=high-p.y+.14
      const depth=high-low+.44
      part(p,0,deck-depth/2,0,r*2,depth,2*r,0x666867)
      p.y+=deck
      return p
    }
    throw new Error('No clear service park site')
  }
  const cabin=site(4,-1,4.15)
  part(cabin,0,1.22,0,4.25,2.44,5.1,steel)
  part(cabin,0,2.47,0,4.46,.21,5.35,red)
  glass(cabin,0,3.18,0,4.2,1.25,5.04,0xffffff)
  part(cabin,0,3.9,0,4.56,.25,5.4,white)
  for (const x of [-2.1,2.1]) for (const z of [-2.5,0,2.5])
    part(cabin,x,3.2,z,.12,1.38,.12,steel)
  for (let i=0;i<3;i++) {
    const p=site(-4-4*i,-1,4.06)
    const accent=[red,0x254779,0xebaa1d][i]!
    tent(p,0,3.21,0,5.21,1.24,5.21,accent)
    part(p,0,2.48,0,5.21,.27,5.21,white)
    for (const x of [-2.38,2.38]) for (const z of [-2.38,2.38])
      part(p,x,1.22,z,.1,2.44,.1,steel)
    for (let j=0;j<5;j++) {
      const x=-1.72+(j%3)*1.13, y=.41+.81*Math.floor(j/3)
      part(p,x,y,1.61,1.02,.81,.92,wood)
      part(p,x,y+.23,1.61,1.04,.09,.94,0xd4a35d)
    }
  }
  for (const row of [-10,-5,5,10]) {
    const p=site(row,1,4.42)
    for (let i=0;i<5;i++) {
      const x=(i-2)*1.08, h=.43+i*.49
      part(p,x,h,0,1.06,.14,5.86,i%2 ? wood : 0xb4804d)
      for (const z of [-2.58,0,2.58]) part(p,x,h/2,z,.18,h,.16,steel)
      part(p,x+.45,h+.19,0,.13,.29,5.86,0x704932)
    }
    for (const z of [-2.78,0,2.78]) part(p,2.77,1.78,z,.1,3.56,.1,steel)
    part(p,2.77,3.54,0,.13,.13,5.8,white)
  }
}

function brakingBoards(stage: Scenery) {
  const route=stage.route, n=route.count, step=route.length/n
  const distances=[150,100,50]
  const plane=new PlaneGeometry(2.08,1.04)
  const faces=distances.map(m=>stage.shape('Brake '+m+'m',plane,distanceFace(m)))
  const supports=stage.shape('Brake board supports',new BoxGeometry(),new MeshLambertMaterial())
  const candidates: number[]=[]
  const curve=(i:number)=>Math.abs(route.curvature((i+n)%n))
  for (let i=0;i<n;i++) {
    if (curve(i)>.0024 && curve(i)>=curve(i-1) && curve(i)>curve(i+1)) candidates.push(i)
  }
  candidates.sort((a,b)=>curve(b)-curve(a))
  const entries: number[]=[]
  for (const apex of candidates) {
    if (entries.length===10) break
    let entry=apex
    while (apex-entry<32 && curve(entry-1)>.6*curve(apex)) entry--
    entry=(entry+n)%n
    if (entries.some(i=>Math.min(Math.abs(i-entry),n-Math.abs(i-entry))*step<240)) continue
    const side=route.curvature(apex)>0 ? -1 : 1
    // Keep all three references on one side. Skip a conflicting sequence
    // instead of displacing an individual marker along the braking zone.
    for (const sign of [side,-side]) {
      const anchors=distances.map(m=>{
        const row=entry-m/step, i=Math.floor(row), f=row-i
        const a=stage.anchor(i,sign*12.68), b=stage.anchor(i+1,sign*12.68)
        a.x+=(b.x-a.x)*f
        a.y+=(b.y-a.y)*f
        a.z+=(b.z-a.z)*f
        return a
      })
      if (!anchors.every(p=>stage.clear(p,1.22,outside,false))) continue
      entries.push(entry)
      anchors.forEach((p,j)=>{
        stage.clear(p,1.22,outside)
        for (const x of [-.79,.79]) supports(p,x,.86,0,.11,1.95,.11,steel)
        faces[j]!(p,0,1.92,-.082,1,1,1,0xffffff,Math.PI)
      })
      break
    }
  }
}

function timber() {
  // Cap and bark vertices are separate in CylinderGeometry. Keep both
  // colours in one geometry with a single material and no extra end discs.
  const g=new CylinderGeometry(.5,.5,1,7).rotateX(Math.PI/2)
  const sides=g.groups[0]!.count
  const colors=new Float32BufferAttribute(g.getAttribute('position').count*3,3)
  const c=new Color()
  for (let i=0;i<g.index!.count;i++) {
    c.setHex(i<sides ? 0x79462b : 0xd6a361)
    colors.setXYZ(g.index!.getX(i),c.r,c.g,c.b)
  }
  g.setAttribute('color',colors)
  g.clearGroups()
  return g
}

function jersey() {
  const g=new BoxGeometry(1,1,1,1,3,1)
  const v=g.getAttribute('position')
  for (let i=0;i<v.count;i++) {
    const y=v.getY(i)
    const width=y<-.4 ? .83 : y<0 ? .78 : y<.4 ? .38 : .33
    v.setX(i,v.getX(i)*width)
  }
  g.computeVertexNormals()
  return g
}

// Retain the chevrons and tire stacks. Keep the outer line free of new
// structures near the start and share one batch for roadside timber.
function vergeFurniture(stage: Scenery) {
  const {route}=stage
  const material=new MeshLambertMaterial({flatShading:true})
  const part=stage.shape('Verge furniture',new BoxGeometry(),material)
  const logs=stage.shape('Timber stacks',timber(),new MeshLambertMaterial({vertexColors:true}))
  const blocks=stage.shape('Jersey barriers',jersey(),material)
  const tire=stage.shape('Tire stacks',new TorusGeometry(.35,.13,4,9).rotateX(Math.PI/2),material)
  const forest=route.id==='rainyMudForest', winter=route.id==='snowyMountain'
  function fence(a: Anchor,b: Anchor) {
    const dx=b.x-a.x, dy=b.y-a.y, dz=b.z-a.z, len=Math.hypot(dx,dz)
    const mid={row:a.row,x:(a.x+b.x)/2,y:(a.y+b.y)/2,z:(a.z+b.z)/2,yaw:Math.atan2(dx,dz)}
    for (const h of [.66,1.16]) part(mid,0,h,0,.105,.145,Math.hypot(len,dy),
      a.row%2 ? 0x896448 : 0xa87a51,0,0,-Math.atan2(dy,len))
  }
  for (let j=0;j<36;j++) {
    const start=Math.floor(route.count*j/36)
    let apex=start
    for (let i=start;i<Math.floor(route.count*(j+1)/36);i++)
      if (Math.abs(route.curvature(i))>Math.abs(route.curvature(apex))) apex=i
    const side=route.curvature(apex)>0 ? -1 : 1
    const p=stage.anchor(apex,side*11.72)
    if (stage.clear(p,.81,outside)) {
      part(p,0,.9,0,.12,1.9,.12,steel)
      part(p,0,1.8,0,1.45,1.18,.09,white)
      for (const k of [-1,1]) part(p,0,1.8+k*.23,-.07,.75,.21,.04,red,0,k*side*.76)
    }
    const stack=stage.anchor(apex+2,side*11.76)
    if (stage.clear(stack,.63,outside)) for (let i=0;i<4;i++) tire(stack,0,.13+i*.25,0,1,1,1,0x25272c)
    const bale=stage.anchor(apex-2,side*12.56)
    if (stage.clear(bale,1.3,outside)) for (let i=0;i<2;i++) {
      part(bale,0,.32+.61*i,0,1.05,.61,2.2,0xc59948)
      for (const z of [-.69,.69]) part(bale,0,.32+.61*i,z,1.07,.63,.09,0x615342)
    }
    let last: Anchor | undefined
    for (let i=0;i<7;i++) {
      const a=stage.anchor(start+i,-side*(forest ? 13.5 : 12.37))
      if (forest) {
        if (i!==3 || !stage.clear(a,2.24,outside)) continue
        const next=stage.anchor(start+i+1,-side*13.5)
        const pitch=-Math.atan2(next.y-a.y,Math.hypot(next.x-a.x,next.z-a.z))
        for (let k=0;k<5;k++) {
          const x=k<3 ? (k-1)*.52 : (k-3.5)*.52
          logs(a,x,k<3 ? .16 : .60,0,.52,.52,3.92,0xffffff,0,0,pitch)
        }
      } else if (winter) {
        if (!stage.clear(a,1.35,outside)) continue
        blocks(a,0,.31,0,1,.91,2.36,0xb2b9bd)
        part(a,0,.795,0,.35,.08,2.34,i%2 ? red : white)
      } else {
        if (!stage.clear(a,1.26,outside)) { last=undefined; continue }
        part(a,0,.68,0,.17,1.55,.17,wood)
        if (last) fence(last,a)
        last=a
      }
    }
  }
}

export function worldLandmarks(stage: Scenery) {
  servicePark(stage)
  brakingBoards(stage)
  vergeFurniture(stage)
}
