import { BufferGeometry, Color, Float32BufferAttribute, Vector3 } from 'three'

type Point = Vector3
const point = (x: number,y: number,z: number) => new Vector3(x,y,z)
export type Species = 'Conifer' | 'Deciduous' | 'Shrub' | 'Grass'
const caps = {Conifer:100, Deciduous:130, Shrub:36, Grass:12}

// Emit a single triangle stream per species. Each part contributes neutral
// ambient occlusion, separate linear pigment and a stiffness mask.
export function floraModel(species: Species, snow=false, dry=false) {
  const positions: number[] = [], colors: number[] = [], pigments: number[] = [], flex: number[] = []
  const pigment = new Color()
  let low=0, span=1, bend=0
  function finish(hex: number, bottom: number, top: number, sway: number) {
    pigment.setHex(hex)
    low=bottom
    span=top-bottom
    bend=sway
  }
  function vertex(p: Point) {
    const t = Math.max(0,Math.min(1,(p.y-low)/span))
    const ao = .381+.619*t
    positions.push(p.x,p.y,p.z)
    colors.push(ao,ao,ao)
    pigments.push(pigment.r,pigment.g,pigment.b)
    flex.push(bend)
  }
  function tri(a: Point,b: Point,c: Point) {
    vertex(a)
    vertex(b)
    vertex(c)
  }
  function ring(base: Point, radius: number, sides: number, phase: number, droop=0) {
    const points: Point[] = []
    for (let i=0;i<sides;i++) {
      const a = phase+i*2*Math.PI/sides
      const r = radius*(1+.095*Math.sin(3*a+.6))
      points.push(point(base.x+Math.sin(a)*r,base.y-droop*(i%2 ? 1 : .24),base.z+Math.cos(a)*r))
    }
    return points
  }
  function link(a: Point[],b: Point[]) {
    for (let i=0;i<a.length;i++) {
      const j=(i+1)%a.length
      tri(a[i]!,a[j]!,b[i]!)
      tri(b[i]!,a[j]!,b[j]!)
    }
  }
  function cap(rim: Point[],tip: Point, underside=false) {
    for (let i=0;i<rim.length;i++) {
      const j=(i+1)%rim.length
      if (underside) tri(rim[j]!,rim[i]!,tip)
      else tri(rim[i]!,rim[j]!,tip)
    }
  }
  function trunk(start: Point,end: Point,radius: number,sides: number) {
    finish(0x916447,start.y,end.y,0)
    link(ring(start,radius,sides,.21),ring(end,radius*.38,sides,.21))
  }
  function lobe(x: number,y: number,z: number,r: number,h: number,hex: number,bush=false) {
    finish(hex,y-h,y+h,bush ? .105 : .023)
    const rim=ring(point(x,y-h*.17,z),r,6,y,h*.11)
    cap(rim,point(x,y-h,z),true)
    const upper=bush ? rim : ring(point(x+.1*r,y+h*.51,z),r*.81,6,y+.22)
    if (!bush) link(rim,upper)
    cap(upper,point(x-.14*r,y+h,z+.12*r))
  }

  if (species==='Conifer') {
    trunk(point(0,-.42,0),point(0,7.8,0),.28,6)
    for (let i=0;i<3;i++) {
      const y=2.05+i*1.97, r=2.37-i*.43, a=i*1.27
      const hex = snow && i>0 ? (i===2 ? 0xd3e4e9 : 0x92adb1) : [0x376651,0x467b58,0x638d61][i]!
      finish(hex,y-.61,y+2.97,.022)
      const skirt=ring(point(0,y,0),r,7,a,.61)
      const crown=ring(point(.05,y+.84,0),r*.58,7,a+.24,.23)
      cap(skirt,point(0,y-.12,0),true)
      link(skirt,crown)
      cap(crown,point(-.09,y+2.97,.06))
    }
  } else if (species==='Deciduous') {
    trunk(point(0,-.45,0),point(.08,3.86,0),.32,6)
    for (const sign of [-1,1]) trunk(point(0,1.61,0),point(sign*1.34,3.94,.18),.17,4)
    lobe(-1.15,3.88,.26,1.68,1.57,0x678844)
    lobe(1.14,4.04,.32,1.57,1.77,0x799c46)
    lobe(.15,4.16,-1.09,1.71,1.56,0x557b47)
    lobe(-.24,5.36,.16,1.96,1.62,0x93ac53)
  } else if (species==='Shrub') {
    lobe(-.46,.41,.07,.61,.58,snow ? 0x789696 : 0x738941,true)
    lobe(.42,.45,.12,.68,.65,snow ? 0x8fa79e : 0x6b904c,true)
    lobe(0,.61,-.22,.73,.78,snow ? 0xb4c4bf : 0x819e48,true)
  } else {
    // Four triangular-section blades. The open bases are below ground.
    for (let j=0;j<4;j++) {
      const a=j*2.4, x=.081*Math.sin(a), z=.081*Math.cos(a)
      const h=.32+.051*j
      finish(dry ? (j%2 ? 0xe5c574 : 0xb99551) : snow ? 0xb6aa84 : (j%2 ? 0xa7af49 : 0x85a14a),0,h,.28)
      cap(ring(point(x,-.065,z),.056,3,a),point(2.87*x,h,2.87*z))
    }
  }

  const geometry = new BufferGeometry()
  geometry.name=species
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3))
  geometry.setAttribute('color',new Float32BufferAttribute(colors,3))
  geometry.setAttribute('pigment',new Float32BufferAttribute(pigments,3))
  geometry.setAttribute('flex',new Float32BufferAttribute(flex,1))
  geometry.computeVertexNormals()
  if (positions.length/9>caps[species]) throw new Error('Flora triangle cap exceeded')
  return geometry
}
