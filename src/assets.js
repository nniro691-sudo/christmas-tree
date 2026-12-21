// The single-file build stores the detector in inert script tags. Inflate just
// the chosen WASM variant, and only after camera access has been granted.
const cache = new Map()
export async function assetURL(path) {
  if (import.meta.env.MODE !== 'offline') return path
  if (cache.has(path)) return cache.get(path)
  const node = document.getElementById(path)
  const data = atob(node.textContent)
  const bytes = new Uint8Array(data.length)
  for (let i = 0; i < bytes.length; i++) bytes[i] = data.charCodeAt(i)
  let content = new Blob([bytes], { type: node.dataset.mime })
  if (node.dataset.compressed) {
    const decoded = content.stream().pipeThrough(new DecompressionStream('gzip'))
    content = await new Response(decoded, { headers: { 'Content-Type': node.dataset.mime } }).blob()
  }
  const url = URL.createObjectURL(content)
  cache.set(path, url)
  return url
}
