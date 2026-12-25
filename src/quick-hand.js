// A small silhouette reader for the first frames, before the landmark model
// is available. Prefer separated fingers over a compact hand with a wrist.
function shape(pixels, stride, id, left, top, right, bottom, area) {
  const width = right - left + 1, height = bottom - top + 1
  if (width < 13 || height < 17 || height < width * .82 ||
      height > width * 3.9 || area < width * height * .15) return
  const minFinger = Math.max(1, Math.round(width * .048))
  let fingers = 0, palm = 0, solid = 0, wrist = 0, crown = 0, touching = 0
  // Scan from fingertips to wrist. Finger gaps must persist across rows;
  // isolated highlights or noisy pixels don't count as fingers.
  for (let y = top; y <= bottom; y++) {
    let run = 0, count = 0, filled = 0
    for (let x = left; x <= right + 1; x++) {
      if (pixels[y * stride + x] === id && x <= right) {
        run++
        filled++
      } else if (run) {
        if (run >= minFinger && run < width * .35) count++
        run = 0
      }
    }
    const depth = (y - top) / width
    const coverage = filled / width
    if (depth < .12 && coverage < .76) crown++
    if (depth < .8 && count >= 3 && coverage > .2) fingers++
    if (depth > .3 && depth < 1.45 && coverage > .43) palm++
    if (depth < .87 && coverage > .75) solid++
    if (depth > .82 && depth < 1.4 && coverage > .23 && coverage < .8) wrist++
    if (coverage > .97) touching++
  }
  if (palm < width * .2 || touching > height * .7) return
  // Gaps between knuckles can look like fingers for a few rows.
  if (fingers <= Math.max(3, width * .12) && crown && solid > width * .32 && wrist > width * .1) return 'fist'
  if (fingers >= Math.max(3, width * .12)) return 'open'
}

// An OK gesture leaves a closed, roughly circular opening on the thumb
// side of the palm. Gaps between spread fingers reach the outside.
function fingerRing(pixels, stride, id, left, top, right, bottom, queue) {
  const width = right - left + 1, height = bottom - top + 1
  const seen = new Uint8Array(width * height)
  for (let i = 0; i < seen.length; i++) {
    if (seen[i]) continue
    const x = i % width, y = Math.floor(i / width)
    if (pixels[(top + y) * stride + left + x] === id) continue
    queue[0] = i
    seen[i] = 1
    let minX = x, maxX = x, maxY = y, area = 1, outside = false
    for (let j = 0; j < area; j++) {
      const p = queue[j], px = p % width, py = Math.floor(p / width)
      if (!px || !py || px === width - 1 || py === height - 1) outside = true
      minX = Math.min(minX, px)
      maxX = Math.max(maxX, px)
      maxY = Math.max(maxY, py)
      for (let k = 0; k < 4; k++) {
        const nx = px + (k === 0 ? -1 : k === 1 ? 1 : 0)
        const ny = py + (k === 2 ? -1 : k === 3 ? 1 : 0)
        const n = ny * width + nx
        if (nx < 0 || ny < 0 || nx >= width || ny >= height || seen[n] ||
            pixels[(top + ny) * stride + left + nx] === id) continue
        seen[n] = 1
        queue[area++] = n
      }
    }
    const a = maxX - minX + 1, b = maxY - y + 1
    if (outside || a < Math.max(4, width * .12) || a > width * .45 || b < .55 * a ||
        b > 1.8 * a || area < .48 * a * b || y < width * .2 || y > width) continue
    const cx = (minX + maxX) * .5
    if (Math.abs(cx / width - .5) > .1) return { x: left + cx, y: top + (y + maxY) * .5 }
  }
}

function findHand(pixels, w, h, queue) {
  let best = null, score = 0, id = 1
  for (let start = w + 1; start < pixels.length - w; start++) {
    if (pixels[start] !== 1) continue
    // Flood fill one connected region. The one-pixel border stays empty.
    queue[0] = start
    pixels[start] = ++id
    let left = w, right = 0, bottom = 0, area = 1
    const top = Math.floor(start / w)
    for (let j = 0; j < area; j++) {
      const p = queue[j], x = p % w
      left = Math.min(left, x)
      right = Math.max(right, x)
      bottom = Math.max(bottom, Math.floor(p / w))
      for (let i = 0; i < 4; i++) {
        const n = p + (i === 0 ? -1 : i === 1 ? 1 : i === 2 ? -w : w)
        if (pixels[n] !== 1) continue
        pixels[n] = id
        queue[area++] = n
      }
    }
    if (area < 95 || area > w * h * .65) continue
    const gesture = shape(pixels, w, id, left, top, right, bottom, area)
    if (!gesture) continue
    const weight = area * (gesture === 'open' ? 10 : 1)
    if (weight <= score) continue
    score = weight
    best = { gesture, x: left / w, y: top / h, width: (right - left + 1) / w, height: (bottom - top + 1) / h }
    if (gesture === 'open') {
      const ring = fingerRing(pixels, w, id, left, top, right, bottom, queue)
      if (ring) {
        best.gesture = 'pinch'
        best.pinch = { x: ring.x / w, y: ring.y / h }
      }
    }
  }
  return best
}

export function createQuickReader() {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  let background, warm, foreground, queue, previous, since, lastOpen
  return (video, now) => {
    const scale = 160 / Math.max(video.videoWidth, video.videoHeight)
    const w = Math.round(video.videoWidth * scale), h = Math.round(video.videoHeight * scale)
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
      warm = new Uint16Array(w * h)
      foreground = new Uint16Array(w * h)
      queue = new Uint16Array(w * h)
      background = previous = lastOpen = null
    }
    ctx.drawImage(video, 0, 0, w, h)
    const data = ctx.getImageData(0, 0, w, h).data
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const p = y * w + x, offset = 4 * p
        const r = data[offset], g = data[offset + 1], b = data[offset + 2]
        // Two independent masks: chromatic contrast for a hand already in
        // view, and a color-independent foreground for uneven lighting.
        warm[p] = r > 28 && r - g > 5 && r - b > 5 && g > r * .38 && g > b * .72
        if (background) foreground[p] = Math.abs(r - background[offset]) + Math.abs(g - background[offset + 1]) +
          Math.abs(b - background[offset + 2]) > 105
      }
    }
    let hand = findHand(warm, w, h, queue)
    if (!background) {
      // Never save an already raised palm as the empty view. Otherwise
      // lowering it would leave the same open hand in the difference mask.
      if (!hand) background = data
    } else if (!hand) hand = findHand(foreground, w, h, queue)
    // A round object alone isn't evidence of a fist. Require the open
    // hand first and a subsequent closure in roughly the same area.
    if (hand?.gesture === 'fist' && (!lastOpen || now - lastOpen.time > 8000 ||
        Math.abs(hand.x + hand.width / 2 - lastOpen.x) > .3)) hand = null
    if (hand?.gesture !== previous) {
      previous = hand?.gesture
      since = now
    }
    if (!hand || now - since < 105) return null
    if (hand.gesture === 'open') lastOpen = { time: now, x: hand.x + hand.width / 2 }
    return hand
  }
}
