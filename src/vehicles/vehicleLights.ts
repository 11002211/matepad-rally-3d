import { fitLenses } from './lensSurface'
import { headlightPower } from './damageFx'
import {
  AdditiveBlending, ConeGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial,
  Color, type Scene,
} from 'three'
import type { CarPhysics, Controls } from '../physics/carPhysics'

export function vehicleLights(world: Scene, car: CarPhysics) {
  const lights = new Group()
  world.add(lights)
  const dim = car.track.route.id==='rainyMudForest' || car.track.route.id==='sunsetAsphaltMeadow'
  const lamp = (color:number) => new MeshBasicMaterial({color})
  const white=new Color(0xfff2cb), red=new Color(0xff1005)
  const head = lamp(0xfff2cb), brake = lamp(0xff1005), reverse = lamp(0xe1eeff)
  // Bloom tests linear luminance. Red contributes only ~0.21 per unit.
  const brightness = dim ? 5 : 2.2
  const lenses=fitLenses(car.model,lights,head,brake,reverse)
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
  const front = car.halfLength, height = lenses.height
  for (const side of [-1,1]) {
    const x = side*lenses.x
    if (dim) {
      const beam = new Mesh(cone,haze)
      beam.position.set(x,height-.14,front+2.9)
      beam.rotation.x = .05
      lights.add(beam)
    }
  }
  function update(input:Controls) {
    lenses.update()
    const power = headlightPower(car)
    head.color.copy(white).multiplyScalar(brightness*power)
    haze.opacity = .043 * power
    lights.position.copy(car.model.position)
    lights.quaternion.copy(car.model.quaternion)
    const braking=input.handbrake || (car.gear ? input.brake : input.gas)
    brake.color.copy(red).multiplyScalar(braking ? 8.6 : .62)
    reverse.color.setHex(car.gear===0 ? 0xe1eeff : 0x45484a)
    if (!car.gear) reverse.color.multiplyScalar(4)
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
