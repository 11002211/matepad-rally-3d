import { damageFx } from '../vehicles/damageFx'
import { BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Points, ShaderMaterial } from 'three'
import type { CarPhysics } from '../physics/carPhysics'

const capacity = 1816
const spray = 1072

export function particles(car: CarPhysics, fleet: CarPhysics[]) {
  const rain = car.track.route.id==='rainyMudForest'
  const weather = rain || car.track.route.id==='snowyMountain'
  const count = weather ? capacity : spray
  const geometry = new BufferGeometry()
  const positions = new Float32Array(count*3)
  const speeds = new Float32Array(count*3)
  const colors = new Float32Array(count*3)
  const sizes = new Float32Array(count)
  const glass = new Float32Array(count)
  const smoke = new Uint8Array(count)
  const life = new Float32Array(count)
  const alpha = new Float32Array(count)
  const tint = new Color()
  function attr(name: string,data: Float32Array,size: number) {
    const a = new BufferAttribute(data,size).setUsage(DynamicDrawUsage)
    geometry.setAttribute(name,a)
    return a
  }
  const spin=attr('twist',glass,1)
  const pos = attr('position',positions,3), rgb = attr('tint',colors,3)
  const radius = attr('diameter',sizes,1), opacity = attr('opacity',alpha,1)
  const material = new ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`
      attribute vec3 tint;
      attribute float diameter, opacity, twist;
      varying float facet;
      varying vec4 pigment;
      varying float streak;
      void main(){
        facet=twist;
        pigment=vec4(tint,opacity);
        streak=step(diameter,0.);
        vec4 p=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*p;
        gl_PointSize=clamp(abs(diameter)*740./max(.3,-p.z),1.,54.);
      }`,
    fragmentShader:`
      varying vec4 pigment;
      varying float streak, facet;
      void main(){
        vec2 uv=gl_PointCoord*2.-1.;
        uv.x=uv.x*(1.+streak*9.)+uv.y*streak;
        gl_FragColor=vec4(pigment.rgb,pigment.a*(1.-smoothstep(.12,1.,dot(uv,uv))));
        if (facet>0.) {
          float c=cos(facet),s=sin(facet);
          vec2 tip=mat2(c,s,-s,c)*uv;
          if(tip.y<-.61 || abs(tip.x)>.38*(.87-tip.y)) discard;
          gl_FragColor=vec4(pigment.rgb*(.39+2.*abs(s)),pigment.a*.84);
        }
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const points = new Points(geometry,material)
  points.frustumCulled = false
  points.renderOrder = 4
  let cursor = 0
  const emission=new Float32Array(fleet.length), water=new Uint8Array(fleet.length*4)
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
    glass[i]=0
    smoke[i]=isSmoke ? 1 : 0
  }
  const vents = fleet.map(vehicle => damageFx(vehicle,emit))
  const random = Math.random
  function sparks(car: CarPhysics) {
    if (car.impact>1) {
      if (car.impact>7 && car.damage.mode!=='off') {
        const x=car.x+(car.impactX-car.x)*.65, z=car.z+(car.impactZ-car.z)*.65
        for (let k=0;k<Math.min(46,car.impact*2);k++) {
          const slot=cursor
          emit(x,car.y+1.12,z,0xb3dcf3,.075+.095*random(),.52+random()*.36,
            car.vx*.37+8*random()-4,1+random()*3,car.vz*.37+8*random()-4)
          glass[slot]=1+9*random()
        }
      }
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
    for (let f=0;f<fleet.length;f++) {
      const c=fleet[f]!
      if (!c.model.visible || (c.x-car.x)**2+(c.z-car.z)**2>90*90) continue
      emission[f]!+=dt*Math.min(f ? 27 : 85,c.speed*3.3)
      if (emission[f]!<1) continue
      emission[f]!--
      for (let j=0;j<4;j++) {
        const w=c.wheels[j]!, m=w.q.surface
        const splash=w.q.water>.02, mud=m==='mud', snow=m==='snow'
        const entry=splash && !water[f*4+j]
        water[f*4+j]=splash ? 1 : 0
        if (!w.load || c.speed<2 || (j<2 && !splash)) continue
        if (!splash && !mud && !snow && m!=='gravel' && m!=='sand') continue
        const side=j%2===0 ? 1 : -1
        const color=splash ? 0xc2e4fa : mud ? 0x62442b : snow ? 0xf4fbff : 0xc6ae88
        const bursts=splash ? (entry ? 21 : f ? 2 : 5) : (snow||mud) && !f ? 3 : 1
        const force=Math.min(1,c.speed/23)*(1-.48*w.q.packed)
        for (let k=0;k<bursts;k++) {
          const size=splash ? (k%4 ? .075+random()*.13 : .46) : mud ? .08+random()*.1 : snow ? .18+random()*.62 : .63
          const out=side*(.5+force*(splash ? 6 : 2.8)*random())
          const v=force*(splash ? 7.3 : 4.4)*random()
          emit(w.x,w.q.y+.1,w.z,color,size,.31+random()*.45,
            out*Math.cos(c.yaw)+c.vx*.21,1+v,-out*Math.sin(c.yaw)+c.vz*.21)
        }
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
          alpha[i]=rain ? .47 : .87
          tint.setHex(rain ? 0xc5deff : 0xffffff).toArray(colors,k)
        }
        positions[k]! += dt*(rain ? 1.7 : .98+.78*Math.sin(i+car.track.puddles.time.value*2.3))
        positions[k+1]! -= dt*(rain ? 15 : 1.3)
      } else if (life[i]!>0) {
        if (glass[i]) glass[i]!+=dt*(11+i%16)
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
    spin.needsUpdate = pos.needsUpdate = rgb.needsUpdate = radius.needsUpdate = opacity.needsUpdate = true
  }
  function reset() {
    emission.fill(0)
    water.fill(0)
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
