// While the hand model downloads, match horizontal motion in a tiny
// grayscale image. This path only turns the tree, never infers a pose.
export function createWaveReader() {
  const canvas = document.createElement('canvas')
  const w = canvas.width = 64
  const h = canvas.height = 48
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  let last, direction = 0
  return video => {
    ctx.drawImage(video, 0, 0, w, h)
    const rgba = ctx.getImageData(0, 0, w, h).data
    const current = new Uint8Array(w * h)
    const previous = last
    for (let i = 0; i < current.length; i++) {
      const j = i * 4
      current[i] = (rgba[j] + 2 * rgba[j + 1] + rgba[j + 2]) >> 2
    }
    last = current
    if (!previous) return 0

    const changed = []
    let baseline = 0
    for (let y = 2; y < h - 2; y++) {
      for (let x = 10; x < w - 10; x++) {
        const i = y * w + x
        const diff = Math.abs(previous[i] - current[i])
        if (diff < 24) continue
        changed.push(i)
        baseline += diff
      }
    }
    // Ignore sensor noise, exposure jumps and movement of the whole camera.
    if (changed.length < 28 || changed.length > 840) {
      direction = 0
      return 0
    }
    let best = baseline * .48, shift = 0
    for (let dx = -10; dx <= 10; dx++) {
      for (let dy = -2; dy <= 2; dy++) {
        let error = 0
        const offset = dy * w + dx
        for (const i of changed) {
          error += Math.abs(current[i] - previous[i + offset])
          if (error >= best) break
        }
        if (error < best) {
          best = error
          shift = Math.abs(dx) > Math.abs(dy) ? dx : 0
        }
      }
    }
    // Require two consecutive shifts in the same direction.
    const confirmed = direction * shift > 0
    direction = shift
    return confirmed ? shift / w : 0
  }
}
