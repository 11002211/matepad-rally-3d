import {
  CanvasTexture, Color, Float32BufferAttribute, InstancedMesh, Matrix4, MeshBasicMaterial, MeshLambertMaterial, Object3D,
  PlaneGeometry, SRGBColorSpace, Vector3, Quaternion, type Group,
} from 'three'
import { Kit } from './pcBuildings'

// The grandstands are static, so bake each seated pose down to one indexed
// mesh. Local -X faces the race. Knees and shoes stay inside each tread.
function spectator(style:number) {
  const kit=new Kit()
  const coat=[0xdb4024,0x2465a0,0xffb339,0xf3eee2,0x217765,0x88486d][style]!
  const skin=[0xc38057,0x774632,0xeab585][style%3]!
  const dark=0x232738, cap=style%2 ? dark : coat
  kit.drum(-.08,.34,0,.195,.221,.53,coat,6)
  kit.drum(-.08,.6,0,.125,.104,.095,skin,5)
  kit.drum(-.1,.755,0,.116,.143,.235,skin,7)
  kit.drum(-.087,.886,0,.155,.126,.092,cap,7)
  kit.box(-.224,.862,0,.14,.024,.211,cap)
  const arms:number[][]=[]
  for (const side of [-1,1]) {
    const z=.09*side
    kit.beam(-.01,.095,z,-.34,.053,z,.143,dark)
    kit.beam(-.34,.053,z,-.353,-.32,z,.12,dark)
    kit.box(-.386,-.317,z,.198,.079,.117,0xb2adb0)
    const cheer=style===2 || (side>0 && style===4)
    const elbow=cheer ? .765 : .287, wrist=cheer ? 1.065 : .19
    const ex=cheer ? -.16 : -.24
    const start=kit.vertexCount
    kit.beam(-.085,.528,.17*side,ex,elbow,.239*side,.105,coat)
    kit.beam(ex,elbow,.239*side,-.34,wrist,.172*side,.09,coat)
    kit.box(-.34,wrist,.172*side,.092,.108,.085,skin)
    if (cheer) arms.push([start,kit.vertexCount,side])
  }
  const geometry=kit.finish('Spectator')
  const swing=new Float32BufferAttribute(kit.vertexCount,1)
  for (const [first,last,side] of arms) swing.array.fill(side!,first!,last!)
  geometry.setAttribute('waveArm',swing)
  return geometry
}

function fascia() {
  const canvas=document.createElement('canvas')
  canvas.width=1024
  canvas.height=192
  const ctx=canvas.getContext('2d')!
  ctx.fillStyle='#121a28'
  ctx.fillRect(0,0,1024,192)
  ctx.fillStyle='#ff5824'
  ctx.fillRect(0,181,1024,11)
  ctx.transform(1,0,-.28,1,41,0)
  for (let j=0;j<3;j++) ctx.fillRect(32+j*43,35,32,111)
  ctx.fillStyle='#fff7e8'
  ctx.font='900 107px sans-serif'
  ctx.fillText('MATEPAD',183,130,525)
  ctx.fillStyle='#ffb445'
  ctx.fillText('RALLY',722,130,252)
  const map=new CanvasTexture(canvas)
  map.colorSpace=SRGBColorSpace
  map.anisotropy=4
  const material=new MeshBasicMaterial({map})
  material.addEventListener('dispose',()=>map.dispose())
  return material
}

export function pcFestival(group:Group,clock:{value:number}) {
  const park=group.getObjectByName('Service park')
  if (!(park instanceof InstancedMesh)) return
  const scale=new Vector3(),position=new Vector3(),rotation=new Quaternion()
  const matrix=new Matrix4(), base=new Matrix4(), piece=new Object3D()
  const people:number[][]=[[],[],[],[],[],[]], signage:number[]=[]
  function instance(list:number[],x:number,y:number,z:number,w:number,h:number,d:number,yaw:number) {
    piece.position.set(x,y,z)
    piece.rotation.set(0,yaw,0)
    piece.scale.set(w,h,d)
    piece.updateMatrix()
    matrix.multiplyMatrices(base,piece.matrix)
    list.push(...matrix.elements)
  }
  let row=0
  // Derive the seats and exposed foundation faces from the real service
  // park matrices. No duplicated route coordinates or terrain sampling.
  for (let i=0;i<park.count;i++) {
    park.getMatrixAt(i,matrix)
    matrix.decompose(position,rotation,scale)
    base.makeRotationFromQuaternion(rotation).setPosition(position)
    if (Math.abs(scale.x-1.06)<.001 && Math.abs(scale.z-5.86)<.001) {
      for (let k=0;k<8;k++) {
        if ((k*7+row*11)%13<2) continue
        const style=(k*13+row*5+Math.floor(k*row/4))%6
        const s=.87+.024*((k+row)%7)
        instance(people[style]!,-.025,.07,(k-3.5)*.694,s,s,s,Math.sin(row*5+k)*.26)
      }
      row++
    }
    if (scale.x<5.3 || Math.abs(scale.x-scale.z)>.01) continue
    const width=scale.x-.11, height=Math.min(width*.188,scale.y*.88)
    for (let side=0;side<4;side++) {
      const a=side*Math.PI/2, d=scale.x/2+.029
      instance(signage,Math.sin(a)*d,scale.y/2-height/2-.03,Math.cos(a)*d,width,height,1,a)
    }
  }
  const material=new MeshLambertMaterial({vertexColors:true,flatShading:true})
  // Vary the phase by seat. Rotate both sleeve and hand around the
  // shoulder with no extra draw, skeleton, or per-frame instance upload.
  material.onBeforeCompile=shader=>{
    shader.uniforms.festivalTime=clock
    shader.vertexShader='attribute float waveArm; uniform float festivalTime;\n'+
      shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
        if (abs(waveArm)>0.5) {
          float phase=dot(instanceMatrix[3].xz,vec2(2.37,4.19))+waveArm;
          float angle=0.27*sin(festivalTime*(4.8+0.55*sin(phase))+phase);
          vec2 pivot=vec2(-0.085,0.528);
          float c=cos(angle),s=sin(angle);
          transformed.xy=pivot+mat2(c,s,-s,c)*(position.xy-pivot);
        }`)
  }
  const tint=new Color()
  for (let i=0;i<people.length;i++) {
    const data=people[i]!
    if (!data.length) continue
    const mesh=new InstancedMesh(spectator(i),material,data.length/16)
    mesh.name='PC · Spectators'
    for (let j=0;j<mesh.count;j++) {
      mesh.setMatrixAt(j,matrix.fromArray(data,j*16))
      mesh.setColorAt(j,tint.setScalar(.8+.1*(j%4)))
    }
    mesh.receiveShadow=true
    group.add(mesh)
  }
  if (signage.length) {
    const mesh=new InstancedMesh(new PlaneGeometry(),fascia(),signage.length/16)
    mesh.name='PC · Service graphics'
    for (let j=0;j<mesh.count;j++) mesh.setMatrixAt(j,matrix.fromArray(signage,j*16))
    group.add(mesh)
  }
}
