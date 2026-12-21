// Silent Night in 6/8. Each melody entry is [eighth-note offset, MIDI pitch].
const C = [48, 55, 64]
const F = [41, 57, 60]
const G = [43, 53, 59]
const opening = [[0, 79], [1.5, 81], [2, 79], [3, 76]]
const answer = [[0, 81], [2, 81], [3, 84], [4.5, 83], [5, 81]]
const score = [
  [C, opening], [C, opening],
  [G, [[0, 86], [2, 86], [3, 83]]],
  [C, [[0, 84], [2, 84], [3, 79]]],
  [F, answer], [C, opening], [F, answer], [C, opening],
  [G, [[0, 86], [2, 86], [3, 89], [4.5, 86], [5, 83]]],
  [C, [[0, 84], [3, 88]]],
  [C, [[0, 84], [1.5, 79], [2, 76], [3, 79], [4.5, 77], [5, 74]], G],
  [C, [[0, 72]]],
]
const chimes = {
  gather: [91, 88, 84, 79, 72],
  scatter: [72, 79, 84, 88, 91],
  spin: [79, 84, 88, 84, 79],
  firework: [72, 84, 91, 96, 93, 88, 91],
}
const eighth = 0.42

function makeRoom(ctx) {
  const input = ctx.createGain()
  const master = ctx.createGain()
  master.gain.value = 0
  input.connect(master).connect(ctx.destination)

  const room = ctx.createConvolver()
  const impulse = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 2.2), ctx.sampleRate)
  for (let channel = 0; channel < 2; channel++) {
    const data = impulse.getChannelData(channel)
    for (let i = Math.floor(ctx.sampleRate * 0.025); i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3
    }
  }
  room.buffer = impulse
  const wet = ctx.createGain()
  wet.gain.value = 0.28
  input.connect(room).connect(wet).connect(master)
  return { input, master }
}

export function createMusic() {
  let ctx, input, master, timer, pause
  let enabled = false
  let bar = 0
  let next = 0
  let lastChime = -1

  function tone(pitch, ratio, start, volume, attack, length, sustain = 0) {
    const osc = ctx.createOscillator()
    const envelope = ctx.createGain()
    osc.frequency.value = 440 * 2 ** ((pitch - 69) / 12) * ratio
    const gain = envelope.gain
    gain.setValueAtTime(0, start)
    gain.linearRampToValueAtTime(volume, start + attack)
    if (sustain) gain.linearRampToValueAtTime(volume * 0.7, start + sustain)
    gain.exponentialRampToValueAtTime(0.00001, start + length)
    osc.connect(envelope).connect(input)
    osc.start(start)
    osc.stop(start + length)
  }

  function bell(pitch, start, volume) {
    tone(pitch, 1, start, volume, 0.009, 3.2)
    tone(pitch, 2.006, start, volume * 0.19, 0.006, 1.25)
    tone(pitch, 3.985, start, volume * 0.075, 0.005, 0.55)
  }

  function chord(notes, start, beats) {
    const hold = beats * eighth
    notes.forEach((pitch, i) => {
      tone(pitch, 1, start, 0.045, 0.32, hold + 1.3, hold)
      tone(pitch, 1.004, start, 0.022, 0.42, hold + 1.3, hold)
      tone(pitch, 2, start, 0.009, 0.36, hold + 1.2, hold)
      bell(pitch + 12, start + i * eighth, 0.031)
    })
  }

  function schedule() {
    if (next > ctx.currentTime + 0.5) return
    next = Math.max(next, ctx.currentTime + 0.04)
    const [harmony, melody, change] = score[bar]
    chord(harmony, next, change ? 3 : 6)
    if (change) chord(change, next + 3 * eighth, 3)
    for (const [beat, pitch] of melody) {
      bell(pitch, next + beat * eighth, beat % 3 === 0 ? 0.125 : 0.088)
    }
    next += 6 * eighth
    bar = (bar + 1) % score.length
    if (bar === 0) next += 2 * eighth
  }

  async function sync() {
    if (!ctx) return
    clearTimeout(pause)
    if (enabled && !document.hidden) {
      await ctx.resume()
      if (!enabled || document.hidden) return
      master.gain.setTargetAtTime(0.68, ctx.currentTime, 0.07)
      if (!timer) {
        schedule()
        timer = setInterval(schedule, 220)
      }
    } else {
      clearInterval(timer)
      timer = undefined
      master.gain.setTargetAtTime(0, ctx.currentTime, 0.025)
      pause = setTimeout(() => ctx.suspend(), 160)
    }
  }

  async function setEnabled(value) {
    if (value && !ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)()
      const room = makeRoom(ctx)
      input = room.input
      master = room.master
      document.addEventListener('visibilitychange', sync)
    }
    enabled = value
    await sync()
  }

  function chime(kind) {
    if (!enabled || !timer || !chimes[kind] || ctx.currentTime - lastChime < 0.4) return
    lastChime = ctx.currentTime
    chimes[kind].forEach((pitch, i) => bell(pitch, lastChime + i * 0.072, 0.056))
  }

  return { setEnabled, chime }
}
