/**
 * 页面可见阶段探针（每个文档执行一次）。
 *
 * 它把真实浏览器里的「可见 / 隐藏 / 再可见」与 paint 计时条目留痕到
 * visibility-store 的 live 轨迹中，供首次绘制页与阈值监控页复查：
 *
 * 1. 文档首次执行脚本时记录初始可见阶段；PerformanceObserver 只接收**新产生**
 *    的 paint 条目（不使用 buffered 重放），所以 bfcache 恢复时不会把
 *    原访问的 FCP 条目误当成回访新首帧。
 * 2. visibilitychange 记录连续可见性区间；隐藏后再次可见记为「回访」阶段。
 * 3. pageshow 的 persisted=true 表示文档从 bfcache 恢复（脚本未重新加载），
 *    追加「图册后退·缓存恢复」阶段，且不生成任何新的首帧候选。
 * 4. 探针只写独立的 live 轨迹，绝不直接写 fcp 业务记录；新首帧必须经复核
 *    动作显式登记确认，保证旧首绘时刻不会被自动迁移成本次新首帧。
 */
import {
  appendLiveFrame,
  appendLivePhase,
  getLiveTrace,
  getReviewCase,
  resetReviewCase,
  saveReviewCase,
  upsertLiveSession,
} from '@/data/visibility-store'
import {
  deferUntilNewFrame,
  initiateVerification,
  signScopedRevisitOpinion,
  type FrameEvidence,
  type LiveSession,
  type VisibilityPhase,
} from '@/domain/visibility-phase'

let started = false
let docSessionId = ''
let phaseSeq = 0
let hiddenSeen = false
let currentPhaseId = ''

function nextPhaseId(): string {
  phaseSeq += 1
  return `live-ph-${docSessionId}-${phaseSeq}`
}

function timeLabelNow(): string {
  return new Date().toLocaleString('zh-CN', { hour12: false })
}

function pushPhase(partial: Omit<VisibilityPhase, 'id' | 'index' | 'timeLabel'> & { timeLabel?: string }): VisibilityPhase {
  const trace = getLiveTrace()
  const session = trace.sessions.find((s) => s.docSessionId === docSessionId)
  const index = (session?.phases.length ?? 0) + 1
  const phase: VisibilityPhase = {
    id: nextPhaseId(),
    index,
    timeLabel: partial.timeLabel ?? timeLabelNow(),
    ...partial,
  }
  currentPhaseId = phase.id
  appendLivePhase(docSessionId, phase)
  return phase
}

function recordPaintEntry(entry: PerformanceEntry): void {
  const isFcp = entry.name === 'first-contentful-paint'
  const isFp = entry.name === 'first-paint'
  if (!isFcp && !isFp) return
  const phase = getLiveTrace().sessions
    .flatMap((s) => s.phases)
    .find((p) => p.id === currentPhaseId)
  const visibleNow = typeof document !== 'undefined' && document.visibilityState === 'visible'
  const phaseVisible = phase?.state === 'visible'
  const valid = Boolean(phaseVisible && visibleNow)
  const frame: FrameEvidence = {
    id: `live-fr-${entry.name.replace(/[^a-z-]/gi, '')}-${Math.round(entry.startTime)}-${docSessionId.slice(-4)}`,
    phaseId: currentPhaseId,
    round: phase?.round ?? 'original',
    metric: isFcp ? 'FCP' : 'FP',
    valueMs: Math.round(entry.startTime),
    timeLabel: timeLabelNow(),
    source: 'performance-observer',
    valid,
    invalidReason: valid ? undefined : 'paint 条目产生时所属阶段并非实际可见，不能作为可见首帧证据。',
  }
  appendLiveFrame(docSessionId, frame)
}

export function startVisibilityProbe(): void {
  if (started || typeof window === 'undefined' || typeof document === 'undefined') return
  started = true

  docSessionId = `DOC-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  const path = window.location.pathname
  const initialState = document.visibilityState === 'hidden' ? 'hidden' : 'visible'
  hiddenSeen = initialState === 'hidden'

  const session: LiveSession = {
    docSessionId,
    path,
    startedAtEpoch: Date.now(),
    startedAtLabel: timeLabelNow(),
    restoreCount: 0,
    phases: [],
    frames: [],
  }
  upsertLiveSession(session)

  pushPhase({
    round: 'original',
    state: initialState,
    title: initialState === 'visible' ? '文档加载·首次可见（实时探针）' : '文档加载时处于隐藏（实时探针）',
    elapsedMs: 0,
    source: 'initial-load',
    bfcacheRestored: false,
    documentReloaded: true,
    note: '探针随当前文档脚本启动；只观察之后新产生的 paint 条目，不重放历史计时。',
  })

  // paint 观察：不显式请求 buffered，避免恢复/初始化时把旧 FCP 当作新候选。
  try {
    const observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) recordPaintEntry(entry)
    })
    observer.observe({ type: 'paint' })
  } catch {
    // 某些环境不支持 paint 条目，探针其余能力仍可用。
  }

  // 探针模块在模块图求值后才启动，当前文档的首次 paint 可能已经发生（例如
  // index.html 静态导航先于 Vue 挂载绘制）。这里只回读「当前文档」已有的 paint
  // 条目并归到初始阶段；bfcache 恢复时本函数不会重新执行（同一 JS 上下文），
  // 所以绝不会在后退恢复时把原访问 FCP 重放成回访候选。
  try {
    for (const entry of performance.getEntriesByType('paint')) {
      recordPaintEntry(entry)
    }
  } catch {
    /* getEntriesByType 不可用时忽略 */
  }

  document.addEventListener('visibilitychange', () => {
    const state = document.visibilityState === 'visible' ? 'visible' : 'hidden'
    if (state === 'hidden') {
      hiddenSeen = true
      pushPhase({
        round: 'original',
        state: 'hidden',
        title: '页面转为隐藏（实时探针）',
        elapsedMs: Math.round(performance.now()),
        source: 'visibility-change',
        bfcacheRestored: false,
        documentReloaded: false,
        note: '窗口离开可见状态（例如跳转图册或切换标签）。',
      })
    } else {
      pushPhase({
        round: hiddenSeen ? 'revisit' : 'original',
        state: 'visible',
        title: hiddenSeen ? '隐藏后再次可见·回访阶段（实时探针）' : '可见性切换为可见（实时探针）',
        elapsedMs: Math.round(performance.now()),
        source: 'visibility-change',
        bfcacheRestored: false,
        documentReloaded: false,
        note: hiddenSeen
          ? '再次可见属于回访轮次；若没有新的 paint 条目，本阶段仍无独立新首帧。'
          : '页面保持/恢复可见。',
      })
    }
  })

  window.addEventListener('pageshow', (event) => {
    if (event.persisted) {
      // bfcache 恢复：同一个 JS 上下文，脚本不会重新执行。
      pushPhase({
        round: 'revisit',
        state: document.visibilityState === 'hidden' ? 'hidden' : 'visible',
        title: '浏览器后退·bfcache 缓存恢复（实时探针）',
        elapsedMs: Math.round(performance.now()),
        source: 'pageshow-restore',
        bfcacheRestored: true,
        documentReloaded: false,
        note: '原文档从 bfcache 还原，脚本未重新加载；不重放 paint 条目，因此不产生新的 FCP 候选。',
      })
    }
  })

  window.addEventListener('pagehide', (event) => {
    if (event.persisted) {
      pushPhase({
        round: 'original',
        state: 'hidden',
        title: '页面进入 bfcache（实时探针）',
        elapsedMs: Math.round(performance.now()),
        source: 'pageshow-restore',
        bfcacheRestored: true,
        documentReloaded: false,
        note: '文档被放入后退缓存，等待后退恢复。',
      })
    }
  })

  installGlobalApi()
}

/**
 * 暴露给浏览器控制台 / 自动化核查的只读+流转 API。
 * 自动化测试也可以用它确定性地补一条「缓存恢复回访阶段」轨迹。
 */
function installGlobalApi(): void {
  if (typeof window === 'undefined') return
  const api = {
    version: 1,
    docSessionId: () => docSessionId,
    getCase: () => JSON.parse(JSON.stringify(getReviewCase())),
    getLiveTrace: () => JSON.parse(JSON.stringify(getLiveTrace())),
    resetCase: () => JSON.parse(JSON.stringify(resetReviewCase())),
    initiateThreshold: () => {
      const r = initiateVerification(getReviewCase(), 'threshold')
      if (r.ok) saveReviewCase(r.case)
      return r
    },
    signScopedOpinion: () => {
      const r = signScopedRevisitOpinion(getReviewCase())
      if (r.ok) saveReviewCase(r.case)
      return r
    },
    deferNewFrame: () => {
      const r = deferUntilNewFrame(getReviewCase())
      if (r.ok) saveReviewCase(r.case)
      return r
    },
    /** 确定性模拟一次「图册后退 bfcache 恢复」可见阶段（不伪造测量）。 */
    simulateBfcacheRestore: () => {
      const phase = pushPhase({
        round: 'revisit',
        state: 'visible',
        title: '模拟·图册后退缓存恢复可见阶段',
        elapsedMs: Math.round(performance.now()),
        source: 'pageshow-restore',
        bfcacheRestored: true,
        documentReloaded: false,
        note: '由核查 API 注入的确定性恢复阶段；仍无新首帧测量。',
      })
      return phase
    },
  }
  ;(window as unknown as { __fcpVisibilityReview?: typeof api }).__fcpVisibilityReview = api
}
