// Two narrow canvases keep the centre of the image completely untouched.
// Compositing each panel at a fixed opacity caps even coincident strokes.
export function speedLines() {
  const host = document.querySelector<HTMLElement>('#drive')!
  function panel(side: 'left' | 'right') {
    const canvas = document.createElement('canvas')
    canvas.style.cssText = 'position:fixed;top:0;width:14.8vw;height:100%;opacity:.155;' +
      'pointer-events:none;contain:strict;' + side + ':0;'
    canvas.setAttribute('aria-hidden','true')
    canvas.hidden = true
    host.prepend(canvas)
    const ctx = canvas.getContext('2d')
    if (!ctx) canvas.remove()
    return ctx
  }
  const left = panel('left'), right = panel('right')
  let intensity = 0, phase = 0, last = 0

  function resize(ctx: CanvasRenderingContext2D | null) {
    if (!ctx) return
    const ratio = Math.min(1,1152/innerHeight)
    ctx.canvas.width = Math.max(1,Math.ceil(innerWidth*.148*ratio))
    ctx.canvas.height = Math.max(1,Math.ceil(innerHeight*ratio))
    ctx.strokeStyle = '#e0f0ff'
    ctx.lineWidth = Math.max(.72,ctx.canvas.height/1050)
  }

  function layout() {
    resize(left)
    resize(right)
  }
  layout()
  window.addEventListener('resize',layout)

  function draw(ctx: CanvasRenderingContext2D,mirror: boolean) {
    const w = ctx.canvas.width, h = ctx.canvas.height
    if (ctx.canvas.hidden) ctx.canvas.hidden = false
    ctx.clearRect(0,0,w,h)
    // Trace rays from the vanishing point outwards. Fade the strokes in
    // before they accelerate past the edge so none pop at the inner seam.
    for (let i=0;i<16;i++) {
      const seed = i+(mirror ? 9.7 : .21)
      const p = (phase+seed*.381966)%1
      const height = ((seed*seed*.112923+seed*.6815)%1-.5)*h
      const x = w*(1-1.18*p)
      const y = h*.5+height*(.73+p*.32)
      const length = (.09+.11*intensity)*w*(.53+p)
      ctx.globalAlpha = intensity*Math.min(1,p*3)*(.35+.57*((seed*.41)%1))
      ctx.beginPath()
      ctx.moveTo(mirror ? w-x : x,y)
      ctx.lineTo(mirror ? w-x+length : x-length,y+height*.28*length/w)
      ctx.stroke()
    }
  }

  function update(metresPerSecond: number,enabled: boolean) {
    if (!left || !right) return
    const above = metresPerSecond*3.6-140
    if (!enabled || above<=0 || document.hidden) {
      if (!left.canvas.hidden) left.canvas.hidden = right.canvas.hidden = true
      last = intensity = 0
      return
    }
    const now = performance.now()
    const dt = last===0 ? .016 : Math.min(.05,(now-last)*.001)
    last = now
    const speed = Math.min(1,above/48)
    intensity += (speed*speed*(3-2*speed)-intensity)*(1-Math.exp(-dt*9))
    phase = (phase+dt*(1.35+speed*1.43))%1
    draw(left,false)
    draw(right,true)
  }

  function dispose() {
    window.removeEventListener('resize',layout)
    left?.canvas.remove()
    right?.canvas.remove()
  }
  return {update,dispose}
}
