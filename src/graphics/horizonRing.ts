import { BufferGeometry, DoubleSide, Float32BufferAttribute, Mesh, ShaderMaterial, type Color,
  type Texture, type Vector3 } from 'three'
import type { TrackId } from '../config/modes'

// Two continuous mountain ranges. Each rib runs down to a projecting toe,
// so the ravines catch actual directional light and retain a dark lee side.
export function horizonRing(id:TrackId,fog:Color,sunDir:Vector3,noise:Texture,pc:boolean) {
  const snow=id==='snowyMountain', rains=id==='rainyMudForest', gold=id==='sunsetAsphaltMeadow'
  const segments=pc ? 1024 : 640, rows=pc ? 19 : 13
  const positions:number[]=[], indices:number[]=[], slopes:number[]=[]
  const scale=snow ? .303 : gold ? .195 : rains ? .245 : .285
  const seed=gold ? 4 : rains ? 19 : snow ? 33 : 71
  for (let layer=0;layer<2;layer++) {
    const offset=positions.length/3
    for (let i=0;i<segments;i++) {
      const a=Math.PI*2*i/segments
      const phase=seed+layer*3.83
      const x=Math.sin(a), z=Math.cos(a)
      const crest=.83+.195*Math.sin(4*a+phase)+.143*Math.cos(9*a+phase)
        +.083*Math.sin(19*a)+.051*Math.cos(37*a-phase)+.037*Math.cos(79*a)+.018*Math.sin(167*a)
      const sunValley=gold ? .44*Math.exp(-16*((x-sunDir.x)**2+(z-sunDir.z)**2)) : 0
      for (let j=0;j<=rows;j++) {
        const q=j/rows, b=a+.038*(1-q)*Math.sin(13*a+phase)
        const ridge=.48*Math.cos(b*24+phase)+.23*Math.sin(b*57+q*3)+
          .14*Math.sin(b*98-q*4)+.109*Math.cos(b*175+q*11)+.065*Math.sin(b*311+q*9)
        const r=248+layer*103+q*86-24*ridge
        const h=scale*(crest+.29*layer-sunValley)+.037*ridge
        const y=h*q-(1-q)*.104
        positions.push(x*r,r*y,z*r)
        slopes.push(a*52,y*126,layer,ridge)
        if (j===rows) continue
        const k=offset+i*(rows+1)+j, l=offset+((i+1)%segments)*(rows+1)+j
        indices.push(k,l,k+1,k+1,l,l+1)
      }
    }
  }
  const geometry=new BufferGeometry()
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3))
  geometry.setAttribute('slopeData',new Float32BufferAttribute(slopes,4))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const material=new ShaderMaterial({
    side:DoubleSide,
    uniforms:{
      fogTint:{value:fog},sunDir:{value:sunDir},grain:{value:noise},
      snowLine:{value:snow ? .162 : rains ? .49 : gold ? .314 : .29},
      forest:{value:rains ? 1 : 0}, sunset:{value:gold ? 1 : 0},
    },
    vertexShader:`
      attribute vec4 slopeData;
      varying vec4 slope;
      varying vec3 face;
      varying vec3 local;
      void main() {
        slope=slopeData;
        face=normal;
        local=position;
        vec4 clip=projectionMatrix*modelViewMatrix*vec4(position,1.);
        gl_Position=clip;
      }`,
    fragmentShader:`
      varying vec4 slope;
      varying vec3 face;
      varying vec3 local;
      uniform vec3 fogTint,sunDir;
      uniform sampler2D grain;
      uniform float snowLine,forest,sunset;
      float n(vec2 p){return texture2D(grain,p/256.).r-.5;}
      void main() {
        vec2 uv=vec2(local.x+local.z*.48,local.y+local.z*.31);
        float bed=n(uv*.29)+.42*n(uv*.93)+.27*n(uv*2.51);
        float strata=n(uv*vec2(.51,2.7)+bed*1.5);
        vec3 N=normalize(face);
        if(dot(N,local)>0.) N=-N;
        float elevation=slope.y/126.;
        float sun=clamp(dot(N,sunDir)*.86+.31+.24*bed+.17*strata,.0,1.);
        float pine=1.-smoothstep(.015,.18+forest*.11,elevation+bed*.067);
        vec3 rock=mix(vec3(.052,.081,.145),vec3(.44,.39,.325),sun);
        rock=mix(rock,vec3(.026,.088,.064)*(.48+sun),pine);
        float ice=smoothstep(snowLine-.015,snowLine+.024,elevation+.09*bed+.051*N.y+.031*strata);
        vec3 albedo=mix(rock,mix(vec3(.185,.31,.53),vec3(1.02,1.,.89),sun),ice);
        albedo*=mix(vec3(1.),vec3(1.48,.92,.59),sun*sunset);
        albedo*=clamp(.85+bed*.36+strata*.3+slope.w*.26,.38,1.42);
        float mist=mix(.89,.12+.22*slope.z+.21*forest,smoothstep(-.035,.28,elevation));
        gl_FragColor=vec4(mix(albedo,fogTint,mist),1.);
      }`,
  })
  const mesh=new Mesh(geometry,material)
  mesh.frustumCulled=false
  mesh.renderOrder=8
  return mesh
}
