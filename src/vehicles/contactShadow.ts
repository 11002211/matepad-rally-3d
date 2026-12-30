import {
  BufferGeometry, DataTexture, DynamicDrawUsage, Float32BufferAttribute, LinearFilter,
  LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, Sphere, Vector3,
} from 'three'
import type { CarPhysics } from '../physics/carPhysics'
import { Sample } from '../terrain/route'

// One monochrome penumbra, reused for all five patches in the same draw.
// Keep it independent of the directional shadow settings and the browser DOM.
function falloff() {
  const size = 64
  const pixels = new Uint8Array(size*size*4)
  for (let j=0;j<size;j++) for (let i=0;i<size;i++) {
    const r = Math.hypot(2*(i+.5)/size-1,2*(j+.5)/size-1)
    const a = Math.min(1,Math.max(0,(1-r)/.68))
    pixels[(j*size+i)*4+3] = Math.round(255*a*a*(3-2*a))
  }
  const texture = new DataTexture(pixels,size,size)
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  texture.generateMipmaps = texture.needsUpdate = true
  return texture
}

export function contactShadow(car: CarPhysics) {
  const map = falloff()
  const geometry = new BufferGeometry()
  const positions = new Float32BufferAttribute(5*4*3,3).setUsage(DynamicDrawUsage)
  const colors = new Float32BufferAttribute(5*4*4,4).setUsage(DynamicDrawUsage)
  const uv = new Float32BufferAttribute(5*4*2,2)
  const indices: number[] = []
  for (let k=0;k<20;k+=4) {
    indices.push(k,k+2,k+1,k+1,k+2,k+3)
    uv.setXY(k,0,0).setXY(k+1,1,0).setXY(k+2,0,1).setXY(k+3,1,1)
  }
  geometry.setIndex(indices)
  geometry.setAttribute('position',positions)
  geometry.setAttribute('color',colors)
  geometry.setAttribute('uv',uv)
  geometry.boundingSphere = new Sphere(new Vector3(),car.halfLength*3+2)
  const mesh = new Mesh(geometry,new MeshBasicMaterial({
    name:'Contact penumbra',map,vertexColors:true,transparent:true,depthWrite:false,
    polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2,
  }))
  mesh.name = 'Skirt and tire contacts'
  mesh.renderOrder = 2
  const sample = new Sample()
  const normal = new Vector3(), lateral = new Vector3(), forward = new Vector3()
  const center = new Vector3(), hub = new Vector3()

  function patch(index: number, x: number, z: number, angle: number,
    halfWidth: number, halfLength: number, alpha: number) {
    normal.set(sample.nx,sample.ny,sample.nz).normalize()
    forward.set(Math.sin(angle),0,Math.cos(angle))
    lateral.crossVectors(normal,forward).normalize()
    forward.crossVectors(lateral,normal)
    center.set(x,sample.y,z).sub(mesh.position).addScaledVector(normal,.025)
    lateral.multiplyScalar(halfWidth)
    forward.multiplyScalar(halfLength)
    for (let j=0;j<4;j++) {
      const u = j&1 ? 1 : -1, v = j&2 ? 1 : -1
      positions.setXYZ(index+j,center.x+u*lateral.x+v*forward.x,
        center.y+u*lateral.y+v*forward.y,center.z+u*lateral.z+v*forward.z)
      colors.setXYZW(index+j,1,1,1,alpha)
    }
  }

  function update() {
    // Work from the final posed hubs, including steering, suspension travel
    // and any contact corrections made since the last tire solve.
    mesh.position.copy(car.model.position)
    car.track.route.sample(car.x,car.z,sample)
    const height = Math.max(0,car.y-sample.y)
    const size = 1+Math.min(.45,height*.24)
    patch(0,car.x,car.z,car.yaw,car.radius*1.76*size,car.halfLength*1.54*size,.73/(1+height*3))
    for (let i=0;i<4;i++) {
      const wheel = car.wheels[i]!
      hub.copy(wheel.hub.position).applyQuaternion(car.model.quaternion).add(car.model.position)
      car.track.route.sample(hub.x,hub.z,sample)
      const gap = Math.max(0,(hub.y-sample.y)*sample.ny-wheel.radius)
      const compression = Math.min(1,Math.max(0,wheel.compression*6))
      const spread = 1+.16*compression+Math.min(.6,gap*.8)
      const alpha = (.76+.18*compression)/(1+gap*10+gap*gap*42)
      patch(4+i*4,hub.x,hub.z,car.yaw+wheel.steer,
        wheel.radius*.72*spread,wheel.radius*1.12*spread,alpha)
    }
    positions.needsUpdate = colors.needsUpdate = true
  }
  update()
  return {mesh,map,update}
}
