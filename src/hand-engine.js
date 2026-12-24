import { assetURL } from './assets.js'
import { model, simd, basic } from 'virtual:gesture-assets'
import simdLoader from '@mediapipe/tasks-vision/vision_wasm_internal.js?url'
import basicLoader from '@mediapipe/tasks-vision/vision_wasm_nosimd_internal.js?url'

// Retain only the static detector files for this page. A restarted camera
// gets a new detector and stream without relying on the browser's HTTP cache.
let loadedFiles

async function download(url, signal, report) {
  for (let attempt = 0; ; attempt++) {
    const controller = new AbortController()
    const cancel = () => controller.abort()
    let timeout = setTimeout(cancel, 120000)
    signal.addEventListener('abort', cancel)
    try {
      if (signal.aborted) throw new Error('Cancelled')
      const response = await fetch(url, { signal: controller.signal, cache: attempt ? 'reload' : 'force-cache' })
      if (!response.ok) throw new Error('HTTP ' + response.status)
      if (!response.body?.getReader) {
        const blob = await response.blob()
        report(blob.size)
        return blob
      }
      const reader = response.body.getReader()
      const chunks = []
      let size = 0
      while (true) {
        const { done, value } = await reader.read()
        if (done) return new Blob(chunks)
        // Slow links are fine. Only abandon a transfer that stops advancing.
        clearTimeout(timeout)
        timeout = setTimeout(cancel, 90000)
        chunks.push(value)
        size += value.byteLength
        report(size)
      }
    } catch (error) {
      if (signal.aborted || attempt >= 1) throw error
    } finally {
      clearTimeout(timeout)
      signal.removeEventListener('abort', cancel)
    }
  }
}

async function getFiles(engine, signal, progress) {
  // Interleave the two files so both start downloading even on a slow link.
  const files = [engine, model].map(source => ({ ...source, parts: [] }))
  const queue = []
  for (let i = 0; i < Math.max(engine.urls.length, model.urls.length); i++) {
    for (const file of files) if (file.urls[i]) queue.push({ file, i })
  }
  let received = 0, previous = 0
  async function worker() {
    while (queue.length && !signal.aborted) {
      const { file, i } = queue.shift()
      let counted = 0
      file.parts[i] = await download(file.urls[i], signal, size => {
        // Retrying the same part must not count its bytes twice.
        if (size <= counted) return
        received += size - counted
        counted = size
        const percent = Math.min(99, Math.floor(100 * received / (engine.size + model.size)))
        if (percent > previous) progress(percent)
        previous = percent
      })
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker))
  const wasm = new Blob(files[0].parts, { type: 'application/wasm' })
  const data = new Blob(files[1].parts)
  if (wasm.size !== engine.size || data.size !== model.size) throw new Error('Incomplete hand detector')
  return { wasm, data }
}

export async function loadDetector(signal, progress, canvas) {
  const { FilesetResolver, HandLandmarker } = await import('@mediapipe/tasks-vision')
  const fast = await FilesetResolver.isSimdSupported()
  const engine = fast ? simd : basic
  const wasmLoaderPath = await assetURL(fast ? simdLoader : basicLoader)
  let wasmBinaryPath, modelAssetPath
  if (import.meta.env.MODE === 'offline') {
    ;[wasmBinaryPath, modelAssetPath] = await Promise.all([assetURL(engine.urls[0]), assetURL(model.urls[0])])
  } else {
    if (!loadedFiles) loadedFiles = await getFiles(engine, signal, progress)
    const { wasm, data } = loadedFiles
    wasmBinaryPath = URL.createObjectURL(wasm)
    modelAssetPath = URL.createObjectURL(data)
  }
  try {
    if (signal.aborted) return
    progress(100)
    return await HandLandmarker.createFromOptions({ wasmLoaderPath, wasmBinaryPath }, {
      baseOptions: { modelAssetPath, delegate: 'CPU' },
      canvas,
      runningMode: 'VIDEO',
      minHandDetectionConfidence: .4,
      minHandPresenceConfidence: .4,
      minTrackingConfidence: .4,
      numHands: 1,
    })
  } finally {
    if (import.meta.env.MODE !== 'offline') {
      URL.revokeObjectURL(wasmBinaryPath)
      URL.revokeObjectURL(modelAssetPath)
    }
  }
}
