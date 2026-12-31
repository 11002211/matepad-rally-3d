import { BufferGeometry, Float32BufferAttribute, Mesh, ShaderMaterial, Vector3, Color, type Texture } from 'three'
import { Sample, type Route } from './route'

interface Pool {
  x: number; z: number
  tx: number; tz: number
  width: number; length: number
}

export class Puddles {
  readonly pools: Pool[] = []
  readonly time = { value: 0 }
  readonly horizon = new Color()
  readonly sunTint = new Color()
  readonly sunDir = new Vector3(0,1,0)
  readonly sky={value:null as Texture|null}
  readonly mesh: Mesh
  constructor(route: Route) {
    const rows = route.rows
    const wet = route.id === 'rainyMudForest'
    const points: number[] = [], indices: number[] = []
    const local: number[] = [], normals: number[] = []
    const sample = new Sample()
    // Search each catchment for a low spot, alternating between wheel lines.
    const n = wet ? 119 : route.id === 'mixedRally' ? 57 : route.id === 'snowyMountain' ? 0 : 23
    for (let k = 0; k < n; k++) {
      let low = Math.floor((k+.1)*route.count/n)
      for (let j = low; j < (k+.9)*route.count/n; j++) {
        if (rows[j]!.y < rows[low]!.y) low = j
      }
      if (k===0) low=wet ? 8 : 16
      const r = rows[low]!
      const side = (k%2 ? 1 : -1) * (k%3 ? 1.3 : 2.6)
      const x = r.x + r.tz*side, z = r.z - r.tx*side
      route.sample(x,z,sample)
      if (sample.surface === 'snow') continue
      const width = (wet ? 3.19 : 2.34)*(1+.18*Math.sin(k*9)), length = wet ? 7.1 : 5.2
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
          points.push(px,sample.y+.021,pz)
          // Interpolating the edge distance gives zero alpha along every mesh edge.
          local.push(u*width,v*length,Math.max(0,1-u*u-v*v),k*.731)
          normals.push(sample.nx,sample.ny,sample.nz)
          const a = start + j*7+i
          if (i < 6 && j < 24) indices.push(a,a+7,a+1,a+1,a+7,a+8)
        }
      }
    }
    const geometry = new BufferGeometry()
    geometry.setAttribute('position',new Float32BufferAttribute(points,3))
    geometry.setIndex(indices)
    geometry.setAttribute('normal',new Float32BufferAttribute(normals,3))
    geometry.setAttribute('pool',new Float32BufferAttribute(local,4))
    const water = new ShaderMaterial({
      name: 'RainPools',
      transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -3,
      uniforms: {
        seconds: this.time,
        sunDir: { value: this.sunDir },
        sunTint: { value: this.sunTint },
        horizon: { value: this.horizon },
        skyPhoto:this.sky,
        rain: { value: wet ? 1 : 0 },
      },
      vertexShader: `
        attribute vec4 pool;
        varying mediump vec4 patchData;
        varying mediump vec3 up;
        varying highp vec3 eye;
        void main() {
          patchData = pool;
          up = normal;
          vec4 world = modelMatrix * vec4(position, 1.0);
          eye = cameraPosition - world.xyz;
          gl_Position = projectionMatrix * viewMatrix * world;
        }`,
      fragmentShader: `
        precision mediump float;
        varying mediump vec4 patchData;
        varying mediump vec3 up;
        varying highp vec3 eye;
        uniform highp float seconds;
        uniform float rain;
        uniform highp sampler2D skyPhoto;
        uniform vec3 sunDir;
        uniform vec3 sunTint;
        uniform vec3 horizon;

        // Each finite wave packet dies before reaching the next cell.
        vec2 rings(vec2 p, float t) {
          vec2 cell = floor(p);
          float seed = fract(dot(cell, vec2(0.387, 0.673)) + patchData.w);
          vec2 delta = fract(p) - 0.5 + 0.18 * (fract(seed * vec2(7.1, 4.7)) - 0.5);
          float r = max(length(delta), 0.001);
          float age = fract(t + seed);
          float phase = r - age * 0.38;
          float envelope = (1.0 - smoothstep(0.0, 0.10, abs(phase))) *
                           smoothstep(0.0, 0.15, age) * (1.0 - smoothstep(0.63, 1.0, age));
          return (delta / r) * cos(phase * 96.0) * envelope;
        }

        void main() {
          vec2 p = patchData.xy;
          vec2 drops = rings(p * 1.64, fract(seconds * 1.25))
                     + rings(p * 2.17 + vec2(2.2, 0.52), fract(seconds * 1.625));
          vec2 wind = cos(p.yx * vec2(8.4, 12.1) + 6.283185 * fract(seconds * vec2(0.25, 0.375)));
          vec2 slope = drops * mix(0.006, 0.098, rain) + wind * 0.014;
          vec3 n = normalize(up + vec3(slope.x, 0.0, slope.y));
          vec3 v = eye * inversesqrt(max(dot(eye, eye), 0.0001));
          vec3 reflected = reflect(-v, n);
          float grazing = 1.0 - clamp(dot(n, v), 0.0, 1.0);
          float fresnel = 0.02 + 0.98 * pow(max(grazing, 0.0001), 5.0);
          float shine = pow(clamp(dot(reflected, sunDir), 0.0001, 1.0), 96.0);
          vec3 sky = mix(horizon*1.6,vec3(.19,.41,.67),smoothstep(.0,.48,reflected.y));
          vec2 uv=vec2(atan(reflected.z,reflected.x)*.15915494+.5,asin(clamp(reflected.y,.0,1.))*.31830989+.5);
          vec3 hdr=texture2D(skyPhoto,uv).rgb;
          sky=mix(sky,1.63*hdr/(1.+hdr),.62);
          float trees=sin(reflected.x*43.)*sin(reflected.z*28.)*.07+.113;
          sky*=mix(.28,1.,smoothstep(trees-.04,trees+.04,reflected.y));
          vec3 ground = mix(vec3(0.056, 0.069, 0.075), vec3(0.041, 0.038, 0.032), rain);
          vec3 color = mix(ground, sky, .18+.82*fresnel) + sunTint * shine * mix(2.4, 0.42, rain);
          float edge = patchData.z + .084*sin(p.x*6.+p.y*4.)+.044*cos(p.y*7.);
          float feather = smoothstep(.13,.24,edge);
          float distanceFade = 1.0 - smoothstep(55.0, 145.0, length(eye));
          gl_FragColor = vec4(color, feather * distanceFade * (.92 + fresnel*.08));
        }`,
    })
    this.mesh = new Mesh(geometry,water)
    this.mesh.renderOrder = 1
  }

  // Baked into the road mesh only. Water retention extends beyond the
  // contact ellipse, with a wide enough falloff for the 3 m ribbon spacing.
  wetness(x: number, z: number) {
    let wet = 0
    for (const p of this.pools) {
      const dx = x-p.x, dz = z-p.z
      if (Math.abs(dx)>12 || Math.abs(dz)>12) continue
      const u = (dx*p.tz-dz*p.tx)/(p.width+3.2)
      const v = (dx*p.tx+dz*p.tz)/(p.length+4.3)
      const f = Math.min(1,Math.max(0,(1-u*u-v*v)*1.55))
      wet = Math.max(wet,f*f*(3-2*f))
    }
    return wet
  }

  samplePuddle(x: number, z: number) {
    for (let i = 0; i < this.pools.length; i++) {
      const p = this.pools[i]!, dx = x-p.x, dz = z-p.z
      if (Math.abs(dx) > 8 || Math.abs(dz) > 8) continue
      const u = (dx*p.tz-dz*p.tx)/p.width, v = (dx*p.tx+dz*p.tz)/p.length
      if (u*u+v*v < 1) return Math.min(.72, (1-u*u-v*v)*1.42)
    }
    return 0
  }
}
