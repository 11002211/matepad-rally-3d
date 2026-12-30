import { TrackStorage, type StorageLike } from './leaderboards'

export interface Origin { x: number; y: number; z: number }
export interface Pose extends Origin { yaw: number }
export const ghostHz=6
export const maxGhostChars=64*1024
const bytesPerFrame=8
const headerBytes=96
const maxFrames=Math.floor((maxGhostChars/4*3-headerBytes)/bytesPerFrame)
const magic=0x3147524d // MRG1. All fields little-endian.
const yawScale=32767/Math.PI
const tau=Math.PI*2

function delta(angle: number) {
  return angle-tau*Math.round(angle/tau)
}

function finite(o: Origin) {
  return Number.isFinite(o.x) && Number.isFinite(o.y) && Number.isFinite(o.z)
}

// Never coerce a coordinate outside the available 0.1 m envelope to Int16.
// Reserve -32768 so yaw is symmetric even at the ±pi wrap.
function pack(out: Int16Array,i: number,o: Origin,x: number,y: number,z: number,yaw: number) {
  const dx=Math.round((x-o.x)*10)
  const dy=Math.round((y-o.y)*10)
  const dz=Math.round((z-o.z)*10)
  const a=Math.round(delta(yaw)*yawScale)
  if (!(Math.max(Math.abs(dx),Math.abs(dy),Math.abs(dz),Math.abs(a))<=32767)) return false
  out[i]=dx
  out[i+1]=dy
  out[i+2]=dz
  out[i+3]=a
  return true
}

function countAt(seconds: number) {
  // Frames are sampled on [0, duration). A separate terminal pose in the
  // header covers the final partial interval right up to the finish gate.
  return Math.ceil(seconds*ghostHz-1e-8)
}

export class GhostRecorder {
  private readonly samples=new Int16Array(maxFrames*4)
  private readonly terminal=new Int16Array(4)
  private readonly previous: Pose={x:0,y:0,z:0,yaw:0}
  private elapsed=0
  private count=0
  private active=false

  constructor(private readonly origin: Origin,private readonly vehicle: string) {}

  start(pose: Pose) {
    this.count=0
    this.elapsed=0
    this.active=finite(this.origin)
    this.record(0,pose)
  }

  invalidate() {
    this.active=false
  }

  record(seconds: number,pose: Pose) {
    if (!this.active) return
    if (!finite(pose) || !Number.isFinite(pose.yaw) || !Number.isFinite(seconds) ||
        seconds<this.elapsed || countAt(seconds)>maxFrames) {
      this.invalidate()
      return
    }
    const prev=this.previous
    while (this.count<maxFrames && this.count<=seconds*ghostHz+1e-8) {
      const t=seconds===this.elapsed ? 1 :
        Math.min(1,(this.count/ghostHz-this.elapsed)/(seconds-this.elapsed))
      if (!pack(this.samples,this.count*4,this.origin,
        prev.x+(pose.x-prev.x)*t,prev.y+(pose.y-prev.y)*t,prev.z+(pose.z-prev.z)*t,
        prev.yaw+delta(pose.yaw-prev.yaw)*t)) {
        this.invalidate()
        return
      }
      this.count++
    }
    prev.x=pose.x
    prev.y=pose.y
    prev.z=pose.z
    prev.yaw=pose.yaw
    this.elapsed=seconds
  }

  encode(seconds: number,finish: Pose=this.previous): string | null {
    if (!this.active || !Number.isFinite(seconds) || seconds<=0 ||
        !/^[a-zA-Z0-9_-]{1,47}$/.test(this.vehicle)) return null
    const count=countAt(seconds)
    if (count<1 || count>maxFrames || Math.abs(seconds-this.elapsed)>1/ghostHz+.00001) return null
    if (seconds>this.elapsed) this.record(seconds,finish)
    if (!this.active || this.count<count) return null

    // Keep terminal XYZYaw at byte 88 immediately before the streamed frames.
    const raw=new Uint8Array(headerBytes+count*bytesPerFrame)
    const data=new DataView(raw.buffer)
    data.setUint32(0,magic,true)
    data.setUint32(4,count,true)
    data.setFloat64(8,seconds,true)
    data.setFloat64(16,this.origin.x,true)
    data.setFloat64(24,this.origin.y,true)
    data.setFloat64(32,this.origin.z,true)
    for (let i=0;i<this.vehicle.length;i++) raw[40+i]=this.vehicle.charCodeAt(i)
    if (!pack(this.terminal,0,this.origin,finish.x,finish.y,finish.z,finish.yaw)) return null
    for (let i=0;i<4;i++) data.setInt16(88+i*2,this.terminal[i]!,true)
    for (let i=0;i<count*4;i++) data.setInt16(headerBytes+i*2,this.samples[i]!,true)
    let binary=''
    for (let i=0;i<raw.length;i++) binary+=String.fromCharCode(raw[i]!)
    return btoa(binary)
  }
}

export class GhostLap {
  private constructor(readonly vehicle: string,readonly duration: number,readonly count: number,
    private readonly origin: Origin,private readonly samples: Int16Array) {}

  static decode(encoded: string | null): GhostLap | null {
    if (!encoded || encoded.length>maxGhostChars || encoded.length%4!==0) return null
    try {
      const raw=atob(encoded)
      if (raw.length<headerBytes+bytesPerFrame) return null
      const bytes=new Uint8Array(raw.length)
      for (let i=0;i<bytes.length;i++) bytes[i]=raw.charCodeAt(i)
      const data=new DataView(bytes.buffer)
      if (data.getUint32(0,true)!==magic) return null
      const count=data.getUint32(4,true), duration=data.getFloat64(8,true)
      if (bytes.length!==headerBytes+bytesPerFrame*count || count!==countAt(duration)) return null
      const origin={x:data.getFloat64(16,true),y:data.getFloat64(24,true),z:data.getFloat64(32,true)}
      const vehicle=raw.slice(40,88).split('\0',1)[0]!
      if (!finite(origin) || !/^[a-zA-Z0-9_-]{1,47}$/.test(vehicle)) return null
      const samples=new Int16Array((count+1)*4)
      for (let i=0;i<count*4;i++) samples[i]=data.getInt16(headerBytes+i*2,true)
      for (let i=0;i<4;i++) samples[count*4+i]=data.getInt16(88+i*2,true)
      return new GhostLap(vehicle,duration,count,origin,samples)
    } catch { return null }
  }

  pose(seconds: number,out: Pose) {
    if (!(seconds>=0 && seconds<=this.duration)) return false
    const i=Math.min(this.count-1,Math.floor(seconds*ghostHz)), k=i*4
    const t=(seconds-i/ghostHz)/(Math.min(this.duration,(i+1)/ghostHz)-i/ghostHz)
    const data=this.samples
    out.x=this.origin.x+(data[k]!+(data[k+4]!-data[k]!)*t)*.1
    out.y=this.origin.y+(data[k+1]!+(data[k+5]!-data[k+1]!)*t)*.1
    out.z=this.origin.z+(data[k+2]!+(data[k+6]!-data[k+2]!)*t)*.1
    out.yaw=(data[k+3]!/yawScale)+delta((data[k+7]!-data[k+3]!)/yawScale)*t
    return true
  }
}

export class GhostStore {
  private readonly storage: TrackStorage
  constructor(track: string,test: boolean,store?: StorageLike) {
    this.storage=new TrackStorage(track,test,store)
  }

  load() {
    return GhostLap.decode(this.storage.read('ghost'))
  }

  save(encoded: string) {
    if (encoded.length>maxGhostChars) return false
    const lap=GhostLap.decode(encoded)
    if (!lap || (this.load()?.duration ?? Infinity)<=lap.duration) return false
    return this.storage.write('ghost',encoded)
  }
}
