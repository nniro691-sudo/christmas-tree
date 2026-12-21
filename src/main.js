import { createTree } from './tree.js'
import { createFireworks } from './fireworks.js'
import { createHandTracker } from './hands.js'
import { createMusic } from './music.js'
import { bindTreeInput } from './touch.js'

const $ = selector => document.querySelector(selector)
const stage = $('main')
const canvas = $('#tree')
const dock = $('.dock')
const weather = $('#weather')
const ctx = weather.getContext('2d')
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const camera = $('#camera')
const video = $('#cameraFeed')
const previewToggle = $('#previewToggle')
const preview = $('#preview')
const feedback = $('#preview span')
const skeleton = $('#preview canvas').getContext('2d')
skeleton.scale(2, 2)
const music = createMusic()
const fireworks = createFireworks()
let width, height, snowflakes, tree, noticeTimer, lastAction, resetHint

function notify(text) {
  clearTimeout(noticeTimer)
  $('#notice').textContent = text
  if (text) noticeTimer = setTimeout(() => notify(''), 4600)
}

function resize() {
  width = stage.clientWidth
  height = stage.clientHeight
  const ratio = Math.min(devicePixelRatio, 2, Math.max(1, Math.sqrt(3570000 / (width * height))))
  weather.width = Math.round(width * ratio)
  weather.height = Math.round(height * ratio)
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  tree.layout(width, height, ratio, dock.getBoundingClientRect().top)
  snowflakes = Array.from({ length: Math.min(265, width * height / 6300) }, () => ({
    x: Math.random() * width, y: Math.random() * height,
    size: (1.6 + Math.random() ** 5 * 15) * Math.min(1, height / 710),
    wind: Math.random() * 8,
  }))
}

let lastTime = 0
function frame(now) {
  const dt = Math.min(.08, (now - lastTime) / 1000)
  lastTime = now
  tree.draw(dt, reduced.matches)
  ctx.clearRect(0, 0, width, height)
  if (!reduced.matches) {
    for (const f of snowflakes) {
      f.wind += dt * .61
      f.y += (18 + f.size * 3) * dt
      f.x += (6 + 13 * Math.cos(f.wind)) * dt
      if (f.y > height + 10) {
        f.y = -10
        f.x = Math.random() * width
      }
      ctx.globalAlpha = (.57 + .2 * Math.sin(f.wind * 2)) / (1 + f.size * .06)
      ctx.drawImage(tree.snow, f.x, f.y, f.size, f.size)
    }
  }
  ctx.globalAlpha = 1
  fireworks.draw(ctx, width, height, dt)
  requestAnimationFrame(frame)
}

function highlight(action) {
  clearTimeout(resetHint)
  lastAction?.classList.remove('on')
  lastAction = document.querySelector('[data-action="' + action + '"]')
  lastAction.classList.add('on')
  resetHint = setTimeout(() => lastAction.classList.remove('on'), 1050)
}

let showTimers = []
function perform(action, x, y) {
  if (!tree) return
  highlight(action)
  music.chime(action)
  switch (action) {
    case 'scatter': tree.scatter(true); break
    case 'gather': tree.scatter(false); break
    case 'spin': reduced.matches ? tree.rotate(1.1) : tree.spin(); break
    case 'firework':
      showTimers.forEach(clearTimeout)
      fireworks.burst(x ?? width * .252, y ?? height * .33)
      if (!reduced.matches) showTimers = [
        setTimeout(() => fireworks.burst(width * .77, height * .31), 270),
        setTimeout(() => fireworks.burst(width * .52, height * .35), 550),
      ]
  }
}

let dockTimer
function showDock() {
  clearTimeout(dockTimer)
  dock.classList.remove('is-hidden')
  dockTimer = setTimeout(() => {
    // Keep keyboard focus visible until the next Tab or click.
    if (window.CSS?.supports('selector(:focus-visible)') && dock.querySelector(':focus-visible')) return
    dock.classList.add('is-hidden')
  }, 5000)
}

document.addEventListener('keydown', event => {
  if (event.key === 'Tab') showDock()
})

stage.addEventListener('click', event => {
  // The canvas handles taps separately so dragging and pinching stay immersive.
  if (event.target === canvas) return
  showDock()
  const action = event.target.closest('button')?.dataset.action
  if (action) perform(action)
})

bindTreeInput(canvas, {
  getTree: () => tree,
  reduced,
  perform,
  onTap(x, y) {
    const wasHidden = dock.classList.contains('is-hidden')
    showDock()
    if (wasHidden) return
    if (tree.touchesTree(x, y)) perform(tree.scattered ? 'gather' : 'scatter')
    else perform('firework', x, y)
  },
  onDragStart() {
    highlight('spin')
    music.chime('spin')
  },
})

function toggleLabel(button, enabled, label) {
  button.setAttribute('aria-pressed', enabled)
  button.setAttribute('aria-label', label)
  button.title = label
}
const sound = $('#music')
sound.onclick = async () => {
  const enabled = sound.getAttribute('aria-pressed') !== 'true'
  try {
    await music.setEnabled(enabled)
    toggleLabel(sound, enabled, enabled ? '暂停音乐' : '播放音乐')
  } catch {
    notify('浏览器无法播放音乐')
  }
}
const screen = $('#screen')
function updateScreen() {
  const full = !!document.fullscreenElement
  toggleLabel(screen, full, full ? '退出全屏' : '进入全屏')
}
document.addEventListener('fullscreenchange', updateScreen)
screen.onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch { notify('当前浏览器不支持全屏显示') }
}
if (!document.fullscreenEnabled) screen.hidden = true

// A stationary palm opens the tree. A moving palm rotates it without
// changing its shape. A new pose or a deliberate pause releases the wave.
let prev, pose, poseStart, turned, wave, fired, waveTimer, lastMove, state = 'off'
const bones = [[0,1,2,3,4], [0,5,6,7,8], [5,9,10,11,12], [9,13,14,15,16], [13,17,18,19,20], [17,0]]
function setPreview(show) {
  preview.hidden = !show
  toggleLabel(previewToggle, show, show ? '隐藏摄像头预览' : '显示摄像头预览')
  if (!show) skeleton.clearRect(0, 0, 240, 180)
}
previewToggle.onclick = () => setPreview(state === 'ready' && preview.hidden)

function drawPreview(points) {
  if (preview.hidden) return
  skeleton.clearRect(0, 0, 240, 180)
  skeleton.drawImage(video, 0, 0, 240, 180)
  if (!points.length) return
  skeleton.strokeStyle = '#ffe3a3'
  skeleton.fillStyle = '#fff5d7'
  skeleton.lineWidth = 1.8
  skeleton.beginPath()
  for (const chain of bones) {
    chain.forEach((index, i) => {
      const p = points[index]
      if (!i) skeleton.moveTo(p.x * 240, p.y * 180)
      else skeleton.lineTo(p.x * 240, p.y * 180)
    })
  }
  skeleton.stroke()
  for (const p of points) {
    skeleton.beginPath()
    skeleton.arc(p.x * 240, p.y * 180, 2.3, 0, Math.PI * 2)
    skeleton.fill()
  }
}

function onFrame({ gesture, x, y, landmarks }) {
  if (!tree) return
  drawPreview(landmarks)
  const now = performance.now()
  if (gesture !== pose) {
    poseStart = now
    pose = gesture
    fired = false
    turned = 0
  }
  if (gesture === 'none') {
    prev = wave = null
    feedback.textContent = '请举起一只手'
    return
  }
  const dx = prev ? x - prev.x : 0
  const dy = prev ? y - prev.y : 0
  prev = { x, y }
  if (gesture === 'pinch' || gesture === 'fist') {
    wave = false
    if (!fired) {
      if (gesture === 'pinch') {
        const index = landmarks[8]
        perform('firework', (1 - index.x) * width, index.y * height)
      } else perform('gather')
      fired = true
    }
    feedback.textContent = gesture === 'pinch' ? '绽放烟花' : '圣树重聚'
    return
  }
  if (Math.abs(dx) > .007) lastMove = now
  if (wave && now - lastMove > 820) {
    poseStart = now
    wave = false
    fired = false
    turned = 0
  }
  turned += dx
  if (Math.abs(turned) > .078 && Math.abs(dx) > Math.abs(dy) * .6) {
    if (!wave) music.chime('spin')
    wave = true
    lastMove = now
    turned = 0
    highlight('spin')
  }
  if (wave) {
    feedback.textContent = '旋转圣树'
    if (Math.abs(dx) > .003) tree.rotate(dx * 8.2, true)
    clearTimeout(waveTimer)
    waveTimer = setTimeout(() => tree.rotate(0), 180)
  } else if (gesture === 'open') {
    if (now - poseStart > 480 && !fired) {
      perform('scatter')
      fired = true
    }
    feedback.textContent = fired ? '星光散开' : '保持张掌'
  } else feedback.textContent = '已识别到手'
}

// Browsers without a camera still get a complete set of touch gestures.
const labels = [...document.querySelectorAll('.dock button span')].map((node, i) => ({
  text: node.firstChild,
  camera: node.firstChild.nodeValue,
  touch: ['双指张开', '双指合拢', '单指滑动', '双指轻点'][i],
}))
const hasCameraAPI = !!navigator.mediaDevices?.getUserMedia
function touchGuide(active) {
  for (const label of labels) label.text.nodeValue = active ? label.touch : label.camera
}
touchGuide(!hasCameraAPI)
if (!hasCameraAPI) {
  camera.classList.add('touch-only')
  camera.querySelector('span').textContent = '触屏玩法'
  camera.title = '查看触屏玩法'
  camera.removeAttribute('aria-pressed')
}

function onState(next, message) {
  state = next
  clearTimeout(waveTimer)
  if (wave) tree?.rotate(0)
  prev = pose = wave = null
  setPreview(false)
  previewToggle.hidden = next !== 'ready'
  const pending = next === 'loading' || next === 'preparing'
  touchGuide(!hasCameraAPI || next === 'error')
  if (next === 'ready' || next === 'error') showDock()
  feedback.textContent = '请举起一只手'
  camera.setAttribute('aria-pressed', pending || next === 'ready')
  camera.querySelector('span').textContent = next === 'ready' ? '关闭手势' : pending ? '取消开启' : '开启手势'
  if (next === 'error') notify(message + '，可用触屏手势或点击下方按钮')
  else if (next === 'loading') notify('正在开启摄像头，画面仅在本机处理')
  else if (next === 'preparing') notify('正在加载手势识别…')
  else notify('')
}
const tracker = createHandTracker({ video, onFrame, onState })
camera.onclick = () => {
  if (!hasCameraAPI) {
    notify('当前浏览器无法使用摄像头。双指张合、轻点或单指横滑即可互动。')
    return
  }
  if (state === 'ready' || state === 'loading' || state === 'preparing') tracker.stop()
  else tracker.start()
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) tracker.stop()
})

createTree(canvas).then(result => {
  tree = result
  resize()
  showDock()
  if (window.ResizeObserver) new ResizeObserver(resize).observe(stage)
  else window.addEventListener('resize', resize)
  requestAnimationFrame(frame)
}).catch(error => {
  console.error(error)
  notify('圣诞树素材加载失败，请刷新页面重试')
})
