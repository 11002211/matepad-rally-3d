import type { CarPhysics } from '../physics/carPhysics'

export function engineSynth(ctx:AudioContext, output:GainNode) {
  const mix=ctx.createGain(), grit=ctx.createWaveShaper(), filter=ctx.createBiquadFilter()
  const curve=new Float32Array(512)
  for (let i=0;i<curve.length;i++) curve[i]=Math.tanh((i/511-.5)*4)
  grit.curve=curve
  filter.type='lowpass'
  mix.gain.value=.3
  mix.connect(grit).connect(filter).connect(output)
  function voice(wave:OscillatorType, volume:number) {
    const osc=ctx.createOscillator(), gain=ctx.createGain()
    osc.type=wave
    gain.gain.value=volume
    osc.connect(gain).connect(mix)
    osc.start()
    return {osc,gain}
  }
  const low=voice('triangle',.64), firing=voice('sawtooth',.45)
  const edge=voice('square',.14), intake=voice('sine',0)
  let gear=1, cut=0, rpm=950
  return (car:CarPhysics, throttle:boolean, dt:number)=>{
    const shift=car.gear!==gear
    gear=car.gear
    cut=shift?.125:Math.max(0,cut-dt)
    rpm+=(Math.min(8000,car.rpm)-rpm)*Math.min(1,dt*17)
    const hz=rpm/60*(1-cut*1.6)
    low.osc.frequency.value=hz
    firing.osc.frequency.value=hz*2.01
    edge.osc.frequency.value=hz*4
    intake.osc.frequency.value=500+hz*11
    intake.gain.gain.value=Math.max(0,rpm-3600)*.000016*(throttle?1:.16)
    filter.frequency.value=190+rpm*(throttle?.39:.19)
    mix.gain.value=(throttle?.52:.32)*(1-cut*5)
    return shift
  }
}
