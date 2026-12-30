import { headlightPower } from './damageFx'
import {
  AdditiveBlending, BoxGeometry, ConeGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, type Scene,
} from 'three'
import type { CarPhysics, Controls } from '../physics/carPhysics'

export function vehicleLights(world: Scene, car: CarPhysics) {
  const lights = new Group()
  world.add(lights)
  const dim = car.track.route.id==='rainyMudForest' || car.track.route.id==='sunsetAsphaltMeadow'
  const lamp = (color:number) => new MeshStandardMaterial({color,emissive:color})
  const head = lamp(0xfff2cb), brake = lamp(0xff1005), reverse = lamp(0xe1eeff)
  // Bloom tests linear luminance. Red contributes only ~0.21 per unit.
  const brightness = dim ? 5 : 2.2
  const lens = new BoxGeometry(1,1,1)
  const cone = new ConeGeometry(1.05,6,16,1,true)
  cone.rotateX(-Math.PI/2)
  const haze = new MeshBasicMaterial({color:0xffe8b3,transparent:true,opacity:.043,
    blending:AdditiveBlending,depthWrite:false,side:DoubleSide})
  haze.onBeforeCompile = shader => {
    shader.vertexShader = 'varying float beam;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nbeam=uv.y;')
    shader.fragmentShader = 'varying float beam;\n'+shader.fragmentShader.replace(
      '#include <opaque_fragment>', 'diffuseColor.a*=beam*beam;\n#include <opaque_fragment>')
  }
  const front = car.halfLength, height = car.wheels[0]!.radius*1.92
  for (const side of [-1,1]) {
    const x = side*car.radius*.68
    function mount(material:MeshStandardMaterial,offset:number,y:number,z:number,w:number) {
      const mesh = new Mesh(lens,material)
      mesh.position.set(x+side*offset,y,z)
      mesh.scale.set(w,.117,.22)
      lights.add(mesh)
    }
    mount(head,0,height,front-.09,.34)
    mount(brake,0,height+.075,-front+.09,.32)
    mount(reverse,-.11,height-.04,-front+.09,.104)
    if (dim) {
      const beam = new Mesh(cone,haze)
      beam.position.set(x,height-.14,front+2.9)
      beam.rotation.x = .05
      lights.add(beam)
    }
  }
  function update(input:Controls) {
    const power = headlightPower(car)
    head.emissiveIntensity = brightness * power
    haze.opacity = .043 * power
    lights.position.copy(car.model.position)
    lights.quaternion.copy(car.model.quaternion)
    brake.emissiveIntensity = input.handbrake || (car.gear ? input.brake : input.gas) ? 8.6 : .26
    reverse.emissiveIntensity = car.gear===0 ? 4 : 0
    reverse.color.setHex(car.gear===0 ? 0xe1eeff : 0x45484a)
    lights.visible = car.model.visible
  }
  function dispose() {
    if (!dim) {
      cone.dispose()
      haze.dispose()
    }
  }
  return {update,dispose}
}
