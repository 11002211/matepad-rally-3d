import { DataTexture, LinearFilter, RepeatWrapping } from 'three'
import type { Wheel } from '../physics/suspension'

// Track-relative atlas. Retain every pass until the stage is unloaded.
// One row spans 16 metres across the road. RGB stores compacted depth,
// displaced banks and snow fraction. Only touched rows go back to WebGL.
const width=128, rows=4096
export class Ruts {
  private readonly data=new Uint8Array(width*rows*4)
  readonly map=new DataTexture(this.data,width,rows)
  private readonly queued=new Uint8Array(rows)
  private readonly ranges=Array.from({length:rows},(_,i)=>({start:i*width*4,count:width*4}))
  private readonly pending=new Uint16Array(rows)
  private count=0

  constructor() {
    this.map.wrapT=RepeatWrapping
    this.map.minFilter=this.map.magFilter=LinearFilter
    this.map.needsUpdate=true
  }

  // Sample the same texel centres as the shader, including the lap seam.
  // Store pressure separately from nominal road height. Suspension filters
  // the resulting floor offset so rut edges cannot cause impulse spikes.
  pressure(t:number,d:number) {
    if (Math.abs(d)>7.5) return 0
    const x=d*8+64,y=t*rows,i=Math.floor(x),j=Math.floor(y)
    const a=4*((j%rows)*width+i), b=4*(((j+1)%rows)*width+i)
    const low=this.data[a]!*(1-x+i)+this.data[a+4]!*(x-i)
    const high=this.data[b]!*(1-x+i)+this.data[b+4]!*(x-i)
    return (low+(high-low)*(y-j))/255
  }

  stamp(w:Wheel) {
    const q=w.q, snow=q.surface==='snow'
    if ((!snow && q.surface!=='mud') || !w.load || Math.abs(q.distance)>7.3) return
    const row=Math.round(q.progress*rows)%rows
    const col=q.distance*8+64
    const strength=Math.min(1,.54+Math.abs(w.tire.slipRatio)*.82+w.load/w.preload*.23)
    const center=Math.floor(col)
    let changed=false
    for (let x=center-3;x<=center+3;x++) {
      const index=(row*width+x)*4, d=Math.abs(x-col)
      const depth=Math.round(255*strength*Math.max(0,Math.min(1,1.68-d)))
      const berm=Math.round(235*Math.max(0,1-Math.abs(d-1.85)))
      if (depth<=this.data[index]! && berm<=this.data[index+1]!) continue
      this.data[index]=Math.max(this.data[index]!,depth)
      this.data[index+1]=Math.max(this.data[index+1]!,berm)
      this.data[index+2]=snow ? 255 : 0
      changed=true
    }
    if (changed && !this.queued[row]) {
      this.queued[row]=1
      this.pending[this.count++]=row
    }
  }

  flush() {
    if (!this.count) return
    for (let i=0;i<this.count;i++) {
      const row=this.pending[i]!
      this.queued[row]=0
      const span=this.ranges[row]!
      span.count=width*4
      this.map.updateRanges.push(span)
    }
    this.map.needsUpdate=true
    this.count=0
  }
}
