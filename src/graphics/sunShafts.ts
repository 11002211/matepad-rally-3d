import {
  AdditiveBlending, Color, InstancedMesh, Matrix4, PlaneGeometry, ShaderMaterial, Vector3,
} from 'three'
import type { TrackId } from '../config/modes'

const skies = {
  sunsetAsphaltMeadow: [0xffb666,.098],
  rainyMudForest: [0xafcce6,.032],
  snowyMountain: [0xdbf5ff,.078],
  mixedRally: [0xffedcb,.062],
} as const

// The four cards occupy one plane perpendicular to the sun azimuth. The
// horizontal distance to every vertex is at least 316 m, even in a hairpin.
export function sunShafts(id: TrackId, sunDir: Vector3) {
  const [color,opacity] = skies[id]
  const material = new ShaderMaterial({
    name:'Far sun veils',transparent:true,depthWrite:false,blending:AdditiveBlending,
    uniforms:{ tint:{value:new Color(color)}, opacityCap:{value:opacity} },
    vertexShader:`
      varying mediump vec2 card;
      varying mediump float viewFade;
      varying mediump float altitude;
      void main() {
        vec3 ray = (instanceMatrix*vec4(position,1.)).xyz;
        vec3 eye = mat3(viewMatrix)*ray;
        card = uv;
        viewFade = smoothstep(.36,.94,-normalize(eye).z);
        altitude = normalize(ray).y;
        gl_Position = projectionMatrix*vec4(eye,1.);
      }`,
    fragmentShader:`
      precision mediump float;
      uniform vec3 tint;
      uniform float opacityCap;
      varying mediump vec2 card;
      varying mediump float viewFade;
      varying mediump float altitude;
      void main() {
        float x = abs(card.x*2.-1.);
        float feather = 1.-smoothstep(0.,1.,x);
        float horizon = smoothstep(.025,.21,altitude)*smoothstep(0.,.43,card.y);
        float veil = horizon*(1.-smoothstep(.36,1.,card.y));
        float alpha = min(.10,opacityCap*viewFade*feather*feather*veil);
        gl_FragColor = vec4(tint,alpha);
      }`,
  })
  const mesh = new InstancedMesh(new PlaneGeometry(1,1),material,4)
  mesh.name = 'Sun shafts'
  mesh.frustumCulled = false
  mesh.renderOrder = -990
  const distance = 316
  const axis = new Vector3(sunDir.x,0,sunDir.z).normalize()
  const side = new Vector3(-axis.z,0,axis.x)
  const sourceY = distance*sunDir.y/Math.hypot(sunDir.x,sunDir.z)
  const matrix = new Matrix4()
  // Limit convergence so even at the top (1.05 * 226 m) the smallest
  // spacing is 50 * (1 - .25 * 1.05) > 36 m. Adjacent footprints never
  // overlap, keeping the additive sum within the single-card opacity cap.
  const cards = [[-94,42,.99],[-37,36,.88],[14,32,1.05],[64,38,.94]] as const
  for (let i=0;i<cards.length;i++) {
    const [offset,width,scale] = cards[i]!
    const height = Math.min(226,sourceY+38)*scale
    const shear = -.25*offset*height/Math.max(226,sourceY)
    const center = offset+shear*.5
    matrix.set(
      side.x*width,side.x*shear,-axis.x,axis.x*distance+side.x*center,
      0,height,0,height*.5,
      side.z*width,side.z*shear,-axis.z,axis.z*distance+side.z*center,
      0,0,0,1,
    )
    mesh.setMatrixAt(i,matrix)
  }
  return mesh
}
