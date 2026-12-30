import { Color, Mesh, type Material, type MeshStandardMaterial } from 'three'
import type { CarPhysics } from '../physics/carPhysics'
import { weatherable } from './vehicleMaterials'

const mud = new Color(0x65442c)
const frost = new Color(0xe5f1f5)
const unit = (value: number) => Math.min(1, Math.max(0,value))

export function vehicleDirt(car: CarPhysics) {
  const originals = new Map<Mesh,Material | Material[]>()
  const paints = new Map<MeshStandardMaterial,MeshStandardMaterial>()
  function isolate(source: Material) {
    if (!weatherable(source)) return source
    let privatePaint = paints.get(source)
    if (!privatePaint) {
      privatePaint = source.clone()
      paints.set(source,privatePaint)
    }
    return privatePaint
  }
  car.model.getObjectByName('chassis')!.traverse(node => {
    if (!(node instanceof Mesh) || /interior|steering|suspension/i.test(node.name)) return
    const original: Material | Material[] = node.material
    originals.set(node,original)
    node.material = Array.isArray(original) ? original.map(isolate) : isolate(original)
  })
  const channels = Array.from(paints,([base,paint]) => ({base,paint}))
  let mudGrime = 0, snowFrost = 0, dirty = false

  function update(dt: number) {
    if (!car.model.visible || car.speed < .2) return
    let soil = 0, snow = 0, wash = 0
    for (let i=0;i<4;i++) {
      const w = car.wheels[i]!
      if (w.load<=0) continue
      const surface = w.q.surface
      if (surface==='puddle') wash += .32*w.q.water
      else if (surface==='snow') snow += .085
      else if (surface==='mud') soil += .115
      else if (surface==='sand') soil += .051
      else if (surface==='gravel') soil += .028
    }
    const exposure = dt*.25*Math.min(1.35,car.speed/19)
    const nextMud = unit(mudGrime+exposure*(soil-wash))
    const nextSnow = unit(snowFrost+exposure*(snow-wash))
    dirty ||= nextMud!==mudGrime || nextSnow!==snowFrost
    mudGrime = nextMud
    snowFrost = nextSnow
  }

  function apply() {
    if (!dirty) return
    dirty = false
    for (let i=0;i<channels.length;i++) {
      const {base,paint} = channels[i]!
      paint.color.copy(base.color).lerp(mud,mudGrime*.43).lerp(frost,snowFrost*.38)
      paint.roughness = Math.min(1,base.roughness + mudGrime*.32 + snowFrost*.23)
    }
  }
  function reset() {
    mudGrime = snowFrost = 0
    dirty = true
    apply()
  }
  function dispose() {
    originals.forEach((material,mesh) => { mesh.material = material })
    paints.forEach(paint => paint.dispose())
  }
  return { update,apply,reset,dispose }
}
