const colors = ['#ff9533', '#ffcc60', '#ff6368', '#c2deff', '#ffa8c7']
const random = (min, max) => min + Math.random() * (max - min)

// Cache the soft halo and hotter white core once for every spark color.
function glow(color) {
  const image = document.createElement('canvas')
  image.width = image.height = 64
  const ctx = image.getContext('2d')
  const light = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  light.addColorStop(0, '#ffffff')
  light.addColorStop(0.075, '#fffbe4')
  light.addColorStop(0.15, color + 'dc')
  light.addColorStop(0.31, color + '6a')
  light.addColorStop(0.62, color + '23')
  light.addColorStop(1, color + '00')
  ctx.fillStyle = light
  ctx.fillRect(0, 0, 64, 64)
  return image
}

function shell(x, y) {
  const accent = Math.floor(random(2, colors.length))
  const rays = []
  // Project a spherical shell and a smaller, faster fading inner cluster.
  for (let i = 0; i < 120; i++) {
    const inner = i >= 90
    const z = random(-1, 1)
    const angle = i * 2.39996 + random(-0.08, 0.08)
    const v = Math.sqrt(1 - z * z) * (inner ? random(0.35, 0.65) : random(0.82, 1.12))
    rays.push({
      x: Math.cos(angle) * v,
      y: Math.sin(angle) * v,
      depth: 1 + z * 0.3,
      color: Math.random() < (inner ? 0.55 : 0.1) ? accent : i % 2,
      phase: random(0, 6.28),
      life: inner ? random(0.7, 1.35) : random(1.3, 2.14),
      fall: random(0.13, 0.25),
    })
  }
  return { x, y, age: 0, scale: random(0.23, 0.28), rays }
}

export function createFireworks() {
  const shells = []
  const sprites = colors.map(glow)
  const reach = new Float32Array(9)
  const drop = new Float32Array(9)

  function burst(x, y) {
    if (shells.length >= 6) shells.shift()
    shells.push(shell(x, y))
  }

  function draw(ctx, width, height, dt) {
    if (!shells.length) return
    const size = Math.min(width, height)
    const weight = Math.min(1.4, Math.max(0.72, size / 860))
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    ctx.lineCap = 'round'
    for (let i = shells.length - 1; i >= 0; i--) {
      const s = shells[i]
      s.age += dt
      if (s.age >= 2.14) {
        shells.splice(i, 1)
        continue
      }
      const t = s.age
      const r = size * s.scale
      const flash = r * (0.85 + t)
      if (t < 0.7) {
        ctx.globalAlpha = (1 - t / 0.7) ** 2
        ctx.drawImage(sprites[0], s.x - flash / 2, s.y - flash / 2, flash, flash)
      }

      // Sample the same drag and gravity curve for every ray in this shell.
      for (let j = 0; j <= 8; j++) {
        const time = t - j * Math.min(t * 0.118, 0.04 + 0.057 * t)
        reach[j] = r * (1 - Math.exp(-3.2 * time))
        drop[j] = r * time * time
      }
      for (const ray of s.rays) {
        const life = t / ray.life
        if (life >= 1) continue
        const fade = Math.min(1, (1 - life) * 2.85)
        const light = 0.8 + 0.2 * Math.sin(ray.phase + t * 23)
        const x = s.x + ray.x * reach[0]
        const y = s.y + ray.y * reach[0] + ray.fall * drop[0]
        const w = weight * ray.depth
        const sprite = sprites[ray.color]

        ctx.beginPath()
        ctx.moveTo(x, y)
        for (let j = 1; j <= 8; j++) {
          const tx = s.x + ray.x * reach[j]
          const ty = s.y + ray.y * reach[j] + ray.fall * drop[j]
          ctx.lineTo(tx, ty)
          if (j === 3 || j === 8) {
            ctx.strokeStyle = colors[ray.color]
            ctx.lineWidth = w * (j === 3 ? 1.48 : 0.88)
            ctx.globalAlpha = fade * (1 - life * 0.75) * (j === 3 ? 1 : 0.58)
            ctx.stroke()
            ctx.beginPath()
            ctx.moveTo(tx, ty)
          }
          // Glints shed from the cooling trail drift below the main arc.
          const twinkle = Math.sin(ray.phase + j * 7 + t * 14)
          if (twinkle > 0 && t > 0.1) {
            const d = (3 + 7 * twinkle) * w
            ctx.globalAlpha = fade * twinkle * (1 - j * 0.06)
            ctx.drawImage(sprite, tx + j * Math.cos(ray.phase + j) * w - d / 2,
              ty + j * t * w - d / 2, d, d)
          }
        }
        const diameter = (21 - 8 * life) * w
        ctx.globalAlpha = fade * light
        ctx.drawImage(sprite, x - diameter / 2, y - diameter / 2, diameter, diameter)
      }
    }
    ctx.restore()
  }

  return { burst, draw }
}
