import {
  Box3, BufferGeometry, DoubleSide, Float32BufferAttribute, Mesh, MeshStandardMaterial,
  type Group,
} from 'three'

// Rotor vertices are already baked into the extracted hub's local frame.
// Measure their full spin envelope once, before any pose or suspension work.
export function rearMudflaps(root: Group) {
  const material=new MeshStandardMaterial({
    name:'Mudflap rubber',color:root.name==='asti' ? 0xc8271e : 0x25272b,
    roughness:.91,metalness:0,side:DoubleSide,
  })
  for (const corner of ['RL','RR']) {
    const hub=root.getObjectByName(corner)
    const rotor=hub?.getObjectByName('spin')
    if (!hub || !rotor) continue
    const tire=new Box3()
    let radius=0
    for (const wheel of rotor.children) {
      if (!(wheel instanceof Mesh)) continue
      const geometry=wheel.geometry
      geometry.computeBoundingBox()
      tire.union(geometry.boundingBox!)
      const v=geometry.getAttribute('position')
      for (let i=0;i<v.count;i++) radius=Math.max(radius,Math.hypot(v.getY(i),v.getZ(i)))
    }
    // A placeholder hub with no extracted wheel must never get a flap.
    if (tire.isEmpty() || radius<=0) continue
    const width=tire.max.x-tire.min.x
    const mid=(tire.max.x+tire.min.x)/2-Math.sign(hub.position.x)*width*.035
    const half=width*.425
    const back=Math.min(tire.min.z,-radius)-.018
    const tip=back-.17*radius
    const top=.17*radius, bottom=-.78*radius
    const shape=new BufferGeometry()
    shape.setAttribute('position',new Float32BufferAttribute([
      mid-half,top,back, mid+half,top,back,
      mid-half,bottom+.034,tip, mid+half,bottom+.034,tip,
      mid-half*.82,bottom,tip-.006, mid+half*.82,bottom,tip-.006,
    ],3))
    shape.setIndex([0,1,2, 2,1,3, 2,3,4, 4,3,5])
    shape.computeVertexNormals()
    const flap=new Mesh(shape,material)
    flap.name=corner+' mudflap'
    flap.receiveShadow=true
    // Sibling of spin, outside the deformable and weatherable chassis.
    hub.add(flap)
  }
}
