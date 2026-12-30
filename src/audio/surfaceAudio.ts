import type { CarPhysics } from '../physics/carPhysics'

export function surfaceAudio(ctx:AudioContext, fx:GainNode, ambient:GainNode) {
  const noise=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate)
  const data=noise.getChannelData(0)
  for (let i=0;i<data.length;i++) data[i]=Math.random()*2-1
  function band(bus:GainNode,hz:number,q:number) {
    const source=ctx.createBufferSource(), filter=ctx.createBiquadFilter(), gain=ctx.createGain()
    source.buffer=noise
    source.loop=true
    filter.type='bandpass'
    filter.frequency.value=hz
    filter.Q.value=q
    gain.gain.value=0
    source.connect(filter).connect(gain).connect(bus)
    source.start(0,Math.random())
    return {filter,gain:gain.gain}
  }
  const road=band(fx,900,.8), skid=band(fx,1400,12)
  const splash=band(fx,3300,.65), crunch=band(fx,850,1), thud=band(fx,100,1.2)
  const wind=band(ambient,410,.5), rain=band(ambient,5000,.6)
  let water=false, burst=0, hit=0, pop=0
  return (car:CarPhysics,dt:number,shift:boolean,impact:number)=>{
    let slip=0, depth=0
    for (let i=0;i<4;i++) {
      const w=car.wheels[i]!
      depth=Math.max(depth,w.q.water)
      if (w.load>0) slip=Math.max(slip,Math.abs(w.tire.slipAngle),Math.abs(w.tire.slipRatio)*.45)
    }
    const speed=Math.min(1,car.speed/36)
    const mat=car.wheels[0]!.q.surface
    const tarmac=mat==='asphalt' || mat==='concrete'
    road.filter.frequency.value=(tarmac?530:mat==='mud'?205:mat==='snow'?1850:3050)*(1+speed*.42)
    road.gain.value=speed*(tarmac?.09:mat==='snow'?.14:mat==='mud'?.55:.25)
    skid.filter.frequency.value=1100+320*speed+110*Math.sin(ctx.currentTime*43)
    skid.gain.value=Math.min(.56,Math.max(0,slip-.085)*3)*speed*(tarmac?1:.21)
    if (depth>0 && !water) burst=Math.min(1,speed*2)
    water=depth>0
    burst*=Math.exp(-dt*6)
    splash.gain.value=.66*burst+.19*depth*speed
    hit=Math.max(hit*Math.exp(-dt*9),Math.min(1,impact/13))
    pop=shift?.52:pop*Math.exp(-dt*32)
    crunch.gain.value=hit*.85+pop*.43
    thud.gain.value=hit*2.7+pop
    wind.gain.value=speed*speed*.3
    rain.gain.value=car.track.route.id==='rainyMudForest'?.057:0
  }
}
