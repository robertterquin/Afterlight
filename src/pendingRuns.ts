const KEY = 'afterlight.pendingRuns'
type PendingRun = { placementTicks: number[]; height: number; perfects?: number; usedNarrowSnap?: boolean }
type PendingRuns = Record<string, PendingRun>

export function readPendingRuns(): PendingRuns {
  try {
    const runs: PendingRuns = JSON.parse(window.localStorage.getItem(KEY) ?? '{}')
    if (!runs || typeof runs !== 'object' || Array.isArray(runs)) return {}
    return Object.fromEntries(Object.entries(runs).filter(([date, run]) =>
      /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isSafeInteger(run?.height) && run.height > 0
      && Array.isArray(run.placementTicks) && run.placementTicks.length > 0
      && run.placementTicks.every((tick) => Number.isSafeInteger(tick) && tick >= 0)
      && (run.perfects === undefined || (Number.isInteger(run.perfects) && run.perfects >= 0 && run.perfects <= run.height)),
    ))
  } catch {
    return {}
  }
}

function writePendingRuns(runs: PendingRuns) {
  try {
    if (Object.keys(runs).length > 0) window.localStorage.setItem(KEY, JSON.stringify(runs))
    else window.localStorage.removeItem(KEY)
  } catch {
  }
}

export function rememberPendingRun(date: string, run: PendingRun & { perfects: number }) {
  const runs = readPendingRuns()
  const best = runs[date]
  if (best && (best.height > run.height || (best.height === run.height && (best.perfects ?? best.height) >= run.perfects))) return
  writePendingRuns({ ...runs, [date]: run })
}

export function forgetPendingRun(date: string, ticks: number[]) {
  const runs = readPendingRuns()
  if (JSON.stringify(runs[date]?.placementTicks) !== JSON.stringify(ticks)) return
  delete runs[date]
  writePendingRuns(runs)
}
