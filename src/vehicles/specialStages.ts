import {
  BoxGeometry, BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Mesh, MeshPhysicalMaterial,
  MeshStandardMaterial, type Group,
} from 'three'

// Bespoke body panels, in the same +Z-forward metre frame as the donor hubs.
// Batch by finish. A driving catalog clone still owns all writable positions.
type Point = [number,number,number]
export function panels(body: Group, name: string, material: MeshStandardMaterial) {
  const positions:number[]=[], colors:number[]=[]
  const color=new Color()
  function face(a:Point,b:Point,c:Point,d:Point,hex:number) {
    color.setHex(hex)
    positions.push(...a,...b,...c,...a,...c,...d)
    for (let j=0;j<6;j++) colors.push(color.r,color.g,color.b)
  }
  function box(x:number,y:number,z:number,w:number,h:number,l:number,hex:number,tilt=0) {
    // A four-corner fascia bridges the dent while the lamps travel through
    // it. Subdivide wide panels and matching trim in the same crush field.
    if (w>.23 && l<.55) {
      const grid=new BoxGeometry(w,h,l,Math.ceil(w/.113),Math.ceil(h/.103),Math.ceil(l/.15))
      grid.rotateX(tilt).translate(x,y,z)
      const p=grid.getAttribute('position'), idx=grid.index!
      color.setHex(hex)
      for (let i=0;i<idx.count;i++) {
        const j=idx.getX(i)
        positions.push(p.getX(j),p.getY(j),p.getZ(j))
        colors.push(color.r,color.g,color.b)
      }
      grid.dispose()
      return
    }
    const corners:Point[]=[]
    for (let i=0;i<8;i++) {
      const v=i&2 ? h/2 : -h/2, f=i&4 ? l/2 : -l/2
      corners.push([x+(i&1 ? w/2 : -w/2),y+v*Math.cos(tilt)-f*Math.sin(tilt),
        z+f*Math.cos(tilt)+v*Math.sin(tilt)])
    }
    for (const [a,b,c,d] of [[0,2,3,1],[4,5,7,6],[0,4,6,2],[1,3,7,5],[0,1,5,4],[2,6,7,3]])
      face(corners[a!]!,corners[b!]!,corners[c!]!,corners[d!]!,hex)
  }
  function finish() {
    const geometry=new BufferGeometry()
    geometry.setAttribute('position',new Float32BufferAttribute(positions,3))
    geometry.setAttribute('color',new Float32BufferAttribute(colors,3))
    geometry.computeVertexNormals()
    material.side=DoubleSide
    material.vertexColors=true
    material.name=name
    const mesh=new Mesh(geometry,material)
    mesh.name=name
    mesh.castShadow=mesh.receiveShadow=true
    body.add(mesh)
  }
  return {face,box,finish}
}

export function specialStage(source:Group,raid:boolean) {
  const root=source.clone()
  const body=root.getObjectByName('chassis') as Group
  body.clear()
  const paint=panels(body,'Competition paint',new MeshPhysicalMaterial({
    metalness:.48,roughness:.265,clearcoat:.93,clearcoatRoughness:.1,
  }))
  const carbon=panels(body,'Graphite trim',new MeshStandardMaterial({metalness:.28,roughness:.52}))
  const glass=panels(body,'Polar glass',new MeshPhysicalMaterial({
    metalness:.43,roughness:.095,clearcoat:.87,clearcoatRoughness:.06,
  }))
  const lights=panels(body,'LED lights',new MeshStandardMaterial({
    roughness:.2,metalness:.35,emissive:0x260908,
  }))
  const base=raid ? 0xf2e1bb : 0x08779b, stripe=raid ? 0xe85422 : 0xffb326
  const black=0x151c24, grey=0x3c464e, ice=0xb6efff, red=0xff1706
  const width=raid ? 1.035 : .968, sill=raid ? .31 : .146
  const belt=raid ? 1.115 : .88, roof=raid ? 1.865 : 1.308
  const hubs=[root.getObjectByName('RL')!,root.getObjectByName('FL')!]
  const half=raid ? .79 : .655
  const cabStart=raid ? -1.19 : -1.48, cabEnd=raid ? .89 : 1.06
  const rear=raid ? -.96 : -.72, front=raid ? .47 : .19
  const flank=width-.098
  const arch=(z:number)=>{
    let y=sill
    for (const hub of hubs) {
      const radius=hub.userData.radius+.106, dz=z-hub.position.z
      if (Math.abs(dz)<radius) y=Math.max(y,hub.position.y+Math.sqrt(radius*radius-dz*dz))
    }
    return y
  }
  const stations=[-2.18,-2.05,cabStart,-.56,-.23,.18,cabEnd,1.91,2.18]
  for (const hub of hubs) {
    // Separate the arch spring points from the rocker. This keeps the
    // lower door skin continuous even on tires with dissimilar radii.
    const cut=hub.userData.radius+.126
    stations.push(hub.position.z-cut,hub.position.z+cut)
    for (let i=0;i<=24;i++) {
      const z=hub.position.z+Math.cos(i*Math.PI/24)*(hub.userData.radius+.106)
      stations.push(z)
    }
  }
  stations.sort((a,b)=>a-b)
  // Top surfaces and accent stripes share exact panel seams and normals.
  function section(z:number,side:number) {
    const nose=Math.max(0,(z-cabEnd)/(2.18-cabEnd))
    const taper=Math.max(0,Math.abs(z)-1.88)
    const out=width-taper*.26
    const y=belt-nose*(raid ? .087 : .224)-Math.max(0,-z-1.83)*.105
    const low=arch(z)
    const shoulder=Math.max(y-.063,low+.035)
    const point=(x:number,h:number):Point=>[side*x,h,z]
    const crease=Math.max(low,shoulder-.075)
    const rise=Math.max(0,Math.min(1,(.52-z)/1.21))
    const seam=(t:number)=>point(out+.021*t,low+t*(crease-low))
    return [point(0,y),point(.13,y),point(.17,y),point(flank-taper*.29,y),
      point(out,shoulder),point(out+.021,crease),
      seam(.32+.46*rise),seam(.28+.46*rise),seam(.14+.36*rise),
      point(out,low),point(out-.095,low-.014)]
  }
  for (const side of [-1,1]) {
    for (let i=1;i<stations.length;i++) {
      const a=section(stations[i-1]!,side), b=section(stations[i]!,side)
      if (stations[i]!-stations[i-1]!<.00001) continue
      const palette=[black,stripe,base,base,raid ? stripe : base,base,
        raid ? black : 0xf3f3db,stripe,raid ? 0x384250 : 0x063449,black]
      for (let j=0;j<palette.length;j++) {
        const mat=j===9 ? carbon : paint
        mat.face(a[j]!,b[j]!,b[j+1]!,a[j+1]!,palette[j]!)
      }
    }
    const panel=(x:number,y:number,z:number):Point=>[side*x,y,z]
    const a=panel(flank,belt,cabStart), b=panel(half,roof,rear)
    const c=panel(half,roof,front), d=panel(flank,belt,cabEnd)
    const e=panel(flank,belt,rear+.19), f=panel(half,roof,rear+.19)
    const g=panel(flank,belt,rear+.27), h=panel(half,roof,rear+.27)
    paint.face(a,b,f,e,raid ? black : base)
    carbon.face(e,f,h,g,black)
    glass.face(g,h,c,d,0x254055)
    paint.face(b,c,[0,roof+.036,front],[0,roof+.036,rear],raid ? black : base)
    // Slim A-pillars track the windscreen rake.
    paint.face(c,d,panel(flank-.065,belt,cabEnd),panel(half-.058,roof,front),base)
    carbon.box(side*(width-.014),sill+.027,raid ? .09 : -.12,.12,.108,raid ? 1.52 : 1.78,black)
    paint.box(side*(width+.04),sill+.073,raid ? .09 : -.12,.028,.019,1.48,stripe)
    paint.box(side*(width+.056),belt+.105,front+.12,.19,.088,.13,stripe)
    carbon.box(side*(width-.066),belt+.065,front+.12,.15,.061,.061,grey)
    carbon.box(side*(width+.022),belt-.103,-.25,.033,.035,.18,black)
  }
  glass.face([-half+.058,roof,front],[half-.058,roof,front],
    [flank-.065,belt,cabEnd],[-flank+.065,belt,cabEnd],0x213749)
  glass.face([-half,roof,rear],[half,roof,rear],[flank,belt,cabStart],[-flank,belt,cabStart],0x142637)

  for (const end of [-1,1]) {
    const top=section(end*2.18,1)[0]![1], w=width-.076
    const lip=raid ? .19 : .113
    paint.box(0,(top+sill)/2,2.137*end,w*2,top-sill,.094,base)
    carbon.box(0,sill+.035,end*2.107,w*2+.088,lip,.19,black)
    carbon.box(0,top-.14,2.188*end,2*w,.186,.016,black)
    for (const side of [-1,1]) {
      for (let j=0;j<(raid ? 3 : 2);j++)
        lights.box(side*(w-.221),top-.095-j*.048,end*2.202,.354,.027,.022,end<0 ? red : ice)
      paint.box(side*.54,sill+.084,end*2.204,.185,.045,.024,stripe)
    }
    for (let j=-5;j<=5;j++) carbon.box(j*.078,top-.139,end*2.201,.016,.137,.018,grey)
    if (end<0) {
      carbon.box(0,sill+.188,-2.19,1.42,.144,.033,black)
      for (let j=-1;j<=1;j++) {
        carbon.box(0,sill+.188+j*.039,-2.211,1.33,.014,.024,grey)
        paint.box(j*.066,sill+.188,-2.233,.04,.104,.015,stripe)
      }
      for (const sign of [-1,1]) {
        carbon.box(sign*.79,sill+.183,-2.18,.094,.146,.066,black)
        lights.box(sign*.79,sill+.19,-2.216,.05,.073,.016,red)
      }
      lights.box(0,top-.058,-2.201,1.13,.018,.019,red)
      for (let j=-3;j<=3;j++) carbon.box(j*.16,sill,-2.055,.026,.12,.31,grey)
    }
  }
  carbon.box(0,sill+.05,0,1.19,.16,4.25,black)
  if (raid) {
    for (const side of [-1,1]) {
      carbon.box(side*.635,roof+.065,-.25,.058,.105,1.54,grey)
      carbon.box(side*.68,belt+.12,-1.68,.087,.212,.86,black)
    }
    for (let j=0;j<6;j++) carbon.box(0,roof+.119,.36-j*.228,1.34,.05,.072,black)
    carbon.box(0,roof+.184,.392,1.08,.13,.12,black)
    for (let j=-5;j<=5;j++) lights.box(.09*j,roof+.184,.46,.069,.055,.016,ice)
    carbon.box(0,belt+.098,-1.73,1.2,.24,.64,grey)
    for (const x of [-.38,.38]) paint.box(x,belt+.23,-1.73,.078,.032,.66,stripe)
  } else {
    for (const sign of [-1,1]) {
      carbon.box(.54*sign,1.005,-1.955,.049,.39,.153,black,-.29)
      paint.box(.923*sign,1.188,-2.005,.038,.179,.384,stripe)
      for (let i=0;i<4;i++) {
        carbon.box(.425*sign,.818-i*.021,1.39+i*.105,.28,.034,.071,black,.19)
      }
    }
    carbon.box(0,1.171,-2.004,1.846,.052,.266,black,-.105)
    paint.box(0,1.209,-2.128,1.84,.032,.041,stripe)
    carbon.box(0,roof+.061,-.19,.46,.083,.35,black)
  }
  paint.finish()
  glass.finish()
  lights.finish()
  carbon.finish()
  return root
}
