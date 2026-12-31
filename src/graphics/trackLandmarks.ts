import {
  BoxGeometry, BufferGeometry, Color, DoubleSide, Float32BufferAttribute, InstancedMesh,
  MeshBasicMaterial, MeshStandardMaterial, Object3D, PlaneGeometry, SphereGeometry,
  type Group, type Material,
} from 'three'
import { crossHeight, roadEdge, type Route } from '../terrain/route'
import { foliageMaterial } from './environmentProps'

// Stage-time packing: allocate exactly as many instance matrices as needed.
function batch(name: string, shape: BufferGeometry, material: Material) {
  const data: number[] = []
  const tint = new Color()
  function add(pose: Object3D, hex: number, gain=1) {
    pose.updateMatrix()
    tint.setHex(hex).multiplyScalar(gain)
    data.push(...pose.matrix.elements,tint.r,tint.g,tint.b)
  }
  function build(group: Group) {
    const mesh = new InstancedMesh(shape,material,data.length/19)
    mesh.name = name
    const pose = new Object3D()
    for (let i=0;i<mesh.count;i++) {
      mesh.setMatrixAt(i,pose.matrix.fromArray(data,19*i))
      mesh.setColorAt(i,tint.fromArray(data,19*i+16))
    }
    if (mesh.count) group.add(mesh)
    return mesh
  }
  return { add, build }
}

function cloth() {
  // A rigid hoist at u=0, with enough subdivisions for a travelling wave.
  const fabric = new PlaneGeometry(2.04,1.08,12,6).translate(1.02,1.05,0).toNonIndexed()
  const colors: number[] = []
  const tint = new Color()
  for (let j=0;j<6;j++) for (let i=0;i<12;i++) {
    const accent = i===0 || i===11 || j===5
    tint.setHex(accent ? 0xe64116 : ((i+j)%2 ? 0x101826 : 0xfff9e9))
    for (let k=0;k<6;k++) colors.push(tint.r,tint.g,tint.b)
  }
  fabric.setAttribute('color',new Float32BufferAttribute(colors,3))
  return fabric
}

export function trackLandmarks(route: Route, group: Group) {
  const box = new BoxGeometry(), pose = new Object3D()
  const body = new MeshStandardMaterial({roughness:.66})
  const posts = batch('Corner posts',box,body)
  const caps = batch('Reflectors',box,new MeshBasicMaterial())
  const curbs = batch('Apex ribs',box,body)
  const poles = batch('Flagpoles',box,body)
  const wind = foliageMaterial(group,true)
  wind.side = DoubleSide
  wind.vertexColors = true
  const flags = batch('Rally flags',cloth(),wind)
  const gain = route.id==='rainyMudForest' ? 1.65 : route.id==='snowyMountain' ? 1.32 : 1.06
  for (let i=0;i<route.count;i++) {
    const a = route.rows[i]!, b = route.rows[i+1]!, t = i/route.count
    const bend = route.curvature(i)
    const bands = route.layout.bands
    const asphalt = bands[Math.round(route.band(t))%bands.length]![1]==='asphalt'
    // The fastest asphalt sector on Mixed Rally has a 270 m minimum radius.
    const threshold = asphalt && route.id==='mixedRally' ? .00265 : .0045
    if (Math.abs(bend)<threshold) continue
    // Paired guide posts with black masks and different entry/exit reflectors.
    if (i%4===0) for (const sign of [-1,1]) {
      const d = sign*6.52
      pose.rotation.set(0,Math.atan2(a.tx,a.tz),0,'YXZ')
      pose.position.set(a.x+a.tz*d,a.y+crossHeight(d,t)+route.relief(i,d)+.46,a.z-a.tx*d)
      pose.scale.set(.16,1.02,.12)
      posts.add(pose,0xf5f3e8)
      pose.position.y += .29
      pose.scale.set(.164,.31,.125)
      posts.add(pose,0x121b27)
      pose.scale.set(.125,.145,.14)
      caps.add(pose,sign<0 ? 0xff2913 : 0xffaa24,gain)
      pose.position.y += .235
      pose.scale.set(.161,.058,.121)
      caps.add(pose,0xfffcea,gain)
    }
    if (!asphalt) continue
    // Use the actual offset chord endpoints so the ribs follow pitch and
    // curvature instead of cutting across the inside of a corner.
    const d = Math.sign(bend)*(roadEdge+.055)
    const x = a.x+a.tz*d, z = a.z-a.tx*d, y = a.y+crossHeight(d,t)+route.relief(i,d)
    const dx = b.x+b.tz*d-x, dz = b.z-b.tx*d-z, dy = b.y-a.y+route.relief(i+1,d)-route.relief(i,d)
    const length = Math.hypot(dx,dy,dz)
    pose.rotation.set(-Math.atan2(dy,Math.hypot(dx,dz)),Math.atan2(dx,dz),0,'YXZ')
    pose.scale.set(.51,.064,length*.5-.006)
    for (let j=0;j<2;j++) {
      const u = .25+.5*j
      pose.position.set(x+dx*u,y+dy*u+.019,z+dz*u)
      curbs.add(pose,j ? 0xf4e8d5 : 0xc21714)
    }
  }
  posts.build(group)
  caps.build(group)
  curbs.build(group).receiveShadow = true

  // Place the cloth beyond the rail. Offset the first pair from the truss.
  for (let i=0;i<14;i++) for (const side of [-1,1]) {
    const k = Math.floor((i+.1)*route.count/14)
    const r = route.rows[k]!, d = side*11.04
    pose.position.set(r.x+r.tz*d,r.y+crossHeight(d,k/route.count)+2.05,r.z-r.tx*d)
    pose.rotation.set(0,Math.atan2(r.tx,r.tz)+(side<0 ? Math.PI : 0)+.22,0,'YXZ')
    pose.scale.set(.091,4.31,.091)
    poles.add(pose,0x343c44)
    pose.position.y += .43
    pose.scale.setScalar(1)
    flags.add(pose,0xffffff)
  }
  poles.build(group)
  flags.build(group)
  return gantry(route,group,box)
}

function gantry(route: Route, group: Group, box: BoxGeometry) {
  const steel = batch('Steel truss',box,new MeshStandardMaterial({metalness:.68,roughness:.39}))
  const fascia = batch('Checkered fascia',box,new MeshStandardMaterial({roughness:.56}))
  const lamps = batch('Signal lamps',new SphereGeometry(.236,12,8),new MeshBasicMaterial())
  const pose = new Object3D(), color = new Color()
  const r = route.rows[0]!, yaw = Math.atan2(r.tx,r.tz)
  function part(x: number, y: number, z: number, w: number, h: number, depth: number,
    hex: number, tilt=0, target=steel) {
    pose.position.set(r.x+x*r.tz+z*r.tx,r.y+y,r.z-x*r.tx+z*r.tz)
    pose.rotation.set(0,yaw,tilt,'YXZ')
    pose.scale.set(w,h,depth)
    target.add(pose,hex)
  }
  for (const side of [-1,1]) {
    const x = side*11.27
    part(x,.35,0,1.24,1.1,1.12,0x2a3038)
    part(x,.89,0,1.26,.17,1.14,0xff4b14,0,fascia)
    for (const z of [-.41,.41]) {
      for (const dx of [-.44,.44]) part(x+dx,3.32,z,.14,6.76,.14,0x939da5)
      for (let j=0;j<6;j++) part(x,j+.99,z,1.32,.092,.09,0xb2c1cd,j%2 ? .85 : -.85)
    }
  }
  for (const z of [-.41,.41]) {
    for (const y of [5.29,6.65]) part(0,y,z,23.55,.17,.17,0xb6c1cb)
    for (let i=0;i<18;i++) part((i-8.5)*1.24,5.96,z,1.84,.112,.105,0x9aaab4,i%2 ? .83 : -.83)
  }
  for (let i=0;i<17;i++) part((i-8)*1.38,6.65,0,.12,.15,.88,0xadb5c1)
  part(0,5.94,-.51,18.93,1.29,.11,0x151e2a,0,fascia)
  for (let i=0;i<32;i++) {
    part((i-15.5)*.58,i%2 ? 6.23 : 5.65,-.581,.58,.58,.05,0xf6f4eb,0,fascia)
  }
  part(0,5.97,-.68,3.04,1.12,.28,0x0c131d,0,fascia)
  for (let i=-1;i<=1;i++) part(i*.87,5.97,-.86,1,1,.49,0x222222,0,lamps)
  steel.build(group).castShadow = true
  fascia.build(group).castShadow = true
  const signal = lamps.build(group)
  function signals(count: number) {
    for (let i=0;i<3;i++) {
      if (!count) color.setRGB(.08,3.65,.46)
      else if (i<count) color.setRGB(8.7,.045,.009)
      else color.setRGB(.043,.008,.005)
      signal.setColorAt(i,color)
    }
    signal.instanceColor!.needsUpdate = true
  }
  return { signals }
}
