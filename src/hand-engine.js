import { assetURL } from './assets.js'
import { model, simd, basic } from 'virtual:gesture-assets'
import simdLoader from '@mediapipe/tasks-vision/vision_wasm_internal.js?url'
import basicLoader from '@mediapipe/tasks-vision/vision_wasm_nosimd_internal.js?url'

// Only immutable model and WASM chunks are eligible for persistent storage.
// A private browsing mode or a stalled storage backend must not block startup.
async function optionalCache(operation) {
  let timer
  try {
    return await Promise.race([
      operation(),
      new Promise(resolve => { timer = setTimeout(resolve, 1000) }),
    ])
  } catch {
    return undefined
  } finally {
    clearTimeout(timer)
  }
}

async function openChunkCache() {
  if (!import.meta.env.PROD || import.meta.env.MODE === 'offline') return
  const name = 'christmas-tree:gesture-v1:' + new URL('.', location.href).pathname
  const cache = await caches.open(name)
  // This origin may host other apps. Only prune our own build's old hashes.
  const active = new Set([...model.urls, ...basic.urls, ...simd.urls])
  cache.keys().then(keys => Promise.all(keys
    .filter(request => !active.has(request.url))
    .map(request => cache.delete(request)))).catch(() => {})
  return cache
}

async function readChunk(cache, file, index, signal, report) {
  const url = file.urls[index]
  const chunkSize = file.urls.length === 1 ? file.size : file.chunkSize
  const expected = Math.min(chunkSize, file.size - index * chunkSize)
  if (cache) {
    const hit = await optionalCache(async () => (await cache.match(url))?.blob())
    if (hit?.size === expected) {
      report(expected)
      return hit
    }
  }
  const part = await download(url, signal, report, expected)
  // Save completed chunks individually, including during a partial preload.
  if (cache) void optionalCache(() => cache.put(url, new Response(part)))
  return part
}

async function download(url, signal, report, expected) {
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
        if (blob.size !== expected) throw new Error('Incomplete gesture chunk')
        report(blob.size)
        return blob
      }
      const reader = response.body.getReader()
      const chunks = []
      let size = 0
      while (true) {
        const { done, value } = await reader.read()
        if (done) {
          if (size !== expected) throw new Error('Incomplete gesture chunk')
          return new Blob(chunks)
        }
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
  const cache = await optionalCache(openChunkCache)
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
      file.parts[i] = await readChunk(cache, file, i, signal, size => {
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

// The preload and camera share one transfer, never a stream or detector.
let transfer

async function prepare(job) {
  const { FilesetResolver, HandLandmarker } = await import('@mediapipe/tasks-vision')
  const fast = await FilesetResolver.isSimdSupported()
  const engine = fast ? simd : basic
  const wasmLoaderPath = await assetURL(fast ? simdLoader : basicLoader)
  const assets = { HandLandmarker, wasmLoaderPath }
  if (import.meta.env.MODE === 'offline') {
    const [wasmBinaryPath, modelAssetPath] = await Promise.all([assetURL(engine.urls[0]), assetURL(model.urls[0])])
    Object.assign(assets, { wasmBinaryPath, modelAssetPath })
  } else {
    const files = await getFiles(engine, job.controller.signal, percent => {
      job.percent = percent
      job.progress?.(percent)
    })
    Object.assign(assets, files)
  }
  job.done = true
  return assets
}

function stopTransfer(job) {
  if (!job || job.done) return
  job.controller.abort()
  if (transfer === job) transfer = undefined
}

function startTransfer() {
  if (!transfer) {
    const job = { controller: new AbortController(), percent: 0 }
    transfer = job
    job.promise = prepare(job).catch(error => {
      stopTransfer(job)
      throw error
    })
  }
  return transfer
}

export function preloadDetector() {
  if (import.meta.env.MODE === 'offline') return
  // A user-initiated start can retry a failed speculative transfer.
  return startTransfer().promise.then(() => {}, () => {})
}

export function cancelPreload() {
  stopTransfer(transfer)
}

export async function loadDetector(signal, progress, canvas) {
  if (signal.aborted) return
  const job = startTransfer()
  const cancel = () => stopTransfer(job)
  signal.addEventListener('abort', cancel)
  job.progress = progress
  let assets
  try {
    if (job.percent && !job.done) progress(job.percent)
    assets = await job.promise
  } finally {
    signal.removeEventListener('abort', cancel)
    job.progress = undefined
  }
  if (signal.aborted) return
  const { HandLandmarker, wasmLoaderPath } = assets
  const wasmBinaryPath = assets.wasmBinaryPath ?? URL.createObjectURL(assets.wasm)
  const modelAssetPath = assets.modelAssetPath ?? URL.createObjectURL(assets.data)
  try {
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
