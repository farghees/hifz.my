// Generated media-session artwork (navy tile, gold star + book) — no image asset to ship.
let cached
export function artwork() {
  if (cached) return cached
  cached = []
  try {
    const c = document.createElement('canvas')
    c.width = c.height = 512
    const g = c.getContext('2d')
    const grad = g.createLinearGradient(0, 0, 512, 512)
    grad.addColorStop(0, '#18264a'); grad.addColorStop(1, '#0a1020')
    g.fillStyle = grad
    g.fillRect(0, 0, 512, 512)
    g.strokeStyle = '#e0b862'; g.lineWidth = 14; g.lineJoin = 'round'
    g.strokeRect(136, 136, 240, 240)
    g.save(); g.translate(256, 256); g.rotate(Math.PI / 4); g.strokeRect(-120, -120, 240, 240); g.restore()
    g.strokeStyle = '#f3d58d'; g.lineWidth = 12
    g.beginPath()
    g.moveTo(256, 196); g.lineTo(256, 320)
    g.moveTo(256, 196); g.bezierCurveTo(226, 176, 192, 172, 160, 184); g.lineTo(160, 316); g.bezierCurveTo(192, 306, 226, 310, 256, 330)
    g.bezierCurveTo(286, 310, 320, 306, 352, 316); g.lineTo(352, 184); g.bezierCurveTo(320, 172, 286, 176, 256, 196)
    g.stroke()
    cached = [{ src: c.toDataURL('image/png'), sizes: '512x512', type: 'image/png' }]
  } catch { /* artwork is optional */ }
  return cached
}
