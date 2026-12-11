/**
 * 可见阶段核对案件与实时探针轨迹的本地持久化。
 *
 * 与业务记录库 load-timeline:entries 分开存放：
 *  - load-timeline:visibility-case:v1  核对案件（阶段时间线 / 证据 / 意见 / 核验单）
 *  - load-timeline:visibility-live:v1 探针在真实浏览器里观察到的会话轨迹
 * 首次读取时播种题述场景案件；已有内容（例如测试预置）一律尊重，不覆盖。
 */
import {
  createScenarioCase,
  LIVE_STORAGE_KEY,
  CASE_STORAGE_KEY,
  type LiveSession,
  type LiveTraceState,
  type ReviewCase,
  type VisibilityPhase,
  type FrameEvidence,
} from '@/domain/visibility-phase'

function readJson<T>(key: string): T | null {
  if (typeof window === 'undefined' || !window.localStorage) return null
  const raw = window.localStorage.getItem(key)
  if (!raw) return null
  try {
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

function writeJson(key: string, value: unknown): void {
  if (typeof window === 'undefined' || !window.localStorage) return
  try {
    window.localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // 存储不可用时（隐私模式/配额）仅保留内存态，不阻断核对。
  }
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

// ========== 核对案件 ==========

let caseCache: ReviewCase | null = null
const caseListeners = new Set<() => void>()

export function getReviewCase(): ReviewCase {
  if (caseCache) return caseCache
  const stored = readJson<ReviewCase>(CASE_STORAGE_KEY)
  if (stored && stored.id && Array.isArray(stored.phases) && Array.isArray(stored.opinions)) {
    caseCache = stored
    return stored
  }
  const seed = createScenarioCase()
  writeJson(CASE_STORAGE_KEY, seed)
  caseCache = seed
  return seed
}

export function saveReviewCase(next: ReviewCase): ReviewCase {
  caseCache = next
  writeJson(CASE_STORAGE_KEY, next)
  caseListeners.forEach((fn) => {
    try {
      fn()
    } catch {
      /* 监听方异常不影响落盘 */
    }
  })
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('fcp-visibility-change'))
  }
  return next
}

/** 以可变草稿方式更新案件；mutate 可返回新案件或原地修改草稿。 */
export function updateReviewCase(mutate: (draft: ReviewCase) => ReviewCase | void): ReviewCase {
  const draft = clone(getReviewCase())
  const result = mutate(draft)
  return saveReviewCase(result ?? draft)
}

export function resetReviewCase(): ReviewCase {
  const seed = createScenarioCase()
  return saveReviewCase(seed)
}

export function subscribeReviewCase(listener: () => void): () => void {
  caseListeners.add(listener)
  return () => {
    caseListeners.delete(listener)
  }
}

// ========== 实时探针轨迹 ==========

let liveCache: LiveTraceState | null = null

export function getLiveTrace(): LiveTraceState {
  if (liveCache) return liveCache
  const stored = readJson<LiveTraceState>(LIVE_STORAGE_KEY)
  if (stored && Array.isArray(stored.sessions)) {
    liveCache = stored
    return stored
  }
  liveCache = { sessions: [] }
  return liveCache
}

function saveLiveTrace(next: LiveTraceState): LiveTraceState {
  liveCache = next
  writeJson(LIVE_STORAGE_KEY, next)
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('fcp-live-trace-change'))
  }
  return next
}

export function upsertLiveSession(session: LiveSession): LiveTraceState {
  const trace = getLiveTrace()
  const idx = trace.sessions.findIndex((s) => s.docSessionId === session.docSessionId)
  const sessions = [...trace.sessions]
  if (idx >= 0) sessions[idx] = session
  else sessions.push(session)
  return saveLiveTrace({ sessions })
}

export function getLiveSession(docSessionId: string): LiveSession | undefined {
  return getLiveTrace().sessions.find((s) => s.docSessionId === docSessionId)
}

export function appendLivePhase(docSessionId: string, phase: VisibilityPhase): LiveTraceState {
  const trace = getLiveTrace()
  const sessions = trace.sessions.map((s) => {
    if (s.docSessionId !== docSessionId) return s
    if (s.phases.some((p) => p.id === phase.id)) return s
    const restoreCount = phase.source === 'pageshow-restore' && phase.bfcacheRestored
      ? s.restoreCount + 1
      : s.restoreCount
    return { ...s, phases: [...s.phases, phase], restoreCount }
  })
  return saveLiveTrace({ sessions })
}

export function appendLiveFrame(docSessionId: string, frame: FrameEvidence): LiveTraceState {
  const trace = getLiveTrace()
  const sessions = trace.sessions.map((s) => {
    if (s.docSessionId !== docSessionId) return s
    if (s.frames.some((f) => f.id === frame.id)) return s
    return { ...s, frames: [...s.frames, frame] }
  })
  return saveLiveTrace({ sessions })
}

export function resetLiveTrace(): LiveTraceState {
  return saveLiveTrace({ sessions: [] })
}

export function visibilityStorageKeys(): { caseKey: string; liveKey: string } {
  return { caseKey: CASE_STORAGE_KEY, liveKey: LIVE_STORAGE_KEY }
}
