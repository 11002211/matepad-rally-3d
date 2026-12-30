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
  const pipe = exhaust(ctx,output)
  let gear=1, cut=0, rpm=950, loaded=false
  function update(car:CarPhysics, throttle:boolean, dt:number) {
    const shift=car.gear!==gear
    const downshift = car.gear>0 && car.gear<gear
    const lift = loaded && !throttle && rpm>4600 && car.gear>0
    if (lift || downshift) pipe.fire(rpm)
    loaded=throttle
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
    return shift && !downshift
  }
  function dispose() {
    pipe.dispose()
    for (const v of [low,firing,edge,intake]) {
      v.osc.stop()
      v.osc.disconnect()
      v.gain.disconnect()
    }
    mix.disconnect()
    grit.disconnect()
    filter.disconnect()
  }
  return {update,dispose}
}

// A continuous filtered noise source and a silent resonator share the engine
// bus. Only envelope changes are scheduled on a qualifying throttle edge.
function exhaust(ctx: AudioContext, output: GainNode) {
  const source = ctx.createBufferSource()
  const noise = ctx.createBuffer(1,Math.floor(ctx.sampleRate*.37),ctx.sampleRate)
  const samples = noise.getChannelData(0)
  for (let i=0;i<samples.length;i++) samples[i] = Math.random()*2-1
  source.buffer = noise
  source.loop = true
  const band = ctx.createBiquadFilter()
  band.type = 'bandpass'
  band.frequency.value = 1950
  band.Q.value = 1.24
  const crack = ctx.createGain(), bass = ctx.createGain()
  crack.gain.value = bass.gain.value = 0
  const resonance = ctx.createOscillator()
  resonance.frequency.value = 78
  source.connect(band).connect(crack).connect(output)
  resonance.connect(bass).connect(output)
  source.start()
  resonance.start()
  let ready = 0
  function fire(rpm: number) {
    const t = ctx.currentTime
    if (t<ready) return
    ready = t+.32
    const load = Math.min(1,Math.max(.45,rpm/6800))
    const pop = crack.gain, body = bass.gain
    pop.setValueAtTime(0,t)
    pop.linearRampToValueAtTime(.91*load,t+.002)
    pop.exponentialRampToValueAtTime(.001,t+.049)
    pop.linearRampToValueAtTime(.24*load,t+.054)
    pop.exponentialRampToValueAtTime(.0001,t+.104)
    pop.linearRampToValueAtTime(0,t+.11)
    resonance.frequency.setValueAtTime(117,t)
    resonance.frequency.exponentialRampToValueAtTime(48,t+.12)
    body.setValueAtTime(0,t)
    body.linearRampToValueAtTime(.43*load,t+.006)
    body.exponentialRampToValueAtTime(.0001,t+.16)
    body.linearRampToValueAtTime(0,t+.17)
  }
  function dispose() {
    source.stop()
    resonance.stop()
    source.disconnect()
    resonance.disconnect()
    band.disconnect()
    crack.disconnect()
    bass.disconnect()
  }
  return {fire,dispose}
}
