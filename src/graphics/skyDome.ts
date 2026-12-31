import {
  BackSide, DataTexture, LinearFilter, Mesh, RedFormat, RepeatWrapping,
  ShaderMaterial, SphereGeometry, type Color, type Texture, type Vector3,
} from 'three'
import type { TrackId } from '../config/modes'

// One repeating noise tile serves the clouds and the mountain strata.
// Low frequencies dominate cloud cover, high ones only fray the edges.
export function weatherNoise() {
  const data=new Uint8Array(256*256)
  let seed=5421
  for (let i=0;i<data.length;i++) data[i]=(seed=Math.imul(seed,1664525)+1013904223>>>0)>>>24
  const map=new DataTexture(data,256,256,RedFormat)
  map.minFilter=map.magFilter=LinearFilter
  map.wrapS=map.wrapT=RepeatWrapping
  map.needsUpdate=true
  return map
}

export function skyDome(sunDir:Vector3,sunTint:Color,horizon:Color,id:TrackId,
  noise:Texture, sky:Texture, time:{value:number}) {
  const material = new ShaderMaterial({
    name:'Rally sky', side:BackSide, depthWrite:false,
    uniforms:{
      sunDir:{value:sunDir}, sunTint:{value:sunTint}, horizon:{value:horizon},
      wet:{value:id==='rainyMudForest' ? 1 : 0},
      dusk:{value:id==='sunsetAsphaltMeadow' ? 1 : 0},
      noiseTile:{value:noise}, photo:{value:sky}, seconds:time,
    },
    vertexShader:`
      varying vec3 ray;
      void main() {
        ray=position;
        vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*ray,1.);
        gl_Position=clip.xyww;
      }`,
    fragmentShader:`
      varying vec3 ray;
      uniform sampler2D noiseTile, photo;
      uniform float seconds, wet, dusk;
      uniform vec3 sunDir, sunTint, horizon;
      float noise2(vec2 p) {
        vec2 u=fract(p);
        return texture2D(noiseTile,(floor(p)+u*u*(3.-2.*u)+.5)/256.).r;
      }
      float clouds(vec2 p) {
        mat2 warp=mat2(1.74,1.23,-1.23,1.74);
        float f=.54*noise2(p);
        p=warp*p;
        f+=.26*noise2(p+seconds*.008);
        p=warp*p;
        f+=.13*noise2(p);
        return f+.07*noise2(warp*p);
      }
      void main() {
        vec3 d=normalize(ray);
        float y=clamp(d.y,0.,1.);
        vec2 uv=vec2(atan(d.z,d.x)*.15915494+.5,asin(y)*.31830989+.5);
        vec3 hdri=texture2D(photo,uv).rgb;
        hdri=hdri/(.8+hdri);
        float mu=clamp(dot(d,sunDir),.0001,1.);
        float bloom=pow(mu,18.);
        vec3 high=mix(vec3(.036,.19,.48),vec3(.029,.101,.294),dusk);
        vec3 low=mix(vec3(.61,.8,.95),vec3(1.1,.41,.16),dusk);
        vec3 sky=mix(low,high,smoothstep(.02,.65,y));
        sky=mix(sky,vec3(.085,.155,.225),wet*.76);
        sky=sky*(.69+.56*hdri)+.065*hdri;
        vec2 p=vec2(2.3,5.8)*d.xz/(.09+y)+vec2(.019,.008)*seconds;
        float f=clouds(p);
        float cover=smoothstep(.438-wet*.22,.68-wet*.13,f);
        cover*=smoothstep(.025,.16,y);
        float light=smoothstep(-.06,.105,f-clouds(p+sunDir.xz*.23));
        vec3 base=mix(vec3(.18,.24,.34),vec3(.078,.115,.176),wet);
        vec3 rim=mix(vec3(1.32,1.41,1.5),vec3(1.6,.75,.36),dusk);
        vec3 cloud=mix(base,rim,(.11+.79*light)*(1.-.58*wet));
        cloud+=sunTint*bloom*(1.-cover)*1.6;
        sky=mix(sky,cloud,cover);
        float core=smoothstep(.99955,.99976,mu);
        float glare=bloom*.38+pow(mu,200.)*.97+core*7.;
        sky+=sunTint*glare*(1.-.68*cover)*(1.-.92*wet);
        gl_FragColor=vec4(mix(horizon,sky,smoothstep(.0,.14,y)),1.);
      }`,
  })
  material.addEventListener('dispose',()=>noise.dispose())
  const dome=new Mesh(new SphereGeometry(1,40,24),material)
  dome.frustumCulled=false
  dome.renderOrder=100
  return dome
}
