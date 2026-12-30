export interface AeroSpec {
  cd:number
  area:number
  clFront:number
  clRear:number
}

// SI units, positive Cl denotes downward force. Pitch is relative to the
// road so a steady climb does not shift the center of pressure.
export class Aero {
  drag = 0
  front = 0
  rear = 0
  constructor(readonly spec:AeroSpec) {}

  pressureArea(speed2:number) {
    return .5*1.225*this.spec.area*speed2
  }

  update(speed2:number, pitch:number) {
    const qA = this.pressureArea(speed2)
    const f = this.spec.clFront, r = this.spec.clRear
    const shift = Math.max(-.18,Math.min(.18,1.8*pitch))*(f+r)
    this.drag = qA*this.spec.cd
    this.front = qA*(f-shift)
    this.rear = qA*(r+shift)
  }
}
