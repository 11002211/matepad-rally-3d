import { Float32BufferAttribute, MeshStandardMaterial, Vector4,
  type Mesh } from 'three'

// Evaluate the crack field in undeformed coordinates on the actual panes.
// Four local impact seeds stay attached when the metal folds around them.
const cracks=`
  varying vec3 pane;
  uniform vec4 scars[4];
  float shard(vec2 p) {
    return fract(sin(dot(p,vec2(15.43,71.61)))*4321.564);
  }
  float fracture(vec2 d, float strength) {
    float r=length(d);
    float a=atan(d.y,d.x+.00001);
    float spoke=a*2.54648+.13*sin(48.*r+sin(a*6.)*5.)+.08*sin(a*11.+r*106.);
    float ring=r*20.+.38*sin(a*5.)+.12*sin(a*17.+r*25.);
    vec2 id=floor(vec2(spoke,ring));
    float span=(.35+.85*strength)*(.48+.49*shard(vec2(id.x,1.)));
    float aa=clamp(fwidth(r),.0004,.012);
    float seam=abs(fract(spoke)-.5)*max(r,.018)*.393;
    float web=abs(fract(ring)-.5)*.05;
    float fine=1.-smoothstep(.001,.002+aa,seam);
    fine=max(fine,(1.-smoothstep(.0006,.0016+aa,web))*step(.49,shard(id)));
    return max(1.-smoothstep(.008,.051,r),fine*(1.-smoothstep(.36*span,span,r)));
  }
`

export class Fractures {
  private readonly scars=Array.from({length:4},()=>new Vector4(0,0,0,0))
  private readonly materials:MeshStandardMaterial[]=[]
  private roof=0

  fit(mesh:Mesh) {
    if (!/glass|windshield|window/i.test(mesh.name) || /headlight|taillight|reverse|brakelight|lamp|blinker|indicator/i.test(mesh.name) ||
      !(mesh.material instanceof MeshStandardMaterial)) return
    const m=mesh.material.clone()
    mesh.material=m
    this.materials.push(m)
    const geo=mesh.geometry, p=geo.getAttribute('position')
    const rest=new Float32BufferAttribute(p.count*3,3)
    for (let i=0;i<p.count;i++) {
      rest.setXYZ(i,p.getX(i),p.getY(i),p.getZ(i))
      this.roof=Math.max(this.roof,p.getY(i))
    }
    geo.setAttribute('paneOrigin',rest)
    m.customProgramCacheKey=()=> 'safety-glass-v1'
    m.onBeforeCompile=shader=>{
      const start='#include <begin_vertex>', end='#include <opaque_fragment>'
      if (!shader.vertexShader.includes(start)||!shader.fragmentShader.includes(end))
        throw Error('Unexpected glass shader layout')
      shader.uniforms.scars={value:this.scars}
      shader.vertexShader='attribute vec3 paneOrigin; varying vec3 pane;\n'+
        shader.vertexShader.replace(start,start+'\npane=paneOrigin;')
      shader.fragmentShader=cracks+shader.fragmentShader.replace(end,`
        float cracks=0.;
        float loss=0.;
        for(int i=0;i<4;i++){
          vec4 hit=scars[i];
          if(hit.w<=0.) continue;
          vec3 rel=pane-hit.xyz;
          bool wind=i<2;
          vec2 xy=wind ? vec2(rel.x,rel.y*1.38) : rel.zy;
          float side=wind ? pane.z : pane.x;
          float valid=step(.09,(i==0 || i==2) ? side : -side);
          valid*=smoothstep(-.39,-.24,rel.y);
          float cut=fracture(xy,hit.w)*valid;
          cracks=max(cracks,cut);
          if (!wind && hit.w>.68) {
            float hole=length(xy)+.063*shard(floor(xy*33.));
            loss=max(loss,valid*(1.-step((hit.w-.68)*1.32,hole)));
          }
        }
        if(loss>.5) discard;
        outgoingLight=mix(outgoingLight,vec3(.86,1.09,1.23),cracks*.87);
        diffuseColor.a=max(diffuseColor.a,cracks);
        ${end}`)
    }
  }

  hit(zone:'front'|'rear'|'left'|'right',severity:number,x:number,z:number) {
    if (severity<.16) return
    const k=zone==='front' ? 0 : zone==='rear' ? 1 : zone==='left' ? 2 : 3
    const h=this.scars[k]!
    if (h.w===0) {
      const u=Math.max(-.45,Math.min(.45,x))
      const along=Math.max(-.58,Math.min(.18,z))
      h.set(u,this.roof-.215,along,0)
    }
    h.w=severity
  }

  reset() { for (let i=0;i<4;i++) this.scars[i]!.w=0 }
  dispose() { for (const m of this.materials) m.dispose() }
}
