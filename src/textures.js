import { assetURL } from './assets.js'
// Cache the radial light falloffs at several scales.
function texture(size, paint) {
  const surface = document.createElement('canvas')
  surface.width = surface.height = size
  const ctx = surface.getContext('2d')
  ctx.translate(size / 2, size / 2)
  ctx.scale(size / 2, size / 2)
  paint(ctx)
  return surface
}

function radial(ctx, radius, stops, x = 0, y = 0) {
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius)
  for (const [t, color] of stops) gradient.addColorStop(t, color)
  ctx.fillStyle = gradient
  ctx.fillRect(x - radius, y - radius, 2 * radius, 2 * radius)
}

function flare(ctx, count, strength) {
  ctx.save()
  for (let i = 0; i < count; i++) {
    const length = (i % 2 ? .63 : 1) * (.89 + .15 * Math.cos(13 * i))
    const stripe = ctx.createLinearGradient(0, 0, length, 0)
    stripe.addColorStop(0, '#fffce4')
    stripe.addColorStop(.21, '#ffe8a8cf')
    stripe.addColorStop(.61, '#ffbc613a')
    stripe.addColorStop(1, '#ffbc6100')
    ctx.fillStyle = stripe
    ctx.beginPath()
    ctx.moveTo(0, -strength)
    ctx.quadraticCurveTo(.12, -.006, length, 0)
    ctx.quadraticCurveTo(.12, .006, 0, strength)
    ctx.fill()
    ctx.rotate(2 * Math.PI / count)
  }
  ctx.restore()
}

export async function makeTextures() {
  const [pine, gifts, bow, ruby, gold] = await Promise.all(['bough', 'gifts', 'bow', 'ruby', 'gold'].map(async name => {
    const image = new Image()
    const version = name === 'gifts' && import.meta.env.MODE !== 'offline' ? '?v=2' : ''
    image.src = await assetURL(import.meta.env.BASE_URL + 'art/' + name + '.webp' + version)
    await image.decode()
    return image
  }))
  const branch = [0.45, 0.68, 0.89, 1].map(brightness => {
    const canvas = document.createElement('canvas')
    canvas.width = 256
    canvas.height = 384
    const ctx = canvas.getContext('2d')
    ctx.drawImage(pine, 0, 0, 256, 384)
    ctx.globalCompositeOperation = 'source-atop'
    const shade = ctx.createLinearGradient(0, 0, 0, 380)
    shade.addColorStop(0, 'rgba(9, 14, 12, ' + (1 - brightness) + ')')
    shade.addColorStop(1, 'rgba(12, 12, 5, 0.57)')
    ctx.fillStyle = shade
    ctx.fillRect(0, 0, 256, 384)
    return canvas
  })
  const halo = texture(256, ctx => radial(ctx, 1, [[0,'#ffeac6'],[.08,'#ffcc74c9'],[.28,'#ffac3f64'],[.58,'#ff9d3027'],[1,'#ff922000']]))
  const light = texture(96, ctx => radial(ctx, 1, [[0,'#fff'],[.115,'#ffffed'],[.17,'#ffe9a0'],[.24,'#ffba45a3'],[.52,'#ff951434'],[1,'#ff8d1400']]))
  const glint = texture(256, ctx => {
    radial(ctx, 1, [[0,'#fff'],[.06,'#fff9d9'],[.13,'#ffb22caf'],[.49,'#ff982e22'],[1,'#ff952000']])
    flare(ctx, 8, .036)
  })
  const rays = texture(512, ctx => {
    radial(ctx, 1, [[0,'#fff'],[.12,'#ffd286cc'],[.36,'#ffad4e61'],[.7,'#ffa74a1a'],[1,'#ff922000']])
    ctx.globalAlpha = .51
    flare(ctx, 20, .023)
    ctx.globalAlpha = .96
    ctx.scale(1, .38)
    flare(ctx, 4, .041)
  })
  const snow = texture(64, ctx => radial(ctx, 1, [[0,'#fff'],[.29,'#f5faffee'],[.59,'#eaf6ff9f'],[1,'#d8ebff00']]))
  const balls = [ruby, gold]
  return { gifts, bow, branch, balls, halo, light, glint, rays, snow }
}
