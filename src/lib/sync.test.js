import { describe, expect, it } from 'vitest'
import { DEFAULT_REPEAT } from './repeat.js'
import { freshSync, stepSync } from './sync.js'
import { normalizeTimings } from './timing.js'

// Simulated chapter audio: intro 0-1000, ayat 1..4 = 1000-3000, 3000-5000, 5000-7000, 7000-9000.
const mk = (gap = 0) => normalizeTimings([1, 2, 3, 4].map((n) => ({ verse_key: `9:${n}`, timestamp_from: 1000 + (n - 1) * 2000, timestamp_to: 3000 + (n - 1) * 2000 - gap, segments: [] })))
const R = (o) => ({ ...DEFAULT_REPEAT, ...o })

/** Play the simulated audio: advances the clock by dt, applies seek effects, returns the ayah trace. */
function simulate(timings, repeat, { dt = 50, until = 40000, start = 0, jumpAt = null } = {}) {
  let s = freshSync()
  let t = start
  const trace = []
  const listened = []
  for (let step = 0; t < until && step < 4000; step++) {
    if (jumpAt && step === jumpAt.step) t = jumpAt.to
    const r = stepSync(s, t, timings, repeat, 1)
    s = r.state
    for (const e of r.effects) {
      if (e.type === 'seek') t = e.ms
      if (e.type === 'ayah' && trace.at(-1) !== e.ayah) trace.push(e.ayah)
      if (e.type === 'listened') listened.push(e.ayah)
    }
    t += dt
    if (t >= timings.at(-1).to) break
  }
  return { trace, listened, s }
}

describe('stepSync', () => {
  it('walks ayat in order with repeat off and reports listened ayat', () => {
    const { trace, listened } = simulate(mk(), R({ mode: 'off' }))
    expect(trace).toEqual([1, 2, 3, 4])
    expect(listened).toEqual([1, 2, 3, 4])
  })
  it('stays silent about the current ayah during the intro window', () => {
    const r = stepSync(freshSync(), 500, mk(), R({ mode: 'off' }))
    expect(r.state.idx).toBe(-1)
    expect(r.effects).toEqual([])
  })
  it('repeat each ayah 2x plays every ayah twice', () => {
    const { trace } = simulate(mk(), R({ mode: 'ayah', count: 2 }))
    expect(trace).toEqual([1, 2, 3, 4]) // dedup of consecutive repeats; see counts below
    const timings = mk()
    let s = freshSync(), t = 1000, replays = 0
    while (t < 9000 && replays < 20) {
      const r = stepSync(s, t, timings, R({ mode: 'ayah', count: 2 }), 1)
      s = r.state
      for (const e of r.effects) if (e.type === 'seek') { t = e.ms; replays++ }
      t += 50
    }
    expect(replays).toBe(4) // one replay per ayah (2 plays each)
  })
  it('loops a range forever until the user changes mode', () => {
    const { trace } = simulate(mk(), R({ mode: 'range', from: 2, to: 3, loops: Infinity, chapter: 9 }), { until: 30000, start: 1000 })
    expect(trace.slice(0, 6)).toEqual([1, 2, 3, 2, 3, 2])
  })
  it('a range loop of 2 exits after two passes', () => {
    const { trace } = simulate(mk(), R({ mode: 'range', from: 2, to: 3, loops: 2 }), { start: 1000 })
    expect(trace).toEqual([1, 2, 3, 2, 3, 4])
  })
  it('still repeats when the tick stalls and skips over the boundary (late handling)', () => {
    const timings = mk()
    const rep = R({ mode: 'ayah', count: Infinity })
    let s = freshSync()
    s = stepSync(s, 1500, timings, rep, 1).state // inside ayah 1
    const r = stepSync(s, 3010, timings, rep, 1) // stalled: jumped 1.5 s, now inside ayah 2's window
    expect(r.effects.find((e) => e.type === 'seek')).toEqual({ type: 'seek', ms: 1000 })
    expect(r.state.idx).toBe(0)
  })
  it('handles gaps between ayah windows without flip-flopping', () => {
    const timings = mk(120) // each ayah ends 120 ms before the next starts
    const { trace } = simulate(timings, R({ mode: 'off' }))
    expect(trace).toEqual([1, 2, 3, 4])
  })
  it('a user seek resets the repeat counter', () => {
    const timings = mk()
    const rep = R({ mode: 'ayah', count: 3 })
    let s = freshSync()
    s = stepSync(s, 1500, timings, rep, 1).state
    s = stepSync(s, 2950, timings, rep, 1).state // end of ayah 1 -> replay #1 (plays = 1)
    expect(s.plays).toBe(1)
    s = stepSync(s, 6000, timings, rep, 1).state // user jumps into ayah 3
    expect(s.idx).toBe(2)
    expect(s.plays).toBe(0)
  })
  it('does nothing special at the very end: lets the media element end', () => {
    const timings = mk()
    let s = freshSync()
    s = stepSync(s, 8000, timings, R({ mode: 'off' }), 1).state
    const r = stepSync(s, 8950, timings, R({ mode: 'off' }), 1)
    expect(r.effects).toEqual([{ type: 'listened', ayah: 4 }])
    expect(r.state.handled).toBe(3)
  })
})

describe('stepSync range end (stopAfter)', () => {
  const run = (repeat, stopAfter, opts = {}) => {
    let s = freshSync(); let t = opts.start ?? 0; const ends = []; const trace = []; let seeks = 0
    const timings = mk()
    for (let step = 0; step < 3000 && t < 9500; step++) {
      if (opts.jump && step === opts.jump.step) t = opts.jump.to
      const r = stepSync(s, t, timings, repeat, 1, stopAfter)
      s = r.state
      for (const e of r.effects) { if (e.type === 'seek') { t = e.ms; seeks++ } if (e.type === 'rangeEnd') ends.push(t); if (e.type === 'ayah' && trace.at(-1) !== e.ayah) trace.push(e.ayah) }
      if (ends.length && !opts.keepGoing) break
      t += opts.dt ?? 50
    }
    return { ends, trace, seeks }
  }
  it('does nothing without stopAfter (whole-surah items)', () => {
    expect(run(R({ mode: 'off' }), null, { keepGoing: true }).ends).toEqual([])
  })
  it('fires once at the end of the last ayah of the range, before later ayat are reached', () => {
    const { ends, trace } = run(R({ mode: 'off' }), 2, { start: 1000 })
    expect(ends).toHaveLength(1)
    expect(ends[0]).toBeGreaterThanOrEqual(5000 - 100)
    expect(ends[0]).toBeLessThan(5000)
    expect(trace).toEqual([1, 2])
  })
  it('fires exactly once even if ticks keep coming (no double advance)', () => {
    const { ends } = run(R({ mode: 'off' }), 2, { start: 1000, keepGoing: true, dt: 20 })
    expect(ends).toHaveLength(1)
  })
  it('a range that ends on the last ayah of the chapter fires once too', () => {
    const { ends } = run(R({ mode: 'off' }), 4, { start: 7000, keepGoing: true })
    expect(ends).toHaveLength(1)
  })
  it('late ticks (throttled tab) that jump far past the end still end the range', () => {
    const { ends } = run(R({ mode: 'off' }), 2, { start: 1000, jump: { step: 5, to: 8000 } })
    expect(ends).toHaveLength(1)
  })
  it('ayah repeat wins: the range only ends after the last ayah has played its count', () => {
    const { ends, seeks } = run(R({ mode: 'ayah', count: 2 }), 2, { start: 1000 })
    expect(ends).toHaveLength(1)
    expect(seeks).toBe(2) // ayah 1 and ayah 2 are each replayed once before the range ends
  })
  it('a looping A-B range inside the playlist range keeps looping (no end)', () => {
    const { ends } = run(R({ mode: 'range', from: 1, to: 2, loops: Infinity }), 2, { start: 1000, keepGoing: true })
    expect(ends).toEqual([])
  })
})

