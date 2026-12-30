import { ambientAudio } from './ambientAudio'
import type { TrackId } from '../config/modes'
import type { Settings } from '../config/settings'
import type { CarPhysics } from '../physics/carPhysics'
import { engineSynth } from './engineSynth'
import { surfaceAudio } from './surfaceAudio'

// Called synchronously by Start / Race Again while transient user activation is valid.
export function audioEngine(settings:Settings, track:TrackId) {
  if (!window.AudioContext) return
  const ctx=new AudioContext()
  const master=ctx.createGain(), limiter=ctx.createDynamicsCompressor()
  master.connect(limiter).connect(ctx.destination)
  function bus() {
    const node=ctx.createGain()
    node.gain.value=0
    node.connect(master)
    return node
  }
  const engine=bus(), fx=bus(), ambient=bus()
  const tones=bus()
  const motor = engineSynth(ctx,engine)
  // Leave the old ambient send unconnected so wind and rain are not doubled.
  const surfaces = surfaceAudio(ctx,fx,ctx.createGain())
  const weather = ambientAudio(ctx,ambient,track)
  const signal=ctx.createOscillator(), pulse=ctx.createGain()
  pulse.gain.value=0
  signal.connect(pulse).connect(tones)
  signal.start()
  let paused=false, done=false, active=false
  function resume() {
    if (!done && !paused && !document.hidden && ctx.state!=='running') void ctx.resume().catch(()=>{})
  }
  resume()
  window.addEventListener('pointerdown',resume)
  window.addEventListener('keydown',resume)
  function sync() {
    if (paused || document.hidden) void ctx.suspend().catch(()=>{})
    else resume()
  }
  document.addEventListener('visibilitychange',sync)
  function cue(hz:number,length=.15) {
    const t=ctx.currentTime
    signal.frequency.cancelScheduledValues(t)
    signal.frequency.setValueAtTime(hz,t)
    pulse.gain.cancelScheduledValues(t)
    pulse.gain.setValueAtTime(0,t)
    pulse.gain.linearRampToValueAtTime(.27,t+.009)
    pulse.gain.exponentialRampToValueAtTime(.0001,t+length)
  }
  function update(car:CarPhysics,gas:boolean,dt:number,impact:number,finished:boolean) {
    if (!active) { active=true; resume() }
    const a=settings.audio
    master.gain.value=a.master
    engine.gain.value=finished?0:a.engine*.43
    tones.gain.value=a.sfx
    fx.gain.value=finished?0:a.sfx
    ambient.gain.value=finished?0:a.ambient
    weather.update(car.speed,dt)
    const shift=motor.update(car,gas,dt)
    surfaces(car,dt,shift,impact)
  }
  function pause(value:boolean) { paused=value; sync() }
  function dispose() {
    if (done) return
    done=true
    motor.dispose()
    weather.dispose()
    signal.stop()
    signal.disconnect()
    window.removeEventListener('pointerdown',resume)
    window.removeEventListener('keydown',resume)
    document.removeEventListener('visibilitychange',sync)
    master.disconnect()
    void ctx.close().catch(()=>{})
  }
  return {update,cue,pause,dispose}
}
