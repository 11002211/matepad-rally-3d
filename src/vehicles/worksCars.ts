import { Mesh, MeshPhysicalMaterial, MeshStandardMaterial, type Group } from 'three'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { panels } from './specialStages'

type P=[number,number,number]
const obsidian=0x11161f, rubber=0x222832, silver=0xb8c4cb
const cars={
  veloce:{base:0xff3620,accent:0x180e18,roof:1.22,width:.973,belt:.819,
    back:-1.61,top:-.72,rake:.092,screen:1.095,lip:.115},
  arrow:{base:0x2dd1ab,accent:0xfcf1ba,roof:1.53,width:.942,belt:.952,
    back:-2.03,top:-1.62,rake:.24,screen:1.16,lip:.176},
  nord:{base:0x3452ae,accent:0xffeb38,roof:1.428,width:.91,belt:.914,
    back:-2.10,top:-1.71,rake:.16,screen:1.01,lip:.158},
}

// Loft the sills, haunches and deck across a set of wheel-relative cuts.
// The glasshouse is a second curved shell with integral mullions.
export function worksCar(source:Group,id:keyof typeof cars) {
  const root=source.clone(), shell=root.getObjectByName('chassis') as Group
  shell.clear()
  const race=id==='veloce', sprint=id==='arrow'
  const {base,accent,roof,width,belt,back,top,rake,screen,lip}=cars[id]
  const coat=panels(shell,'Works paint',new MeshPhysicalMaterial({
    roughness:.246,metalness:.46,clearcoat:1,clearcoatRoughness:.098,
  }))
  const trim=panels(shell,'Carbon trim',new MeshStandardMaterial({metalness:.23,roughness:.44}))
  const windows=panels(shell,'Cabin glass',new MeshPhysicalMaterial({
    metalness:.38,roughness:.089,clearcoat:1,clearcoatRoughness:.04,envMapIntensity:1.21,
  }))
  const leds=panels(shell,'Lamp inserts',new MeshStandardMaterial({roughness:.22,metalness:.34}))
  const hubs=[root.getObjectByName('FL')!,root.getObjectByName('RL')!]
  const end=2.16
  const cuts=Array.from({length:59},(_,i)=>end*(i/29-1))
  for (const hub of hubs) for(let i=0;i<=22;i++) {
    const radius=hub.userData.radius+.112
    const z=hub.position.z+radius*Math.cos(Math.PI*i/22)
    cuts.push(z)
    if (!i || i===22) cuts.push(z+(i ? -.022 : .022))
  }
  cuts.sort((a,b)=>a-b)
  const deck=(z:number)=>belt-Math.max(0,(z-screen)/(end-screen))**1.7*(race ? .203 : .127)
  function skin(z:number,side:number) {
    let arch=lip, flare=0
    for (const hub of hubs) {
      const d=Math.abs(z-hub.position.z), r=hub.userData.radius+.112
      if (d<=r+.00001) arch=Math.max(arch,hub.position.y+Math.sqrt(Math.max(0,r*r-d*d)))
      flare+=.058*Math.exp(-d*d/.26)
    }
    const w=width-.036+flare-.086*Math.max(0,Math.abs(z)-1.79)**2*6
    const h=deck(z), rim=Math.max(arch+.031,h-.078+flare*.6)
    const pt=(x:number,y:number):P=>[side*x,y,z]
    const flank=(t:number)=>pt(w+.017*Math.sin(t*Math.PI),arch+(rim-arch)*t)
    const sweep=.09*Math.tanh(-z*3.1)
    return [pt(0,h+.023),pt(.09,h+.022),pt(.132,h+.021),pt(.52,h+.009),
      pt(.761,h),pt(w-.061,h-.007),pt(w-.019,rim+.032),pt(w,rim),
      flank(.78),flank(.48+sweep),flank(.38+sweep),flank(.16),flank(.06),flank(0),pt(w-.13,arch)]
  }

  for (const side of [-1,1]) {
    for (let i=1;i<cuts.length;i++) {
      const z=cuts[i]!, last=cuts[i-1]!
      if (z-last<.00001) continue
      const a=skin(last,side), b=skin(z,side)
      for (let j=0;j<a.length-1;j++) {
        const mat=j>=12 ? trim : coat
        const hex=j>=12 ? obsidian : j===9||j===1 ? accent : j===11 ? rubber : base
        mat.face(a[j]!,b[j]!,b[j+1]!,a[j+1]!,hex)
      }
    }
    const cabin=(t:number,front:boolean,v:number):P=>{
      const end=front ? screen : back, peak=front ? rake : top
      const h=belt+(roof-belt)*t
      const r=.784-(race ? .166 : .116)*t+.028*Math.sin(t*Math.PI)
      return [side*r*v,h+.046*t*(1-v*v),end+(peak-end)*t+(front ? 1 : -1)*.064*(1-v*v)]
    }
    for (let j=0;j<8;j++) {
      const a=j/8, b=a+.125
      for (const front of [true,false]) for (let i=0;i<10;i++) {
        const u=i/10,v=(i+1)/10
        const frame=i===9
        const mat=frame ? coat : windows
        mat.face(cabin(a,front,u),cabin(a,front,v),cabin(b,front,v),cabin(b,front,u),
          frame ? base : front ? 0x35506a : 0x122338)
      }
      const door=(h:number,t:number):P=>{
        const p=cabin(h,false,1), q=cabin(h,true,1)
        return [p[0],p[1],p[2]+(q[2]-p[2])*t]
      }
      for (let i=0;i<26;i++) {
        const u=i/26,v=(i+1)/26
        const pillar=i===0||i===25||i===(race ? 11 : 14)||(race && i<8)
        const mat=pillar ? coat : windows
        mat.face(door(a,u),door(a,v),door(b,v),door(b,u),pillar ? base : 0x1c3343)
      }
      const roofAt=(u:number,t:number):P=>{
        const p=cabin(1,false,u),q=cabin(1,true,u)
        return [p[0],p[1]+.032*Math.sin(t*Math.PI),p[2]+(q[2]-p[2])*t]
      }
      for (let i=0;i<10;i++) {
        const u=i/10,v=(i+1)/10
        coat.face(roofAt(a,u),roofAt(b,u),roofAt(b,v),roofAt(a,v),sprint ? obsidian : base)
      }
    }
    trim.box(side*.855,belt+.051,rake+.19,.23,.057,.055,obsidian)
    coat.box(side*.995,belt+.09,rake+.19,.177,.099,.124,accent)
    trim.box(side*(width-.05),lip+.035,0,.105,.109,1.59,rubber)
    trim.box(side*(width-.013),belt-.103,-.22,.047,.035,.187,rubber)
    // Twin tailpipes and the vertical diffusers are connected to the valance.
    for (let j=0;j<2;j++) {
      trim.box(side*(.48+j*.113),lip+.12,-2.175,.099,.065,.126,silver)
      trim.box(side*(.48+j*.113),lip+.12,-2.239,.081,.048,.008,obsidian)
    }
    if (race) trim.box(side*.47,belt+.108,-1.987,.055,.245,.105,rubber,-.17)
    if (id==='nord') trim.box(side*.51,roof-.045,-1.74,.101,.138,.209,obsidian)
    if (id==='nord') trim.box(side*.59,roof+.046,-.74,.046,.065,1.53,silver)
    for(let i=0;i<5;i++) {
      const z=1.24+i*.084
      trim.box(side*.43,deck(z)+.023,z,.27,.032,.052,obsidian,.14)
    }
  }
  for (const sign of [-1,1]) {
    const h=deck(sign*end), w=width-.098
    coat.box(0,(lip+h)/2,sign*2.118,w*2,h-lip,.09,base)
    trim.box(0,lip+.041,sign*2.128,2*w+.104,.083,.21,obsidian)
    trim.box(0,h-.129,sign*2.166,2*w-.04,.172,.024,rubber)
    trim.box(0,lip+.179,sign*2.166,.76,.167,.024,rubber)
    for (let i=-6;i<=6;i++) trim.box(i*.054,lip+.18,sign*2.185,.012,.144,.016,0x525766)
    for(const side of [-1,1]) for(let i=0;i<3;i++)
      leds.box(side*.599,h-.081-i*.043,sign*2.18,.325,.023,.016,sign===1 ? 0xe8ffff : 0xf92a0b)
  }
  trim.box(0,lip+.04,0,1.37,.09,4.28,obsidian)
  // Rear rubbing strip, recessed valance, diffuser blades and hazard
  // reflectors. Keep the optical faces distinct from the folded panels.
  const waist=.58*belt
  trim.box(0,waist,-2.171,1.61,.055,.033,0x2e343d)
  coat.box(0,waist+.048,-2.184,1.56,.031,.043,base)
  trim.box(0,waist+.014,-2.201,.479,.154,.036,obsidian)
  trim.box(0,waist+.014,-2.224,.432,.116,.012,0x879292)
  for(let k=-1;k<=1;k++) trim.box(k*.092,waist+.014,-2.232,.064,.078,.013,obsidian)
  for(let j=-2;j<=2;j++) trim.box(j*.125,lip+.019,-2.173,.018,.112,.218,0x34383b)
  for(const side of [-1,1]) {
    trim.box(side*.668,lip+.183,-2.17,.206,.155,.036,obsidian)
    leds.box(side*.666,lip+.221,-2.193,.155,.028,.016,0xf73006)
    trim.box(side*.535,lip+.295,-2.171,.265,.032,.051,accent)
    trim.box(side*.434,waist+.16,-2.15,.14,.05,.029,silver)
    if (sprint) trim.box(side*.519,roof-.012,-1.641,.096,.103,.199,obsidian)
  }
  for (let i=-1;i<=1;i++) coat.box(i*.042,belt-.108,-2.184,.023,.066,.021,accent)
  const y=race ? belt+.237 : roof+.029, z=race ? -2.016 : sprint ? -1.775 : -1.825
  trim.box(0,y,z,sprint ? 1.49 : 1.86,.048,.308,obsidian,-.12)
  coat.box(0,y+.027,z-.13,sprint ? 1.48 : 1.86,.036,.049,accent)
  if (sprint) {
    trim.box(0,roof+.061,-.109,.524,.083,.33,obsidian)
    for (let j=-2;j<=2;j++) leds.box(.151*j,.486,2.218,.125,.113,.064,0xffedb5)
  }
  coat.finish()
  windows.finish()
  trim.finish()
  leds.finish()
  for (const child of shell.children) {
    if (!(child instanceof Mesh)) continue
    const g=child.geometry
    if (child.name==='Works paint'||child.name==='Cabin glass') {
      g.deleteAttribute('normal')
      child.geometry=mergeVertices(g,.00001)
      child.geometry.computeVertexNormals()
      g.dispose()
    }
  }
  return root
}
