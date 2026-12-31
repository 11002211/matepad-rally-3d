import {
  BoxGeometry, BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute,
  Matrix4, Quaternion, Vector3,
} from 'three'
import type { Track } from '../terrain/trackBuilder'

type District = Track['route']['id']
const steel=0x465263, slate=0x343e48, pine=0x684531, ivory=0xeae1c8, oxide=0xb14225
const snow=0xe4eff5, honey=0xffbe62, glass=0x355269, silver=0xc3c6bd

// Bake the components into one indexed, vertex-coloured prototype. No
// per-building node hierarchy, separate window materials or texture atlases.
export class Kit {
  private readonly position: number[]=[]
  private readonly normal: number[]=[]
  private readonly rgb: number[]=[]
  private readonly index: number[]=[]
  private readonly block=new BoxGeometry()
  private readonly matrix=new Matrix4()
  private readonly point=new Vector3()
  private readonly up=new Vector3(0,1,0)
  private readonly q=new Quaternion()
  private readonly tint=new Color()

  private part(g: BufferGeometry,x:number,y:number,z:number,hex:number,glow=1) {
    const start=this.position.length/3
    const pos=g.getAttribute('position'), n=g.getAttribute('normal')
    this.matrix.makeRotationFromQuaternion(this.q).setPosition(x,y,z)
    this.tint.setHex(hex)
    for (let i=0;i<pos.count;i++) {
      const v=this.point.fromBufferAttribute(pos,i).applyMatrix4(this.matrix)
      this.position.push(v.x,v.y,v.z)
      v.fromBufferAttribute(n,i).applyQuaternion(this.q)
      this.normal.push(v.x,v.y,v.z)
      // Dark eaves and recessed foundation courses, brighter sky-facing caps.
      const ao=(.89+.11*v.y)*glow
      this.rgb.push(this.tint.r*ao,this.tint.g*ao,this.tint.b*ao)
    }
    for (let i=0;i<g.index!.count;i++) this.index.push(start+g.index!.getX(i))
  }

  box(x:number,y:number,z:number,w:number,h:number,d:number,hex:number,roll=0,glow=1) {
    this.q.setFromAxisAngle(this.point.set(0,0,1),roll)
    this.brick(x,y,z,w,h,d,hex,glow)
  }

  private brick(x:number,y:number,z:number,w:number,h:number,d:number,hex:number,glow:number) {
    const v=this.block.getAttribute('position')
    for (let i=0;i<v.count;i++)
      v.setXYZ(i,Math.sign(v.getX(i))*w/2,Math.sign(v.getY(i))*h/2,Math.sign(v.getZ(i))*d/2)
    this.part(this.block,x,y,z,hex,glow)
  }

  beam(x:number,y:number,z:number,a:number,b:number,c:number,t:number,hex:number) {
    const axis=this.point.set(a-x,b-y,c-z)
    const h=axis.length()
    this.q.setFromUnitVectors(this.up,axis.normalize())
    this.brick((x+a)/2,(y+b)/2,(z+c)/2,t,h,t,hex,1)
  }

  drum(x:number,y:number,z:number,base:number,top:number,h:number,hex:number,sides=10) {
    const g=new CylinderGeometry(top,base,h,sides)
    this.q.setFromAxisAngle(this.up,sides===4 ? Math.PI/4 : 0)
    this.part(g,x,y,z,hex)
  }

  gable(y:number,w:number,h:number,d:number,hex:number) {
    const g=new CylinderGeometry(1,1,1,3).rotateX(-Math.PI/2)
    g.scale(w/Math.sqrt(3),h/1.5,d)
    this.q.identity()
    this.part(g,0,y+h/3,0,hex)
  }

  get vertexCount() { return this.position.length/3 }

  finish(name:string) {
    const g=new BufferGeometry()
    g.name='PC · '+name
    g.setAttribute('position',new Float32BufferAttribute(this.position,3))
    g.setAttribute('normal',new Float32BufferAttribute(this.normal,3))
    g.setAttribute('color',new Float32BufferAttribute(this.rgb,3))
    g.setIndex(this.index)
    g.computeBoundingBox()
    return g
  }
}

export function house(id: District,annex:boolean) {
  const k=new Kit()
  const alpine=id==='snowyMountain', rain=id==='rainyMudForest', mill=id==='mixedRally'
  const wall=rain ? 0x8a5742 : mill ? 0x956553 : alpine ? 0xd3c2ac : 0xe4b67d
  const roof=alpine ? snow : mill ? 0x566779 : rain ? 0x324940 : 0xb24d30
  const frame=alpine || rain ? pine : mill ? steel : 0x315654
  const h=annex ? 3.64 : 6.5, w=annex ? 6.5 : 8.3, d=annex ? 4.5 : 5.8
  const rise=w*(alpine ? .39 : rain ? .31 : mill ? .14 : .23)
  const slope=Math.atan2(rise,w/2)
  k.box(0,-2.6,0,w+.6,5.5,d+.6,0x786f64)
  k.box(0,h/2,0,w,h,d,wall)
  k.box(0,.31,0,w+.23,.39,d+.24,0x948879)
  if (!annex) k.box(0,3.14,0,w+.22,.26,d+.24,frame)
  // Solid triangular gable with matching end trim and paired pitched roof.
  k.gable(h,w,rise,d,wall)
  for (const s of [-1,1]) {
    const len=(w/2+.58)/Math.cos(slope)
    const centerX=s*(w/4+.29), y=h+rise/2-.29*Math.tan(slope)
    k.box(centerX,y,0,len,.28,d+1.12,frame,-s*slope)
    k.box(centerX,y+.19,0,len+.07,alpine ? .32 : .16,d+1.17,roof,-s*slope)
    for (const sign of [-1,1]) {
      k.box(s*w/2,h*.5,sign*d/2,.22,h,.21,frame)
      k.box(s*(w/2+.03),h-1.59,sign*d*.23,.12,1.37,1.09,glass)
    }
    for (let j=0;j<(annex ? 1 : 2);j++) {
      const x=s*w*.309, y=1.78+3.02*j
      k.box(x,y,d/2+.06,1.44,1.72,.2,frame)
      k.box(x,y,d/2+.18,1.23,1.48,.05,j || rain ? honey : glass,0,j || rain ? 1.9 : 1)
      k.box(x,y,d/2+.23,.095,1.54,.08,frame)
      k.box(x,y+.18,d/2+.23,1.34,.093,.08,frame)
      k.box(x,y-.86,d/2+.17,1.68,.13,.46,ivory)
    }
  }
  k.box(0,1.37,d/2+.07,1.45,2.49,.17,frame)
  k.box(0,2.76,d/2+.17,1.82,.19,.49,ivory)
  k.box(0,h+rise+.18,0,.31,.32,d+1.28,roof)
  k.box(w*.26,h+rise*.65,-d*.27,.74,rise+.96,.78,0x895043)
  k.box(w*.26,h+rise*1.15+.48,-d*.27,.89,.16,.91,slate)
  if (!annex && (alpine || rain)) {
    k.box(0,3.16,d/2+.52,w,.24,1.09,pine)
    k.box(0,4.1,d/2+1,w,.13,.16,pine)
    for (let j=-7;j<=7;j++) k.box(j*.55,3.65,d/2+1,.18,.94,.12,pine)
  } else if (mill) {
    for (let j=0;j<7;j++) k.box(0,.44+j*.325,d/2+.17,1.29,.29,.062,0x778490)
  }
  return k.finish(annex ? 'Gatehouse' : 'Lodge')
}

export function landmark(id: District) {
  const k=new Kit()
  const watch=id==='rainyMudForest', mill=id==='mixedRally', alpine=id==='snowyMountain'
  const frame=mill ? steel : pine
  k.box(0,-2.58,0,6,5.54,6,0x706e69)
  if (watch || mill) {
    // Splayed trestle with alternating diagonal braces on all four faces.
    for (const x of [-1,1]) for (const z of [-1,1]) {
      k.beam(x*2.62,0,z*2.62,x*1.91,12,z*1.91,.37,frame)
      for (let i=0;i<3;i++) {
        const a=2.62-.237*i, b=a-.237, y=4*i+.12
        k.beam(x*a,y,z*a,-x*b,y+4,z*b,.15,frame)
        k.beam(x*a,y,z*a,x*b,y+4,-z*b,.15,frame)
      }
    }
    k.box(0,12,0,6.34,.48,6.34,frame)
    if (mill) {
      k.drum(0,13,0,1.1,3.11,1.81,steel,14)
      k.drum(0,16.12,0,3.12,3.12,4.58,oxide,14)
      k.drum(0,16.38,0,3.15,3.15,1.32,ivory,14)
      k.drum(0,19.09,0,3.37,.38,1.47,silver,14)
      k.drum(0,19.99,0,.42,.42,.52,slate)
    } else {
      k.box(0,13.02,0,4.82,1.76,4.82,0x9a6440)
      k.box(0,14.51,0,4.76,1.48,4.76,honey,0,2.15)
      for (const s of [-1,1]) for (let i=-2;i<=2;i++) {
        k.box(i*1.2,14.54,s*2.39,.15,1.72,.15,frame)
        if (Math.abs(i)<2) k.box(s*2.39,14.54,i*1.2,.15,1.72,.15,frame)
      }
      k.drum(0,16.37,0,4.75,.32,2.46,0x395744,4)
      k.drum(0,18.44,0,.076,.043,3,silver,6)
    }
  } else {
    const wall=alpine ? ivory : 0xd9ae76, roof=alpine ? 0x455970 : oxide
    k.box(0,6,0,4.87,12,4.87,wall)
    for (const y of [1.53,8.39,11.86,15.98]) k.box(0,y,0,5.28,.37,5.28,ivory)
    for (const s of [-1,1]) {
      k.box(0,9.95,s*2.44,.72,1.93,.11,slate)
      k.box(s*2.44,9.95,0,.11,1.93,.72,slate)
      for (const a of [-1,1]) k.box(s*2,14,a*2,.84,4,.84,wall)
    }
    k.drum(0,14.24,0,.92,.53,1.67,0xb58238)
    k.drum(0,15.46,0,.14,.14,1.19,steel)
    const h=alpine ? 8.16 : 4.29
    k.drum(0,16.15+h/2,0,4.16,.1,h,roof,4)
    k.drum(0,16.58+h,0,.08,.08,1.45,0xd7af61,6)
  }
  return k.finish(watch ? 'Fire lookout' : mill ? 'Water tower' : 'Belfry')
}

// Roadside television camera on a braced platform with a matte hood,
// viewfinder, amber safety rail and striped concrete crash apron.
export function cameraPlatform() {
  const k=new Kit()
  k.box(0,-1.56,0,2.53,3.47,2.52,0x878783)
  for (const s of [-1,1]) {
    for (const t of [-1,1]) k.box(s,1.21,t,.13,2.28,.13,steel)
    k.beam(-1,.26,s,1,2.28,s,.09,silver)
    k.beam(s,.26,-1,s,2.28,1,.09,silver)
    k.box(s*1.18,2.89,-1.16,.08,1.2,.08,oxide)
    k.box(s*1.18,2.89,1.16,.08,1.2,.08,oxide)
    k.box(s*1.18,3.48,0,.08,.08,2.41,0xff9b21)
  }
  k.box(0,2.3,0,2.57,.17,2.58,steel)
  k.box(0,3.48,-1.16,2.38,.08,.08,0xff9b21)
  k.box(0,2.43,1.27,2.6,.27,.11,0xf4a224)
  for (let i=-3;i<=3;i++) k.box(i*.38,2.43,1.33,.19,.32,.02,slate,.61)
  for (let i=0;i<3;i++) k.beam(.52*Math.sin(i*2.094),2.36,.52*Math.cos(i*2.094),0,3.55,0,.09,steel)
  k.drum(0,3.58,0,.23,.23,.19,slate,8)
  k.box(0,3.86,0,.44,.47,.96,ivory)
  k.box(0,3.83,.63,.47,.37,.51,slate)
  k.box(0,3.86,.91,.55,.45,.19,steel)
  k.box(0,3.86,1.01,.39,.33,.035,glass)
  k.box(0,4.14,.08,.17,.12,.13,0xff3519,0,2.5)
  return k.finish('Broadcast camera')
}
