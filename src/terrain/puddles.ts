import { BufferGeometry, Float32BufferAttribute, Mesh, MeshPhysicalMaterial } from 'three'
import { Sample, type Route } from './route'

interface Pool {
  x: number; z: number
  tx: number; tz: number
  width: number; length: number
}

export class Puddles {
  readonly pools: Pool[] = []
  readonly time = { value: 0 }
  readonly mesh: Mesh
  constructor(route: Route) {
    const rows = route.rows
    const wet = route.id === 'rainyMudForest'
    const points: number[] = [], indices: number[] = []
    const sample = new Sample()
    // Search each catchment for a low spot, alternating between wheel lines.
    const n = wet ? 38 : route.id === 'mixedRally' ? 16 : route.id === 'snowyMountain' ? 0 : 5
    for (let k = 0; k < n; k++) {
      let low = Math.floor((k+.1)*route.count/n)
      for (let j = low; j < (k+.9)*route.count/n; j++) {
        if (rows[j]!.y < rows[low]!.y) low = j
      }
      const r = rows[low]!
      const side = (k%2 ? 1 : -1) * (k%3 ? 1.3 : 2.6)
      const x = r.x + r.tz*side, z = r.z - r.tx*side
      route.sample(x,z,sample)
      if (sample.surface === 'snow') continue
      const width = wet ? 2.5 : 1.7, length = wet ? 6.5 : 4.1
      this.pools.push({ x,z,tx:r.tx,tz:r.tz,width,length })
      const start = points.length / 3
      // Interpolate cross sections on the road, including the crown.
      for (let j = 0; j <= 24; j++) {
        const v = j / 12 - 1
        for (let i = 0; i <= 6; i++) {
          const u = (i/3-1)*Math.sqrt(1-v*v)
          const px = x + u*width*r.tz + v*length*r.tx
          const pz = z - u*width*r.tx + v*length*r.tz
          route.sample(px,pz,sample)
          points.push(px,sample.y+.012,pz)
          const a = start + j*7+i
          if (i < 6 && j < 24) indices.push(a,a+7,a+1,a+1,a+7,a+8)
        }
      }
    }
    const geometry = new BufferGeometry()
    geometry.setAttribute('position',new Float32BufferAttribute(points,3))
    geometry.setIndex(indices)
    geometry.computeVertexNormals()
    const water = new MeshPhysicalMaterial({
      color: 0x46565a, roughness: .08, ior: 1.33, transparent: true, opacity: .77,
      clearcoat: .95, clearcoatRoughness: .065, envMapIntensity: 1.55,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -3, depthWrite: false,
    })
    water.onBeforeCompile = shader => {
      shader.uniforms.clockSeconds = this.time
      shader.vertexShader = 'varying vec2 poolXZ;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\npoolXZ=position.xz;')
      shader.fragmentShader = 'varying vec2 poolXZ; uniform float clockSeconds;\n' +
        shader.fragmentShader.replace('#include <normal_fragment_maps>', `
          vec2 wave = cos(poolXZ * vec2(12.,18.) + clockSeconds*vec2(2.1,-3.2));
          normal = normalize(normal + mat3(viewMatrix)*vec3(wave.x,0.,wave.y)*0.035);
          nonPerturbedNormal = normal;
        `)
    }
    this.mesh = new Mesh(geometry,water)
    this.mesh.renderOrder = 1
  }

  samplePuddle(x: number, z: number) {
    for (let i = 0; i < this.pools.length; i++) {
      const p = this.pools[i]!, dx = x-p.x, dz = z-p.z
      if (Math.abs(dx) > 8 || Math.abs(dz) > 8) continue
      const u = (dx*p.tz-dz*p.tx)/p.width, v = (dx*p.tx+dz*p.tz)/p.length
      if (u*u+v*v < 1) return Math.min(1, (1-u*u-v*v)*4)
    }
    return 0
  }
}
