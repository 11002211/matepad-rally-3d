import { Material, MeshPhysicalMaterial, MeshStandardMaterial } from 'three'

const glass = /glass|windscreen|windshield|window|glaz/i
const trim = /trim|plastic|moulding|molding|grille|bumper.?black|rubber/i
const rim = /rim|alloy|hubcap|spoke|wheel.?metal/i
const tire = /tyre|tire|rubber/i
const optics = /optics|lamp|light|lens/i

// Preserve imported texture channels, including packed material masks.
// PhysicalMaterial.copy expects a physical source with additional uniforms.
function coated(source: MeshStandardMaterial) {
  const material = new MeshPhysicalMaterial()
  MeshStandardMaterial.prototype.copy.call(material,source)
  Object.assign(material,{defines:{ STANDARD:'', PHYSICAL:'' }})
  return material
}

export function finishMaterial(source: Material, part = '', wheel = false): Material {
  if (!(source instanceof MeshStandardMaterial)) return source
  const name = source.name || part
  if (!optics.test(name) && glass.test(name)) {
    const pane = coated(source)
    pane.color.multiplyScalar(.56)
    pane.color.r *= .65
    pane.color.g *= .88
    pane.roughness = .085
    pane.metalness = .22
    pane.ior = 1.52
    pane.clearcoat = .56
    pane.clearcoatRoughness = .065
    pane.envMapIntensity = 1.28
    if (pane.transparent) {
      pane.depthWrite = false
      pane.opacity = Math.max(.52,pane.opacity)
    }
    return pane
  }
  if (!wheel && !trim.test(name) && !optics.test(name) && /body|paint|car.?color|lacquer/i.test(name)) {
    const paint = coated(source)
    paint.clearcoat = .88
    paint.clearcoatRoughness = .105
    paint.ior = 1.48
    paint.metalness = .54
    paint.roughness = .265
    paint.envMapIntensity = 1.14
    return paint
  }
  const material = source.clone()
  if (tire.test(name) || (wheel && !rim.test(name) && !/metal|chrome|caliper/i.test(name) &&
    (source.metalness < .5 || /wheel|wheek/i.test(name)))) {
    material.roughness = .89
    material.metalness = .035
  } else if (rim.test(name) || (wheel && !/caliper/i.test(name))) {
    material.roughness = .34
    material.metalness = .87
    material.envMapIntensity = 1.07
  } else if (trim.test(name)) {
    material.color.multiplyScalar(.43)
    material.metalness = .045
    material.roughness = .80
  } else if (/chrome|metal/i.test(name)) {
    material.metalness = .93
    material.roughness = .19
  } else if (optics.test(name)) {
    material.roughness = .13
    material.metalness = .21
    if (material.transparent) material.depthWrite = false
  }
  return material
}

// Mutable paint is private to a driving instance. Keep all maps shared.
export function weatherable(source: Material): source is MeshStandardMaterial {
  return source instanceof MeshStandardMaterial && !source.transparent &&
    !glass.test(source.name) && !optics.test(source.name) && !trim.test(source.name) &&
    !/chrome|wheel|tyre|tire|interior/i.test(source.name)
}
