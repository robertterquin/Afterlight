import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { forgetPendingRun, readPendingRuns, rememberPendingRun } from '../src/pendingRuns.ts'

const day = '2026-11-13'
const first = { height: 2, perfects: 1, placementTicks: [60, 126] }
const better = { height: 2, perfects: 2, placementTicks: [60, 120] }
let stored: string | null

beforeEach(() => {
  stored = null
  Object.assign(globalThis, { window: { localStorage: {
    getItem: () => stored,
    setItem: (_key: string, value: string) => { stored = value },
    removeItem: () => { stored = null },
  } } })
})

test('pending runs rank by height, then perfects, then earliest run', () => {
  rememberPendingRun(day, first)
  rememberPendingRun(day, better)
  rememberPendingRun(day, { ...better, placementTicks: [59, 120] })
  rememberPendingRun(day, first)
  assert.deepEqual(readPendingRuns()[day], better)
  const taller = { height: 3, perfects: 0, placementTicks: [65, 121, 190] }
  rememberPendingRun(day, taller)
  rememberPendingRun(day, better)
  assert.deepEqual(readPendingRuns()[day], taller)
})

test('a delayed confirmation only removes the run it belongs to', () => {
  rememberPendingRun(day, first)
  rememberPendingRun(day, better)
  forgetPendingRun(day, first.placementTicks)
  assert.deepEqual(readPendingRuns()[day], better)
  forgetPendingRun(day, better.placementTicks)
  assert.equal(stored, null)
})

test('a queued run remembers that it needs the narrow landing verifier', () => {
  const run = { ...better, usedNarrowSnap: true }
  rememberPendingRun(day, run)
  rememberPendingRun(day, first)
  assert.deepEqual(readPendingRuns()[day], run)
})

test('malformed history cannot prevent replaying an older saved score', () => {
  const legacy = { height: 1, placementTicks: [60] }
  stored = JSON.stringify({ [day]: legacy, '2026-11-12': null, '2026-11-11': { height: 5 } })
  assert.deepEqual(readPendingRuns(), { [day]: legacy })
  stored = '{'
  assert.deepEqual(readPendingRuns(), {})
})
