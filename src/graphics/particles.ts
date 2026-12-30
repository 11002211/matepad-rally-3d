import { damageFx } from '../vehicles/damageFx'
import { BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Points, ShaderMaterial } from 'three'
import type { CarPhysics } from '../physics/carPhysics'

const capacity = 768
const spray = 448

export function particles(car: CarPhysics, fleet: CarPhysics[]) {
  const rain = car.track.route.id==='rainyMudForest'
  const weather = rain || car.track.route.id==='snowyMountain'
  const count = weather ? capacity : spray
  const geometry = new BufferGeometry()
  const positions = new Float32Array(count*3)
  const speeds = new Float32Array(count*3)
  const colors = new Float32Array(count*3)
  const sizes = new Float32Array(count)
  const smoke = new Uint8Array(count)
  const life = new Float32Array(count)
  const alpha = new Float32Array(count)
  const tint = new Color()
  function attr(name: string,data: Float32Array,size: number) {
    const a = new BufferAttribute(data,size).setUsage(DynamicDrawUsage)
    geometry.setAttribute(name,a)
    return a
  }
  const pos = attr('position',positions,3), rgb = attr('tint',colors,3)
  const radius = attr('diameter',sizes,1), opacity = attr('opacity',alpha,1)
  const material = new ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`
      attribute vec3 tint;
      attribute float diameter, opacity;
      varying vec4 pigment;
      varying float streak;
      void main(){
        pigment=vec4(tint,opacity);
        streak=step(diameter,0.);
        vec4 p=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*p;
        gl_PointSize=clamp(abs(diameter)*740./max(.3,-p.z),1.,54.);
      }`,
    fragmentShader:`
      varying vec4 pigment;
      varying float streak;
      void main(){
        vec2 uv=gl_PointCoord*2.-1.;
        uv.x=uv.x*(1.+streak*9.)+uv.y*streak;
        gl_FragColor=vec4(pigment.rgb,pigment.a*(1.-smoothstep(.12,1.,dot(uv,uv))));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const points = new Points(geometry,material)
  points.frustumCulled = false
  points.renderOrder = 4
  let cursor = 0, emission = 0
  function emit(x:number,y:number,z:number,color:number,size:number,lifetime:number,
    vx:number,vy:number,vz:number,isSmoke=false) {
    const i = cursor, k = i*3
    cursor = (cursor+1)%spray
    positions[k]=x
    positions[k+1]=y
    positions[k+2]=z
    speeds[k]=vx
    speeds[k+1]=vy
    speeds[k+2]=vz
    tint.setHex(color).multiplyScalar(size<.07 ? 5 : 1).toArray(colors,k)
    sizes[i]=size
    life[i]=lifetime
    smoke[i]=isSmoke ? 1 : 0
  }
  const vents = fleet.map(vehicle => damageFx(vehicle,emit))
  const random = Math.random
  function sparks(car: CarPhysics) {
    if (car.impact>1) {
      for (let j=0;j<Math.min(38,car.impact*4);j++) {
        emit(car.impactX,car.y+.52,car.impactZ,0xffb345,.054,.15+random()*.35,
          car.vx*.26+8*random()-4,random()*4,car.vz*.26+8*random()-4)
      }
    }
  }
  function update(dt:number) {
    for (let i=0;i<fleet.length;i++) {
      if (fleet[i]!.model.visible) sparks(fleet[i]!)
      vents[i]!(dt)
    }
    emission += dt*Math.min(90,car.speed*3)
    if (emission>=1) {
      emission--
      for (let j=0;j<4;j++) {
        const w = car.wheels[j]!, m = w.q.surface
        if (!w.load || car.speed<2 || (j<2 && !w.q.water)) continue
        const splash = w.q.water>0, mud = m==='mud', snow = m==='snow'
        if (!splash && !mud && !snow && m!=='gravel' && m!=='sand') continue
        const color = splash ? 0xa4cfe5 : mud ? 0x60432e : snow ? 0xf4fbff : 0xc6ae88
        const size = splash ? .14 : mud ? .105 : snow ? .34 : .57
        const lift = Math.min(5,car.speed*.18)*(splash ? 1.35 : 1)
        emit(w.x,w.q.y+.09,w.z,color,size,.4+random()*.39,
          random()*3-1.5-car.vx*.1,1+random()*lift,random()*3-1.5-car.vz*.1)
      }
    }
    for (let i=0;i<count;i++) {
      const k = i*3
      if (i>=spray) {
        const dx=positions[k]!-car.x, dz=positions[k+2]!-car.z
        if (!life[i] || positions[k+1]!<car.y-1 || Math.abs(dx)>16 || Math.abs(dz)>16) {
          positions[k]=car.x+random()*30-15
          positions[k+1]=car.y+(life[i] ? 10 : random()*10)
          positions[k+2]=car.z+random()*30-15
          life[i]=1
          sizes[i]=rain ? -.38 : .069
          alpha[i]=rain ? .39 : .8
          tint.setHex(rain ? 0xc5deff : 0xffffff).toArray(colors,k)
        }
        positions[k]! += dt*(rain ? 1.7 : .6)
        positions[k+1]! -= dt*(rain ? 15 : 1.3)
      } else if (life[i]!>0) {
        life[i]! -= dt
        const dust = sizes[i]!>.5
        if (smoke[i]) {
          sizes[i]! += dt*.53
          speeds[k]! *= 1-dt*2.3
          speeds[k+2]! *= 1-dt*2.3
        } else speeds[k+1]! -= dt*(dust ? 2 : 10)
        positions[k]! += speeds[k]!*dt
        positions[k+1]! += speeds[k+1]!*dt
        positions[k+2]! += speeds[k+2]!*dt
        alpha[i]=Math.max(0,Math.min(1,life[i]!*4))*(smoke[i] ? .31 : dust ? .21 : .86)
      }
    }
    pos.needsUpdate = rgb.needsUpdate = radius.needsUpdate = opacity.needsUpdate = true
  }
  function reset() {
    life.fill(0)
    alpha.fill(0)
    opacity.needsUpdate = true
  }
  function dispose() {
    geometry.dispose()
    material.dispose()
  }
  return {points,update,reset,dispose}
}
