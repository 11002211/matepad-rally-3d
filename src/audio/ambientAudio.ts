import type { TrackId } from '../config/modes'

// Build the weather once per session. Rain transients are baked into a cyclic
// noise bed so individual drops never create audio nodes during play.
export function ambientAudio(ctx: AudioContext, output: GainNode, track: TrackId) {
  const rain = track==='rainyMudForest', alpine = track==='snowyMountain'
  const rate = ctx.sampleRate
  const buffer = ctx.createBuffer(1,rate*6,rate)
  const data = buffer.getChannelData(0)
  for (let i=0;i<data.length;i++) data[i] = Math.random()*2-1
  const noise = ctx.createBufferSource()
  noise.buffer = buffer
  noise.loop = true
  function layer(type: BiquadFilterType, hz: number, q: number, level: number) {
    const filter = ctx.createBiquadFilter()
    filter.type = type
    filter.frequency.value = hz
    filter.Q.value = q
    const gain = ctx.createGain()
    gain.gain.value = level
    noise.connect(filter).connect(gain).connect(output)
    return {filter,gain}
  }

  const rush = layer('lowpass',320,-3,0)
  const bed = rain ? layer('bandpass',3650,.72,.072)
    : alpine ? layer('bandpass',630,5,.17) : layer('lowpass',490,-2,.115)
  const drops = rain ? ctx.createBufferSource() : undefined
  if (drops) {
    const patter = ctx.createBuffer(1,rate*5,rate)
    const samples = patter.getChannelData(0)
    const span = Math.floor(rate*.032)
    for (let d=0;d<330;d++) {
      const start = Math.floor(Math.random()*(samples.length-span))
      const pitch = (900+Math.random()*2400)*2*Math.PI/rate
      const gain = .012+Math.random()*.048
      for (let i=0;i<span;i++) {
        const t = i/span
        samples[start+i]! += gain*Math.exp(-8*t)*Math.sin(i*pitch*(1+.22*t))
      }
    }
    drops.buffer = patter
    drops.loop = true
    drops.connect(output)
    drops.start()
  }
  noise.start()
  let intensity = 0
  function update(speed:number, dt:number) {
    // 60 to 230 km/h, with smooth entry and lag across shifts.
    const v = Math.max(0,Math.min(1,(speed*3.6-60)/170))
    intensity += (v*v*(3-2*v)-intensity)*(1-Math.exp(-dt*4))
    rush.filter.frequency.value = 320+intensity*1340
    rush.gain.gain.value = intensity*.43
    const t = ctx.currentTime
    const gust = .5+.31*Math.sin(t*.79)+.19*Math.sin(t*1.69)
    if (alpine) {
      bed.filter.frequency.value = 480+260*gust
      bed.gain.gain.value = .11+.16*gust
    } else if (rain) {
      bed.gain.gain.value = .049+.025*gust
    } else {
      bed.filter.frequency.value = 370+260*gust
      bed.gain.gain.value = .072+.082*gust
    }
  }
  function dispose() {
    noise.stop()
    noise.disconnect()
    drops?.stop()
    drops?.disconnect()
    rush.filter.disconnect()
    rush.gain.disconnect()
    bed.filter.disconnect()
    bed.gain.disconnect()
  }
  return {update,dispose}
}
