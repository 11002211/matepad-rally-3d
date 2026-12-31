import { worksCar } from './worksCars'
import { specialStage } from './specialStages'
import { rearMudflaps } from './vehicleDetail'
import { Box3, Group, Matrix4, type Material, Mesh, Object3D, Vector3 } from 'three'
import { models } from '../config/assets'
import { chassis, vehicles, type GarageId, type VehicleId } from '../config/economy'
import type { AssetLoader } from '../engine/assetLoader'
import { finishMaterial } from './vehicleMaterials'

export const corners = ['FL', 'FR', 'RL', 'RR'] as const
type Corner = typeof corners[number]
const center = (node: Object3D) => new Box3().setFromObject(node, true).getCenter(new Vector3())
const clean = (s: string) => s.replace(/[ _]/g, '').toLowerCase()

interface Part {
  mesh: Mesh
  wheel?: Corner
  fixed?: boolean
}

// Bake nested exporter transforms into meter-space positions. Chassis vertices
// and contact coordinates then share one frame even on the multipart Asti.
function normalize(parts: Part[], heading: number, id: VehicleId) {
  const root = new Group()
  root.name = id
  const body = new Group()
  body.name = 'chassis'
  root.add(body)
  const align = new Matrix4().makeRotationY(-heading)
  const bounds = new Box3()
  const wheels = new Map<Corner, Mesh>()
  for (const part of parts) {
    const source = part.mesh
    const transform = new Matrix4().multiplyMatrices(align, source.matrixWorld)
    const geometry = source.geometry.clone().applyMatrix4(transform)
    const index = geometry.index
    if (index && transform.determinant() < 0) {
      for (let i = 0; i < index.count; i += 3) {
        const a = index.getX(i)
        index.setX(i, index.getX(i + 1))
        index.setX(i + 1, a)
      }
    }
    geometry.computeBoundingBox()
    bounds.union(geometry.boundingBox!)
    const src = source.material
    const finish = (m: Material) =>
      finishMaterial(m,source.name,!!part.wheel)
    const mesh = new Mesh(geometry, Array.isArray(src) ? src.map(finish) : finish(src))
    mesh.name = source.name
    mesh.castShadow = mesh.receiveShadow = true
    part.mesh = mesh
    if (part.wheel && !part.fixed) wheels.set(part.wheel, mesh)
  }

  const size = bounds.getSize(new Vector3())
  const scale = (id === 'compact' ? 4.2 : id === 'pickup' ? 4.6 : 4.4) / size.z
  const pivot = bounds.getCenter(new Vector3())
  pivot.y = bounds.min.y
  for (const { mesh } of parts) {
    mesh.geometry.translate(-pivot.x, -pivot.y, -pivot.z).scale(scale, scale, scale)
  }
  for (const key of corners) {
    const wheel = wheels.get(key)
    const hub = new Group()
    hub.name = key
    const rotor = new Group()
    rotor.name = 'spin'
    hub.add(rotor)
    root.add(hub)
    if (wheel) {
      hub.position.copy(center(wheel))
      hub.userData.radius = wheel.geometry.boundingBox!.getSize(new Vector3()).y / 2
    } else {
      hub.position.set(key[1] === 'L' ? 0.8 : -0.8, 0.33, key[0] === 'F' ? 1.3 : -1.3)
      hub.userData.radius = 0.33
    }
    for (const part of parts) {
      if (part.wheel !== key) continue
      const p = hub.position
      part.mesh.geometry.translate(-p.x, -p.y, -p.z)
      ;(part.fixed ? hub : rotor).add(part.mesh)
    }
  }
  for (const part of parts) if (!part.wheel) body.add(part.mesh)
  rearMudflaps(root)
  return root
}

function splitPack(scene: Group, templates: Map<VehicleId, Group>) {
  scene.updateMatrixWorld(true)
  const groups = scene.getObjectByName('RootNode')?.children ?? scene.children
  // Wheel_E and Wheel_A names repeat. Use spatial proximity, never node order.
  const wheels = groups.filter(g => /^wheel/i.test(g.name)).map(node => ({ node, p: center(node) }))
  for (const id of Object.keys(vehicles) as VehicleId[]) {
    const label = vehicles[id].body
    if (!label) continue
    const body = groups.find(g => clean(g.name) === clean(label))
    if (!body) continue
    const origin = center(body)
    const near = wheels.filter(w => w.p.distanceToSquared(origin) < 5)
      .sort((a, b) => a.p.distanceToSquared(origin) - b.p.distanceToSquared(origin)).slice(0, 4)
    if (near.length !== 4) continue
    // The noses point at the center of the display. Resolve the exact heading
    // from axle midpoints rather than assuming perfect radial alignment.
    near.sort((a, b) => a.p.lengthSq() - b.p.lengthSq())
    const axis = near[0]!.p.clone().add(near[1]!.p).sub(near[2]!.p).sub(near[3]!.p)
    const heading = Math.atan2(axis.x, axis.z)
    const parts: Part[] = []
    body.traverse(node => { if (node instanceof Mesh) parts.push({ mesh: node }) })
    for (const { node, p } of near) {
      const delta = p.clone().sub(origin).applyAxisAngle(new Vector3(0, 1, 0), -heading)
      const key = corners[(delta.z > 0 ? 0 : 2) + (delta.x > 0 ? 0 : 1)]!
      node.traverse(mesh => { if (mesh instanceof Mesh) parts.push({ mesh, wheel: key }) })
    }
    templates.set(id, normalize(parts, heading, id))
  }
}

export async function loadCatalog(loader: AssetLoader) {
  const templates = new Map<VehicleId, Group>()
  const pack = await loader.loadModel(models.pack)
  splitPack(pack.scene, templates)
  const asti = await loader.loadModel(models.asti)
  asti.scene.updateMatrixWorld(true)
  const parts: Part[] = []
  asti.scene.traverse(mesh => {
    if (!(mesh instanceof Mesh)) return
    const match = /(Wheel|Caliper)Stock_(FL|FR|RL|RR)/.exec(mesh.name)
    parts.push({ mesh, wheel: match?.[2] as Corner | undefined, fixed: match?.[1] === 'Caliper' })
  })
  if (parts.length) templates.set('asti', normalize(parts, Math.PI / 2, 'asti'))
  const fallback = templates.get('compact') ?? templates.values().next().value
  if (!fallback) throw new Error('No usable vehicles in catalog')
  const specials:Partial<Record<GarageId,Group>>={
    veloce:worksCar(templates.get('coupe') ?? fallback,'veloce'),
    arrow:worksCar(templates.get('hatchback') ?? fallback,'arrow'),
    nord:worksCar(templates.get('wagon') ?? fallback,'nord'),
    comet:specialStage(templates.get('sport') ?? fallback,false),
    summit:specialStage(templates.get('offroad') ?? fallback,true),
  }
  return (entry: GarageId, mutable = false) => {
    const id=chassis(entry)
    const template=specials[entry] ?? templates.get(id)
    const car = (template ?? fallback).clone()
    car.name = id
    car.userData.entryId=entry
    // Only the driving instance needs private writable geometry.
    if (mutable) car.getObjectByName('chassis')!.traverse(node => {
      if (node instanceof Mesh) node.geometry = node.geometry.clone()
    })
    return car
  }
}
