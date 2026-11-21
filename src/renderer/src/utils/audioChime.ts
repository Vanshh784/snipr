/**
 * Delicate, modern Apple-style audio chime synthesized using the Web Audio API.
 * Plays a pleasant ascending harmonic chime (E5 -> G#5 -> B5 -> E6) with exponential decay.
 * Zero external audio assets required; completely seek-safe and local.
 */
let audioCtx: AudioContext | null = null

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  if (!audioCtx) {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext
    if (AudioContextClass) {
      audioCtx = new AudioContextClass()
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume()
  }
  return audioCtx
}

export function playCompletionChime(enabled: boolean = true): void {
  if (!enabled) return

  try {
    const ctx = getAudioContext()
    if (!ctx) return

    const now = ctx.currentTime

    // Notes: E5 (659.25Hz), G#5 (830.61Hz), B5 (987.77Hz), E6 (1318.51Hz)
    const notes = [
      { freq: 659.25, time: now + 0.0, dur: 0.45, gain: 0.08 },
      { freq: 830.61, time: now + 0.08, dur: 0.45, gain: 0.1 },
      { freq: 987.77, time: now + 0.16, dur: 0.5, gain: 0.11 },
      { freq: 1318.51, time: now + 0.24, dur: 0.65, gain: 0.13 }
    ]

    for (const note of notes) {
      const osc = ctx.createOscillator()
      const gainNode = ctx.createGain()

      osc.type = 'sine'
      osc.frequency.setValueAtTime(note.freq, note.time)

      // Soft attack & exponential decay
      gainNode.gain.setValueAtTime(0.0001, note.time)
      gainNode.gain.exponentialRampToValueAtTime(note.gain, note.time + 0.02)
      gainNode.gain.exponentialRampToValueAtTime(0.0001, note.time + note.dur)

      osc.connect(gainNode)
      gainNode.connect(ctx.destination)

      osc.start(note.time)
      osc.stop(note.time + note.dur)
    }
  } catch (err) {
    console.warn('[AudioChime] Unable to play sound:', err)
  }
}
