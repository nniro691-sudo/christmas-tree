import { cancelPreload, loadDetector, preloadDetector } from './hand-engine.js'
import { createWaveReader } from './wave.js'
import { createQuickReader } from './quick-hand.js'

// Compare 3D distances in units of palm length, independent of camera
// distance, screen aspect ratio, hand orientation and handedness.
function classify(points, previous) {
  const distance = (i, j) => {
    const a = points[i], b = points[j]
    return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
  }
  const palm = Math.max(distance(0, 9), distance(5, 17))
  const extended = [8, 12, 16, 20].filter(tip =>
    distance(0, tip) > distance(0, tip - 2) + palm * 0.12 &&
    distance(tip, tip - 3) > palm * 0.52
  )

  // A fist can put both fingertips together too. Check that the index
  // finger reaches beyond the knuckles or another finger remains open.
  const gap = distance(4, 8) / palm
  if (gap < (previous === 'pinch' ? 0.43 : 0.32) &&
      (extended.length > 0 || distance(0, 8) > palm * 1.18)) return 'pinch'
  if (!extended.length) return 'fist'
  if (extended.length === 1 && extended[0] === 8) return 'point'
  if (extended.length >= 3) return 'open'
  return 'neutral'
}

function smoothFrames(onFrame) {
  let gesture = 'none', candidate, since, lastSeen = -Infinity
  let x = 0.5, y = 0.5
  return (result, now) => {
    const landmarks = result.landmarks[0]
    if (!landmarks) {
      if (now - lastSeen < 170) return
      gesture = 'none'
      candidate = null
      onFrame({ gesture, x, y, landmarks: [] })
      return
    }

    const next = classify(result.worldLandmarks[0], gesture)
    if (gesture === 'none') gesture = 'neutral'
    if (candidate !== next) {
      candidate = next
      since = now
    }
    if (now - since >= 75) gesture = candidate

    const center = axis => (landmarks[0][axis] + landmarks[5][axis] + landmarks[17][axis]) / 3
    const alpha = 1 - Math.exp((lastSeen - now) / 65)
    x += (1 - center('x') - x) * alpha
    y += (center('y') - y) * alpha
    lastSeen = now
    onFrame({ gesture, x, y, landmarks })
  }
}

const cameraErrors = {
  NotAllowedError: '摄像头未授权',
  NotFoundError: '未找到可用的摄像头',
  NotReadableError: '摄像头正在使用中，请稍后重试',
}

export function createHandTracker({ video, onFrame, onState, onProgress, onQuickFrame }) {
  let session, preparedCanvas

  function getDetectorCanvas() {
    if (!window.WebAssembly || !window.AbortController) return
    const canvas = document.createElement('canvas')
    if (canvas.getContext('webgl2') || canvas.getContext('webgl')) return canvas
  }

  function warmUp() {
    const network = navigator.connection
    if (import.meta.env.MODE === 'offline' || session || document.hidden || !navigator.mediaDevices?.getUserMedia ||
        network?.saveData || /2g/.test(network?.effectiveType)) return
    preparedCanvas = getDetectorCanvas()
    if (preparedCanvas) preloadDetector()
  }

  function stop() {
    if (!session) return cancelPreload()
    release()
    onState('off')
  }

  function release() {
    const current = session
    session = null
    cancelAnimationFrame(current.frame)
    clearTimeout(current.timeout)
    current.download?.abort()
    cancelPreload()
    current.stream?.getTracks().forEach(track => track.stop())
    video.srcObject = null
    current.detector?.close()
  }

  async function start() {
    if (session) return
    const current = {}
    session = current
    onState('loading')

    function fail(message) {
      if (session !== current) return
      release()
      onState('error', message)
    }

    if (!window.isSecureContext) return fail('请使用 HTTPS 或 localhost 打开页面')
    if (!navigator.mediaDevices?.getUserMedia) return fail('此浏览器不支持摄像头')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      })
      // The user may close the control while the permission prompt is up.
      if (session !== current) {
        stream.getTracks().forEach(track => track.stop())
        return
      }
      current.stream = stream
      stream.getVideoTracks()[0].addEventListener('ended', () => fail('摄像头已断开，请重新开启'))
      video.muted = true
      video.playsInline = true
      video.srcObject = stream
      current.timeout = setTimeout(() => fail('没有收到摄像头画面，请重新开启'), 12000)
      await video.play()
    } catch (error) {
      return fail(cameraErrors[error.name] || '无法打开摄像头，请稍后重试')
    }

    if (session !== current) return
    clearTimeout(current.timeout)
    // Give the camera an immediate use even on a cold, slow connection.
    const readWave = createWaveReader()
    const readHand = createQuickReader()
    let sampled = -Infinity, lastVideo = performance.now()
    function hasFrame(now) {
      if (video.readyState >= 2 && video.videoWidth && !video.paused && !current.stream.getVideoTracks()[0].muted) {
        lastVideo = now
        return true
      }
      if (now - lastVideo > 8000) fail('摄像头没有传回画面，请重新开启')
      return false
    }
    function watchQuickGestures(now) {
      if (session !== current || current.detector) return
      current.frame = requestAnimationFrame(watchQuickGestures)
      if (now - sampled < 75 || !hasFrame(now)) return
      sampled = now
      try {
        onQuickFrame(readHand(video, now), readWave(video), now)
      } catch {
        fail('无法读取摄像头画面，请重新开启')
      }
    }
    current.frame = requestAnimationFrame(watchQuickGestures)
    const glCanvas = preparedCanvas || getDetectorCanvas()
    preparedCanvas = null
    if (!glCanvas) {
      cancelPreload()
      return onState('quick')
    }
    onState('preparing')
    try {
      current.download = new AbortController()
      const detector = await loadDetector(current.download.signal, percent => {
        if (session === current) onProgress(percent)
      }, glCanvas)
      if (session !== current) return detector?.close()
      current.detector = detector
      cancelAnimationFrame(current.frame)
    } catch (error) {
      if (session !== current) return
      console.warn('Hand detector initialization failed', error)
      current.download.abort()
      onState('quick')
      return
    }

    const update = smoothFrames(onFrame)
    const interval = navigator.hardwareConcurrency <= 4 ? 80 : 50
    const source = document.createElement('canvas')
    const ctx = source.getContext('2d', { alpha: false })
    let lastFrame = -Infinity, ready = false
    function tick(now) {
      if (session !== current) return
      current.frame = requestAnimationFrame(tick)
      // Some embedded browsers never advance currentTime on a live stream.
      // Pace inference with the animation clock and sample the actual pixels.
      if (now - lastFrame < interval || !hasFrame(now)) return
      lastFrame = now
      try {
        // Use a 2D frame for consistent video-to-texture uploads in WebViews.
        const scale = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight))
        const w = Math.round(video.videoWidth * scale), h = Math.round(video.videoHeight * scale)
        if (source.width !== w || source.height !== h) {
          source.width = w
          source.height = h
        }
        ctx.drawImage(video, 0, 0, w, h)
        const result = current.detector.detectForVideo(source, now)
        if (!ready) {
          ready = true
          onState('ready')
        }
        update(result, now)
      } catch (error) {
        console.warn('Hand tracking failed', error)
        // Preserve basic gestures if an embedded browser loses WebGL.
        cancelAnimationFrame(current.frame)
        const detector = current.detector
        current.detector = null
        current.frame = requestAnimationFrame(watchQuickGestures)
        onState('quick')
        detector.close()
      }
    }
    current.frame = requestAnimationFrame(tick)
  }

  return { start, stop, warmUp }
}
