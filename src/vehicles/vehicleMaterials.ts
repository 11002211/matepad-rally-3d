import { Material, MeshPhysicalMaterial, MeshStandardMaterial } from 'three'

// Copy the standard PBR channels explicitly through the base implementation.
// PhysicalMaterial.copy expects a physical source with additional uniforms.
export function finishMaterial(source: Material): Material {
  if (!(source instanceof MeshStandardMaterial)) return source
  const name = source.name
  if (/body|paint/i.test(name)) {
    const paint = new MeshPhysicalMaterial()
    MeshStandardMaterial.prototype.copy.call(paint, source)
    Object.assign(paint, { defines: { STANDARD: '', PHYSICAL: '' } })
    paint.clearcoat = 0.92
    paint.clearcoatRoughness = 0.09
    paint.metalness = 0.58
    paint.roughness = 0.31
    paint.envMapIntensity = 1.18
    return paint
  }
  const material = source.clone()
  if (/wheel|wheek|tire|rubber/i.test(name)) {
    material.roughness = 0.86
    material.metalness = 0.12
  } else if (/chrome|metal/i.test(name)) {
    material.metalness = 0.96
    material.roughness = 0.16
  } else if (/glass|optics/i.test(name)) {
    material.roughness = 0.13
    material.metalness = 0.21
    if (material.transparent) material.depthWrite = false
  }
  return material
}

// Mutable paint is private to a driving instance. Keep all maps shared.
export function weatherable(source: Material): source is MeshStandardMaterial {
  return source instanceof MeshStandardMaterial && !source.transparent &&
    !/glass|optics|window|lamp|light|chrome|wheel|tyre|tire|interior/i.test(source.name)
}
