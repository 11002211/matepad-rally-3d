import {
  BufferGeometry, CanvasTexture, DoubleSide, Float32BufferAttribute, InstancedMesh,
  MeshLambertMaterial, SRGBColorSpace, type Group,
} from 'three'
import type { Route } from '../terrain/route'
import { foliageMaterial } from './environmentProps'

// Draw the branching hierarchy only at stage load. Perforated overlapping
// crowns preserve individual leaf and needle silhouettes out to the fog.
function canopy(conifer:boolean,snow:boolean,bush:boolean,variant:number) {
  const image=document.createElement('canvas')
  image.width=image.height=768
  const ctx=image.getContext('2d')!
  let seed=61427+variant*173
  const rand=()=> (seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296
  const bark='#67432d'
  function branch(x:number,y:number,u:number,v:number,w:number,tint:string) {
    ctx.beginPath()
    ctx.moveTo(x,y)
    ctx.lineTo(u,v)
    ctx.lineWidth=w
    ctx.strokeStyle=tint
    ctx.stroke()
  }
  ctx.lineCap='round'
  const cx=384
  if (!bush) {
    for (let j=0;j<13;j++) {
      branch(cx,766-j*45,cx,721-j*45,24-j*1.6,bark)
      branch(cx-6+j*.4,766-j*45,cx-6+j*.4,721-j*45,4-j*.28,'#926f49')
    }
  }
  if (conifer) {
    const shades=snow ? ['#334a47','#567261','#829c8d','#bdcfcf','#f6fcff'] :
      ['#142e29','#254534','#306444','#587d40','#90ab5c']
    for (let row=0;row<38;row++) {
      const h=619-row*15.65
      for (const side of [-1,1]) {
        const length=side*(.72+rand()*.31)*(341-row*8.33)
        const rise=24+rand()*67
        branch(cx,h,cx+length,h+rise,4,bark)
        for(let j=0;j<23;j++) {
          const f=j/23, x=cx+length*f,y=h+rise*f+Math.sin(f*3)*8
          const l=(1-f*.37)*(.53+rand()*.55)*(70-row*.97)
          const slope=(rand()-.42)*1.85+f*.3
          const k=Math.floor(rand()*2)
          for(let t=0;t<14;t++) {
            const g=t/14
            const px=x+side*l*g,py=y+slope*l*g
            const r=(1-g)*23+6
            branch(px-side*5,py,px+side*12,py+rand()*r,3,shades[k]!)
            branch(px-side*4,py-2,px+side*13,py-r*rand(),4,shades[k+2]!)
            if (snow || rand()<.22) branch(px,py-6,px+side*10,py-10,3+rand()*4,shades[4]!)
          }
        }
      }
    }
    branch(cx,121,cx,28,7,shades[2]!)
    for (let j=0;j<78;j++) branch(cx,40+j,cx+(rand()-.5)*j,25+j,4,shades[3]!)
  } else {
    const tones=snow ? ['#426264','#809392','#99aab3','#d1e1ed','#f5faff'] :
      variant ? ['#29370f','#586421','#798630','#a4af43','#caca60'] :
      ['#1c3418','#374f18','#567a28','#88a63e','#bbcf66']
    const clusters:number[][]=[]
    function fork(x:number,y:number,angle:number,l:number,n:number) {
      const u=x+l*Math.sin(angle),v=y-l*Math.cos(angle)
      branch(x,y,u,v,1+n*n*.58,bark)
      if (n<3) clusters.push([u,v,34+rand()*44])
      if (!n) return
      fork(u,v,angle-.28-rand()*.44,l*.66,n-1)
      fork(u,v,angle+.28+rand()*.44,l*.66,n-1)
      if (n>3) fork(u,v,angle+rand()*.32-.16,l*.73,n-1)
    }
    for (let k=-2;k<=2;k++) fork(cx,bush ? 691 : 529,k*.448,(bush ? 198 : 152)-Math.abs(k)*17,5)
    clusters.sort((a,b)=>b[1]!-a[1]!)
    for(const [u,v,r] of clusters) {
      for (let j=0;j<104;j++) {
        const a=rand()*6.283, d=r!*Math.sqrt(rand())
        const x=u!+Math.sin(a)*d, y=v!+Math.cos(a)*d*.8
        if (x<18||x>750||y<17) continue
        const t=Math.min(4,Math.floor(1.98+1.28*(v!-y)/r!+rand()*1.57))
        ctx.fillStyle=tones[t]!
        ctx.beginPath()
        ctx.ellipse(x,y,3+rand()*7,2+rand()*4,a,0,6.284)
        ctx.fill()
      }
    }
  }
  const map=new CanvasTexture(image)
  map.colorSpace=SRGBColorSpace
  map.anisotropy=2
  return map
}

function crown(conifer:boolean,bush:boolean) {
  const pos:number[]=[], uv:number[]=[], flex:number[]=[], color:number[]=[], normals:number[]=[]
  const indices:number[]=[]
  const height=bush ? 1.75 : conifer ? 14.6 : 11.8
  const width=bush ? 2.81 : conifer ? 6.45 : 9.18
  // Radial sections with a bowed profile. Outward normals keep one flank
  // in shade as the view rotates around a tree.
  for (let k=0;k<3;k++) {
    const a=k*Math.PI/3
    const s=Math.sin(a), c=Math.cos(a)
    for (let i=0;i<=4;i++) for (let j=0;j<=4;j++) {
      const u=j/4, v=i/4, x=(u-.5)*width, y=height*v
      const curve=x*x/width*.37
      const b=pos.length/3
      pos.push(c*x+s*curve,y-(bush ? .19 : .64),-s*x+c*curve)
      uv.push(k===1 ? 1-u : u,v)
      normals.push(c*(u-.5)*1.2+s*.15,.44+v*.53,-s*(u-.5)*1.2+c*.15)
      const tint=.54+.46*v
      color.push(tint,tint,tint)
      flex.push(v*v*(conifer ? .009 : .017))
      if (i<4 && j<4) indices.push(b,b+1,b+5,b+5,b+1,b+6)
    }
  }
  const g=new BufferGeometry()
  g.setAttribute('position',new Float32BufferAttribute(pos,3))
  g.setAttribute('normal',new Float32BufferAttribute(normals,3))
  g.setAttribute('uv',new Float32BufferAttribute(uv,2))
  g.setAttribute('color',new Float32BufferAttribute(color,3))
  g.setAttribute('pigment',new Float32BufferAttribute(new Float32Array(pos.length).fill(1),3))
  g.setAttribute('flex',new Float32BufferAttribute(flex,1))
  g.setIndex(indices)
  return g
}

export function woodland(group:Group,route:Route) {
  const snow=route.id==='snowyMountain', pine=snow||route.id==='rainyMudForest'
  const materials:MeshLambertMaterial[]=[]
  const shapes=[crown(pine,false),crown(false,true)]
  const probe=document.createElement('canvas').getContext('2d')
  if (!probe?.ellipse) return
  let index=0
  for (const mesh of group.children) {
    if (!(mesh instanceof InstancedMesh)) continue
    const bush=mesh.name==='Shrub'
    if (!bush && mesh.name!=='Deciduous' && mesh.name!=='Conifer') continue
    const variant=bush ? 2 : index++%2
    if (!materials[variant]) {
      const m=foliageMaterial(group)
      const map=canopy(!bush && pine,snow,bush,variant)
      m.map=map
      m.side=DoubleSide
      m.flatShading=false
      m.alphaTest=.39
      m.emissive.setHex(snow ? 0x3e5057 : 0x152109)
      m.emissiveMap=map
      m.addEventListener('dispose',()=>map.dispose())
      materials[variant]=m
    }
    mesh.geometry=shapes[bush ? 1 : 0]!
    mesh.material=materials[variant]!
    mesh.boundingSphere=null
  }
}
