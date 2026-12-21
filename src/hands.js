import { assetURL } from './assets.js'
import simdLoader from '@mediapipe/tasks-vision/vision_wasm_internal.js?url'
import simdBinary from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url'
import basicLoader from '@mediapipe/tasks-vision/vision_wasm_nosimd_internal.js?url'
import basicBinary from '@mediapipe/tasks-vision/vision_wasm_nosimd_internal.wasm?url'

async function loadDetector() {
  const { FilesetResolver, HandLandmarker } = await import('@mediapipe/tasks-vision')
  const files = await FilesetResolver.isSimdSupported()
    ? { wasmLoaderPath: simdLoader, wasmBinaryPath: simdBinary }
    : { wasmLoaderPath: basicLoader, wasmBinaryPath: basicBinary }
  const [wasmLoaderPath, wasmBinaryPath, modelAssetPath] = await Promise.all([
    assetURL(files.wasmLoaderPath), assetURL(files.wasmBinaryPath),
    assetURL(import.meta.env.BASE_URL + 'hand/hand_landmarker.task'),
  ])
  return HandLandmarker.createFromOptions({ wasmLoaderPath, wasmBinaryPath }, {
    baseOptions: { modelAssetPath },
    runningMode: 'VIDEO',
    numHands: 1,
  })
}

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
  if (extended.length >= 3 && extended[0] === 8) return 'open'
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
    if (now - since >= 95) gesture = candidate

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

export function createHandTracker({ video, onFrame, onState }) {
  let session

  function stop() {
    if (!session) return
    release()
    onState('off')
  }

  function release() {
    window.removeEventListener('pagehide', stop)
    cancelAnimationFrame(session.frame)
    session.stream?.getTracks().forEach(track => track.stop())
    video.srcObject = null
    session.detector?.close()
    session = null
  }

  async function start() {
    if (session) return
    const current = {}
    session = current
    window.addEventListener('pagehide', stop)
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
      onState('preparing')
      await video.play()
    } catch (error) {
      return fail(cameraErrors[error.name] || '无法打开摄像头，请稍后重试')
    }

    if (session !== current) return
    try {
      const detector = await loadDetector()
      if (session !== current) return detector.close()
      current.detector = detector
    } catch {
      return fail('手势模型加载失败，请刷新页面重试')
    }

    const update = smoothFrames(onFrame)
    const interval = navigator.hardwareConcurrency <= 4 ? 80 : 50
    let lastTime = -1, lastFrame = -Infinity
    function tick(now) {
      if (session !== current) return
      current.frame = requestAnimationFrame(tick)
      // Cap inference at 20 fps and skip duplicate camera frames.
      if (now - lastFrame < interval || video.readyState < 2 || video.currentTime === lastTime) return
      lastTime = video.currentTime
      lastFrame = now
      try {
        update(current.detector.detectForVideo(video, now), now)
      } catch {
        fail('手势识别中断，请重新开启')
      }
    }
    current.frame = requestAnimationFrame(tick)
    onState('ready')
  }

  return { start, stop }
}
