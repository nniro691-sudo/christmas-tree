import { Vector3, MathUtils } from 'three'
import { makeTextures } from './textures.js'

const { sin, cos, PI } = Math
const TAU = PI * 2
const clamp = v => Math.max(0, Math.min(1, v))
const smooth = v => clamp(v) ** 2 * (3 - 2 * clamp(v))
const radius = y => 16 + .551 * (y - 96)
const polar = (a, y, r) => new Vector3(sin(a) * r, y, cos(a) * r)

function plant() {
  // A whorl has long outer branches, shorter offshoots, then an inner
  // layer to catch the light that filters through from the opposite side.
  const objects = []
  const random = () => MathUtils.seededRandom()
  MathUtils.seededRandom(12025)
  function add(type, point, size, extra) {
    const seed = random()
    const phase = random() * TAU
    const ring = 95 + 590 * Math.sqrt(random())
    const a = phase + ring * .006
    const cloud = polar(a, 392 + (.5 - seed) * 550 + 110 * sin(a + 2.3), ring)
    objects.push({ type, point, size, seed, phase, cloud, ...extra })
  }

  for (let row = 0; row < 19; row++) {
    const y = 137 + row * 30.3
    const r = radius(y)
    const count = 8 + Math.floor(row * .59)
    const ledge = [1.085, .932, .995][row % 3]
    for (let i = 0; i < count; i++) {
      const a = (i + .45 * random()) * TAU / count + row * 2.4
      const end = y + random() * 26 - 14
      const reach = r * ledge + random() * 36 - 16
      const size = 42 + r * .23 + random() * 36
      const origin = polar(a + .24 * cos(i * 3.9 + row), Math.max(130, end - (27 + 32 * random() + r * .05)), r * .53)
      add('branch', polar(a, end, reach), size, { origin, shade: 1 + Math.floor(random() * 3) })
      add('branch', polar(a + .16, end - 19, reach * .83), size, {
        origin: polar(a + .15, Math.max(132, end - 98), r * .24), shade: Math.floor(random() * 2)
      })
      add('branch', polar(a + .16, end - 3 - random() * 30, reach + 10 + sin(5 * i + row) * 27), size * .54, {
        origin: polar(a, Math.max(133, end - 20 + random() * 43), reach * .67), shade: 2 + Math.floor(random() * 2)
      })
    }
  }
  // Spiral of micro-lights. Adjacent samples form a continuous luminous wire.
  let prev
  for (let i = 0; i <= 960; i++) {
    const y = 111 + 548 * i / 960
    const a = (169 - y) * TAU / 138
    const curve = y - .188 * radius(y) * sin(a) + sin(2 * a) * 3
    const p = polar(a, curve, radius(curve) + 3)
    add('wire', p, i % 7 === 0 ? 34 : 16, { prev, glint: i % 24 === 0 })
    prev = p
    if (i % 2 === 0) {
      const shift = random() * 17 - 8.5
      add('light', polar(a, curve + shift, radius(curve) + 1 + random() * 16), random() * 15 + 5)
    }
  }
  for (let i = 0; i < 1480; i++) {
    const y = 108 + Math.pow(random(), .73) * 588
    add('light', polar(random() * TAU, y, radius(y) * (.74 + random() * .33) + 12),
      7 + random() ** 2 * 25, { glint: random() < .055 })
  }

  // Reserve space around the large ornaments before hanging the smaller ones.
  const ornaments = []
  function hang(type, a, y, size, color = 0, tilt = 0) {
    const p = polar(a, y, radius(y) + 8)
    if (ornaments.some(o => {
      const clearance = (o.size + size) * .57 + 6
      return o.p.distanceTo(p) < clearance ||
        (o.p.z > 0 && p.z > 0 && Math.hypot(o.p.x - p.x, o.p.y - p.y) < clearance * .9)
    })) return
    ornaments.push({ p, size })
    add(type, p, size, { color, tilt })
  }
  for (const [angle, y, width, tilt] of [
    [-.39,247,88,.12], [.82,429,96,-.21], [-.72,530,91,.17],
    [2.7,320,73,.08], [-2.1,404,84,-.19], [3.53,606,97,.22], [1.95,550,91,.1],
  ]) hang('bow', angle, y, width, 0, tilt)
  for (const [a, y, size, c] of [
    [.36,171,30],[-1.12,212,32],[.87,300,50],[-.27,330,30,1],[.31,352,42,2],
    [-.61,398,59],[.02,454,33],[-.21,492,37],[.28,532,44,2],[1.18,545,34,1],
    [.5,579,60],[-.05,592,29,1],[-1.06,578,46,2],[-1.34,477,32],
  ]) hang('ball', a, y, size, c)
  for (let i = 0; i < 400 && ornaments.length < 69; i++) {
    const y = 135 + 533 * Math.sqrt(random())
    const size = (15 + random() ** 1.8 * 28) * (.68 + y / 1570)
    hang('ball', random() * TAU, y, size, random() < .53 ? 0 : random() < .55 ? 1 : 2)
  }
  return {
    branches: objects.filter(o => o.type === 'branch'),
    lights: objects.filter(o => o.type !== 'branch'),
  }
}

function image(ctx, sprite, x, y, size, height = size) {
  ctx.drawImage(sprite, x - size / 2, y - height / 2, size, height)
}

// Ten bevel faces around a raised center. The highlight moves with the tree.
function star(ctx, textures, y, time, turn, spread) {
  const pulse = .5 + .5 * cos(time * 2.65)
  ctx.save()
  ctx.translate(0, y)
  ctx.rotate(.09 * sin(turn) + spread * TAU)
  ctx.scale(1 - .16 * Math.abs(sin(turn)), 1)
  ctx.globalCompositeOperation = 'lighter'
  ctx.globalAlpha = .88
  image(ctx, textures.rays, 0, 0, 330 + 45 * pulse)
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
  const vertices = Array.from({ length: 10 }, (_, i) => {
    const a = PI * i / 5
    const r = i % 2 === 0 ? 47 : 20
    return [r * sin(a), -r * cos(a)]
  })
  ctx.strokeStyle = '#fff6cc'
  ctx.lineWidth = 1.4
  for (let i = 0; i < 10; i++) {
    const end = vertices[i % 2 === 0 ? i : (i + 1) % 10]
    const hot = cos(i * 3.17 + turn * 2) > 0
    const gold = ctx.createLinearGradient(0, 0, ...end)
    gold.addColorStop(0, hot ? '#fffef5' : '#ffcb48')
    gold.addColorStop(.63, hot ? '#fff1bd' : '#ef921a')
    gold.addColorStop(1, hot ? '#fffce5' : '#ffdf84')
    ctx.fillStyle = gold
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(...vertices[i])
    ctx.lineTo(...vertices[(i + 1) % 10])
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
  }
  ctx.globalCompositeOperation = 'lighter'
  image(ctx, textures.halo, 0, 0, 62 + 14 * pulse)
  image(ctx, textures.glint, -44, -14, 36 + 16 * pulse)
  ctx.restore()
}

export async function createTree(canvas) {
  const ctx = canvas.getContext('2d')
  const textures = await makeTextures()
  const { branches, lights } = plant()
  const foliage = document.createElement('canvas')
  const layer = foliage.getContext('2d')
  let lastBranchAngle = NaN, lastSpread, renderScale
  const positions = new Vector3()
  const projected = {}
  const axis = new Vector3(0, 1, 0)
  let scale, narrow, base, width, ratio
  let turn = 0, goal = 0, spread = 0, scattered = false, time = 0
  let dragging = false, spinTime = 0
  let cloudAngle = 0, bloom = 0

  function layout(w, h, dpr, dockTop) {
    width = w
    ratio = dpr
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
    const portrait = w <= h
    const top = portrait ? Math.max(.115 * h, Math.min(.21 * w, .164 * h)) : 16 * h / 941
    base = Math.min(.81 * h, dockTop - h * .031)
    scale = Math.min((base - top) / 742, w / 490)
    narrow = Math.min(1, w / (803 * scale))
    lastBranchAngle = NaN
  }

  function project(p, out) {
    const perspective = 4200 / (4200 - p.z)
    out.x = p.x * perspective * narrow
    out.y = 410 + (p.y - 410) * perspective
    out.z = p.z
    out.zoom = perspective
  }

  // Cache the pine canopy separately so a twinkling bulb doesn't require
  // re-rasterizing thousands of overlapping needles. Reproject on rotation.
  function drawBranches(angle, moving) {
    const quality = Math.min(scale * ratio, moving ? .64 : 1.6)
    if (lastSpread !== spread || lastBranchAngle !== angle || renderScale !== quality) {
      if (renderScale !== quality) {
        renderScale = quality
        foliage.width = Math.ceil(880 * quality)
        foliage.height = Math.ceil(780 * quality)
      }
      lastSpread = spread
      lastBranchAngle = angle
      layer.setTransform(quality, 0, 0, quality, 440 * quality, 0)
      layer.clearRect(-440, 0, 880, 780)
      const visible = []
      for (const o of branches) {
        project(positions.copy(o.point).applyAxisAngle(axis, angle), o)
        if (o.z > -44) visible.push(o)
      }
      visible.sort((a, b) => a.z - b.z)
      for (const o of visible) {
        const u = smooth((spread - o.seed * .21) / .5)
        if (u >= 1) continue
        project(positions.copy(o.origin).applyAxisAngle(axis, angle), projected)
        const dx = o.x - projected.x, dy = o.y - projected.y
        const length = (Math.hypot(dx, dy) + 11) * (1 - u)
        const breadth = o.size * o.zoom * Math.sqrt(narrow) * (1 - u)
        layer.save()
        layer.translate(o.x * (1 + .15 * u), o.y - 62 * u)
        layer.rotate(Math.atan2(dx, -dy))
        layer.globalAlpha = 1 - u
        layer.drawImage(textures.branch[o.shade], -breadth / 2, -3, breadth, length)
        layer.restore()
      }
    }
    ctx.drawImage(foliage, -440, 0, 880, 780)
  }

  function draw(dt, reduced) {
    if (!reduced) time += dt
    const old = spread
    spread = clamp(spread + (scattered ? 1 : -1) * dt / (reduced ? .22 : 1.47))
    const t = smooth(spread)
    if (!reduced) cloudAngle += t * dt * .2
    if (spinTime > 0) {
      const next = Math.max(0, spinTime - dt)
      goal += TAU * (smooth(spinTime / 1.85) - smooth(next / 1.85))
      spinTime = next
    }
    turn = MathUtils.damp(turn, goal, dragging ? 35 : reduced ? 20 : 3.3, dt)
    if (Math.abs(goal - turn) < .001) turn = goal
    const angle = turn
    bloom = Math.max(0, bloom - dt * .7)
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.setTransform(scale * ratio, 0, 0, scale * ratio, width * .5 * ratio, (base - 760 * scale) * ratio)
    // Keep the bases in the snow and the bows in proportion on narrow screens.
    const giftWidth = 507 * Math.sqrt(narrow)
    const giftHeight = giftWidth * textures.gifts.naturalHeight / textures.gifts.naturalWidth
    const floor = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
    floor.addColorStop(0, '#332340a0')
    floor.addColorStop(.56, '#48303978')
    floor.addColorStop(1, '#54405c00')
    ctx.save()
    ctx.translate(0, 744)
    ctx.scale(giftWidth * .64, 32)
    ctx.fillStyle = floor
    ctx.fillRect(-1, -1, 2, 2)
    ctx.restore()

    if (spread < .72) drawBranches(angle, Math.abs(turn - goal) > .01 || spread > 0)
    // Orbiting point cloud and solid tree share coordinates. A staggered
    // release lets the outer lights peel away before the crown disperses.
    const cosA = cos(angle), sinA = sin(angle)
    const scatterWidth = Math.min(1.2, width / scale / 1370)
    const visible = []
    for (const o of lights) {
      const u = o.u = smooth((spread - o.seed * .23) / .77)
      const p = positions.copy(o.point)
      if (u > 0) {
        const spiral = cloudAngle + (1 - u) * 1.5
        const c = o.cloud
        p.x += (c.x * cos(spiral) + c.z * sin(spiral) - p.x) * u
        p.z += (c.z * cos(spiral) - c.x * sin(spiral) - p.z) * u
        p.y += (c.y + 34 * sin(time + o.phase) - p.y) * u - 75 * sin(PI * u)
      }
      const x = p.x
      p.x = (cosA * x + sinA * p.z) * (1 + u * (scatterWidth / narrow - 1))
      p.z = cosA * p.z - sinA * x
      project(p, o)
      const reach = Math.max(30, radius(o.y))
      o.alpha = u + (1 - u) * clamp(p.z / reach * 6 + .32)
      if (o.type === 'light' && !u) o.alpha *= clamp((Math.hypot(p.x, p.z) / reach - .66) * 6)
      if (o.alpha > .001) visible.push(o)
      o.depth = p.z + (o.type === 'ball' || o.type === 'bow' ? 18 : 0)
    }
    visible.sort((a, b) => a.depth - b.depth)

    ctx.lineCap = 'round'
    const compact = Math.sqrt(narrow)
    for (const o of visible) {
      const { x, y, zoom, u, type, seed, phase } = o
      const size = o.size * zoom * compact
      ctx.globalAlpha = o.alpha
      if (type === 'ball' || type === 'bow') {
        const d = size * (1 - .53 * u)
        if (type === 'bow') {
          ctx.save()
          ctx.translate(x, y)
          ctx.rotate(o.tilt + u * sin(time + phase))
          image(ctx, textures.bow, 0, 0, d * (1 - .19 * Math.abs(sin(angle + phase))), d * .87)
          ctx.restore()
        } else {
          image(ctx, textures.balls[o.color ? 1 : 0], x, y - .049 * d, d * 1.16)
          const shine = .5 + .5 * sin(time * 1.08 + phase)
          ctx.globalCompositeOperation = 'lighter'
          image(ctx, textures.glint, x + .25 * d, y - .32 * d, d * (.2 + .38 * shine))
          ctx.globalCompositeOperation = 'source-over'
        }
        continue
      }
      const twinkle = .8 + .2 * sin(time * (2.4 + seed * 4) + phase)
      if (type === 'wire' && o.prev && u < .0125) {
        ctx.globalAlpha = Math.max(0, 1 - u * 80) * o.alpha
        project(positions.copy(o.prev).applyAxisAngle(axis, angle), projected)
        ctx.strokeStyle = '#ffcd69'
        ctx.lineWidth = 2.2
        ctx.beginPath()
        ctx.moveTo(x, y)
        ctx.lineTo(projected.x, projected.y)
        ctx.stroke()
      }
      const dot = size * (1 + .45 * bloom) * (1 + u * (seed - .68))
      ctx.globalAlpha = twinkle * o.alpha
      image(ctx, textures.light, x, y, dot)
      if (o.glint) {
        ctx.globalCompositeOperation = 'lighter'
        image(ctx, textures.glint, x, y, (dot * 2 + 34) * twinkle)
        ctx.globalCompositeOperation = 'source-over'
      }
    }
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'lighter'
    image(ctx, textures.halo, 0, 726, 910 * narrow, 162)
    for (let i = 0; i < 140; i++) {
      const x = (MathUtils.seededRandom(i + 180) - .5) * 774 * narrow
      const y = 726 + MathUtils.seededRandom() * 32 - (x / narrow) ** 2 / 5200
      const d = 3 + MathUtils.seededRandom() * 12
      image(ctx, textures.light, x, y, d * (.78 + .22 * cos(time * 3 + i)))
    }
    ctx.globalCompositeOperation = 'source-over'
    image(ctx, textures.gifts, 0, 772 - giftHeight / 2, giftWidth, giftHeight)
    // These glints follow the tiny light strand winding through the parcels.
    ctx.globalCompositeOperation = 'lighter'
    for (const [i, x] of [-.47, -.235, -.108, .026, .18, .29].entries()) {
      const pulse = .5 + .5 * cos(time * 2.5 + i * 2.1)
      const y = 772 - giftHeight * [.29, .17, .18, .27, .17, .12][i]
      image(ctx, textures.halo, x * giftWidth, y, (32 + 46 * pulse) * compact)
      image(ctx, textures.light, x * giftWidth, y, (9 + 10 * pulse) * compact)
    }
    ctx.globalCompositeOperation = 'source-over'
    star(ctx, textures, 67 + 274 * t, time, angle, t)
    if (old !== 0 && spread === 0) bloom = 1
  }

  return {
    draw, layout, snow: textures.snow,
    scatter(value) {
      scattered = value
      if (!scattered) bloom = 1
      canvas.dataset.form = value ? 'scattered' : 'tree'
    },
    get scattered() { return scattered },
    spin() { spinTime = 1.85 },
    rotate(distance, held = false) {
      if (held) spinTime = 0
      goal += distance
      dragging = held
    },
    touchesTree(x, y) {
      const localY = (y - base) / scale + 760
      return localY > 0 && localY < 800 &&
        Math.abs(x - width / 2) < scale * narrow * (scattered ? 400 : 80 + radius(localY))
    },
  }
}
