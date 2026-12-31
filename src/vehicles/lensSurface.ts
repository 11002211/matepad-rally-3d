import {
  BufferAttribute, BufferGeometry, DoubleSide, Float32BufferAttribute,
  Group, Mesh, type MeshBasicMaterial, Vector3,
} from 'three'
import type { GarageId } from '../config/economy'

// Styling coordinates in the catalog's baked, +Z-forward body frame.
// [headlamp height, tail height, lateral centre, full strip length] in metres.
// The depth comes from the actual triangles, including curved rear quarters.
const layout:Record<GarageId,readonly [number, number, number, number]>={
  compact:[.63,.75,.568,.219],
  hatchback:[.64,.765,.596,.24],
  sedan:[.565,.637,.566,.242],
  wagon:[.565,.722,.579,.226],
  minivan:[.565,.805,.603,.166],
  coupe:[.646,.625,.545,.243],
  pickup:[.62,.666,.543,.121],
  suv:[.62,.69,.612,.176],
  offroad:[.605,.835,.655,.112],
  sport:[.532,.606,.609,.285],
  asti:[.605,.626,.615,.257],
  veloce:[.535,.728,.60,.296],
  arrow:[.74,.856,.60,.296],
  nord:[.695,.82,.60,.296],
  comet:[.561,.748,.671,.342],
  summit:[.930,.983,.738,.342],
}

interface Binding {
  source:BufferAttribute
  a:number
  b:number
  c:number
  weight:Vector3
}

// Build only on spawn. Model transforms, steering, cockpit material swaps and
// neighboring cars don't affect the ray test against local chassis geometry.
export function fitLenses(model:Group, lights:Group, head:MeshBasicMaterial,
  brake:MeshBasicMaterial, reverse:MeshBasicMaterial) {
  const id=(model.userData.entryId ?? model.name) as GarageId
  const [height,tail,x,width]=layout[id] ?? layout.compact
  // Reduce the catalog to triangles overlapping the six small light
  // windows once. Avoid a full mesh raycast for every strip vertex.
  const faces:Omit<Binding,'weight'>[]=[]
  model.getObjectByName('chassis')!.traverse(node=>{
    if (!(node instanceof Mesh)) return
    const p=node.geometry.getAttribute('position') as BufferAttribute
    const idx=node.geometry.index
    const count=idx ? idx.count : p.count
    for (let i=0;i<count;i+=3) {
      const a=idx ? idx.getX(i) : i, b=idx ? idx.getX(i+1) : i+1, c=idx ? idx.getX(i+2) : i+2
      const z0=p.getZ(a), z1=p.getZ(b), z2=p.getZ(c)
      if (Math.max(Math.abs(z0),Math.abs(z1),Math.abs(z2))<1.44) continue
      const y=(z0+z1+z2)>0 ? height : tail
      if (Math.min(p.getY(a),p.getY(b),p.getY(c))>y+.05 ||
        Math.max(p.getY(a),p.getY(b),p.getY(c))<y-.18) continue
      const lo=Math.min(p.getX(a),p.getX(b),p.getX(c))
      const hi=Math.max(p.getX(a),p.getX(b),p.getX(c))
      if (lo>x+width/2 || hi< -x-width/2 || (lo> -x+width/2 && hi<x-width/2)) continue
      faces.push({source:p,a,b,c})
    }
  })
  // Parallel projection along Z. The furthest outward hit wins. Cache
  // its local triangle coordinates so each lens follows plastic crush.
  function surface(u:number,v:number,end:number):Binding | undefined {
    let depth=1.44, selected=-1, wb=0, wc=0
    for (let i=0;i<faces.length;i++) {
      const {a,b,c,source:p}=faces[i]!
      const ax=p.getX(a), ay=p.getY(a)
      const bx=p.getX(b)-ax, by=p.getY(b)-ay, cx=p.getX(c)-ax, cy=p.getY(c)-ay
      const det=bx*cy-by*cx
      if (Math.abs(det)<1e-10) continue
      const w1=((u-ax)*cy-(v-ay)*cx)/det
      if (w1<0 || w1>1) continue
      const w2=(bx*(v-ay)-by*(u-ax))/det
      if (w2<0 || w1+w2>1) continue
      const z=end*((1-w1-w2)*p.getZ(a)+w1*p.getZ(b)+w2*p.getZ(c))
      if (z<=depth) continue
      depth=z
      selected=i
      wb=w1
      wc=w2
    }
    if (selected>=0) return {...faces[selected]!,weight:new Vector3(1-wb-wc,wb,wc)}
  }
  const sources:BufferAttribute[]=[], versions:number[]=[]
  const updates:Array<()=>void>=[]
  function strips(material:MeshBasicMaterial,end:number,center:number,y:number,
    length:number,thickness:number,rows:number) {
    const vertices:Binding[]=[], indices:number[]=[]
    const segments=length>.18 ? 8 : 4
    for (const side of [-1,1]) {
      for (let row=0;row<rows;row++) {
        let previous=-1
        for (let i=0;i<=segments;i++) {
          const u=i/segments
          const lateral=center+(u-.5)*length
          const h=y-row*.048+(id==='comet'||id==='summit' ? 0 : .021*u*u)
          const start=vertices.length
          for (let edge=0;edge<2;edge++) {
            const hit=surface(side*lateral,h+(edge-.5)*thickness*(.82+.18*u),end)
            if (!hit) break
            const {source}=hit
            if (!sources.includes(source)) {
              sources.push(source)
              versions.push(source.version)
            }
            vertices.push(hit)
          }
          if (vertices.length-start!==2) {
            vertices.length=start
            previous=-1
            continue
          }
          if (previous!==-1) indices.push(previous,start,previous+1,previous+1,start,start+1)
          previous=start
        }
      }
    }
    const geometry=new BufferGeometry()
    const positions=new Float32BufferAttribute(vertices.length*3,3)
    geometry.setAttribute('position',positions)
    geometry.setIndex(indices)
    material.side=DoubleSide
    const lens=new Mesh(geometry,material)
    lens.name=end>0 ? 'Dipped beam' : material===brake ? 'Tail LEDs' : 'Reverse'
    lens.frustumCulled=false
    lights.add(lens)
    function refit() {
      for (let i=0;i<vertices.length;i++) {
        const {source:p,a,b,c,weight:w}=vertices[i]!
        // A narrow standoff keeps the strips clear of the underlying lens.
        positions.setXYZ(i,p.getX(a)*w.x+p.getX(b)*w.y+p.getX(c)*w.z,
          p.getY(a)*w.x+p.getY(b)*w.y+p.getY(c)*w.z,
          p.getZ(a)*w.x+p.getZ(b)*w.y+p.getZ(c)*w.z+.006*end)
      }
      positions.needsUpdate=true
    }
    refit()
    updates.push(refit)
  }
  strips(head,1,x,height,width,.031,2)
  strips(brake,-1,x,tail,width,.029,id==='summit' ? 3 : 2)
  strips(reverse,-1,x-width*.24,tail-(id==='summit' ? .15 : .103),width*.38,.028,1)
  // Only a dent or repair changes a position version. Refit from stored
  // barycentrics without further casts, geometry uploads or work at rest.
  function update() {
    let dirty=false
    for (let i=0;i<sources.length;i++) {
      const version=sources[i]!.version
      if (version!==versions[i]) {
        versions[i]=version
        dirty=true
      }
    }
    if (dirty) for (let i=0;i<updates.length;i++) updates[i]!()
  }
  return {x,height,update}
}
