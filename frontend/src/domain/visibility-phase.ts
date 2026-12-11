/**
 * 按实际页面可见阶段核对首帧 —— 领域模型与状态规则。
 *
 * 业务背景（工作台 → 现场路线图册 → 浏览器后退）：
 * 同一个文档窗口经历「可见 → 隐藏 → 再可见」。后退若命中 bfcache，
 * 原文档脚本不会重新执行，浏览器也不会产生新的 first-contentful-paint，
 * 因此恢复后看到的仍是旧画面：
 *  - 原访问首次可见阶段里的首帧测量与已出具的首绘意见，归属「原访问」；
 *  - 图册后退后的可见阶段属于「回访」，在真正出现新画面之前只有待核候选，
 *    绝不能把原访问的旧首绘时刻当成本轮的新首帧。
 *
 * 本文件只放类型、确定性示例案件与纯函数流转，不读写 localStorage / DOM，
 * 方便本地服务层与 Vue 组件共用。
 */

export type VisibilityState = 'visible' | 'hidden'

/** 阶段来源：首次加载、可见性切换、bfcache 后退恢复、人工补录、示例案件播种。 */
export type PhaseSource =
  | 'initial-load'
  | 'visibility-change'
  | 'pageshow-restore'
  | 'manual'
  | 'seed'

/** 访问轮次：原访问（文档首次加载的可见周期）/ 回访（隐藏后再次可见）。 */
export type VisitRound = 'original' | 'revisit'

export interface VisibilityPhase {
  id: string
  /** 时间线序号，从 1 开始（P1、P2、P3…）。 */
  index: number
  round: VisitRound
  state: VisibilityState
  /** 卡片标题，例如「工作台首次可见（原访问）」。 */
  title: string
  /** 面向复核人的时刻文本。 */
  timeLabel: string
  /** 相对文档/案件起点的毫秒数，便于核对测量归属。 */
  elapsedMs: number
  source: PhaseSource
  /** 是否由 bfcache 缓存恢复。 */
  bfcacheRestored: boolean
  /** 该阶段对应的文档是否为重新加载（脚本重新执行）。 */
  documentReloaded: boolean
  note: string
}

export type FrameSource = 'performance-observer' | 'seed-record' | 'manual-register'

export interface FrameEvidence {
  id: string
  /** 测量归属的可见阶段 id。 */
  phaseId: string
  round: VisitRound
  metric: 'FP' | 'FCP'
  /** 首帧时刻（相对文档起点，毫秒）；该阶段没有有效画面时为 null。 */
  valueMs: number | null
  element?: string
  ratio?: string
  timeLabel: string
  source: FrameSource
  /** 是否为「实际可见」阶段里产生的有效首帧。 */
  valid: boolean
  /** 无效/缺失原因，供「为何待核」解释。 */
  invalidReason?: string
  /** 关联首次绘制模块的业务记录 id 与登记编号。 */
  fcpEntryId?: number
  fcpCode?: string
}

export type OpinionStatus = '已出具' | '未签出' | '已签出'

export interface FirstPaintOpinion {
  id: string
  /** original-first-paint：原访问首绘意见（已取证、已出具）。 */
  kind: 'original-first-paint' | 'scoped-revisit'
  title: string
  status: OpinionStatus
  /** 意见覆盖范围（必须有明确边界，禁止跨轮次借用时刻）。 */
  scope: string
  conclusion: string
  body: string
  fcpEntryId?: number
  fcpCode?: string
  phaseId?: string
  frameEvidenceId?: string
  signer?: string
  issuedAtLabel?: string
  signedAtLabel?: string
}

/**
 * 核验单状态：
 *  - pending              待核：回访阶段尚无有效新画面；
 *  - scoped-signed         路径一：用「原画面确实已见」的事实签出范围明确的回访意见；
 *  - waiting-new-frame    路径二：本轮留到真正出现新画面后再确认；
 *  - new-frame-confirmed  路径二走完：新首帧候选已确认并写入首次绘制模块。
 */
export type ReviewStatus =
  | 'pending'
  | 'scoped-signed'
  | 'waiting-new-frame'
  | 'new-frame-confirmed'

export type DecisionKind =
  | 'use-original-evidence-scoped-opinion'
  | 'wait-for-new-frame'
  | 'confirm-new-frame'

export interface AuditEntry {
  at: string
  action: string
  detail: string
}

export interface RevisitCandidate {
  phaseId: string
  status: 'missing' | 'registered' | 'confirmed'
  frameEvidenceId?: string
  /** 确认后写入 fcp 模块的新记录 id（与原访问 FCP-0005 分离）。 */
  fcpEntryId?: number
  fcpCode?: string
  reason: string
}

export interface VerificationTicket {
  id: string
  /** 发起页面：阈值监控发起，首次绘制页同样可复查。 */
  initiatedFrom: 'threshold' | 'fcp' | 'seed'
  publisher: string
  thresholdRowId?: number
  thresholdCode?: string
  thresholdMetric: 'FCP'
  thresholdMs: number
  initiatedAtLabel: string
  status: ReviewStatus
  decision?: DecisionKind
  decidedAtLabel?: string
  message: string
}

export interface ReviewCase {
  id: string
  pagePath: string
  title: string
  createdAtLabel: string
  phases: VisibilityPhase[]
  frames: FrameEvidence[]
  opinions: FirstPaintOpinion[]
  ticket: VerificationTicket
  candidate: RevisitCandidate
  audit: AuditEntry[]
  updatedAtLabel: string
}

/** 实时探针记录的单个文档会话（不参与示例案件，只做本机实测留痕）。 */
export interface LiveSession {
  docSessionId: string
  path: string
  startedAtEpoch: number
  startedAtLabel: string
  restoreCount: number
  phases: VisibilityPhase[]
  frames: FrameEvidence[]
}

export interface LiveTraceState {
  sessions: LiveSession[]
}

export const CASE_STORAGE_KEY = 'load-timeline:visibility-case:v1'
export const LIVE_STORAGE_KEY = 'load-timeline:visibility-live:v1'

export const ORIGINAL_FCP_ENTRY_ID = 5
export const ORIGINAL_FCP_CODE = 'FCP-0005'
export const ORIGINAL_FRAME_MS = 1180
export const THRESHOLD_FCP_ROW_ID = 5
export const THRESHOLD_FCP_CODE = 'THRE-0005'
export const FCP_THRESHOLD_MS = 1800

export const PHASE_ORIGINAL_VISIBLE = 'CASE-P1'
export const PHASE_GALLERY_HIDDEN = 'CASE-P2'
export const PHASE_REVISIT_RESTORE = 'CASE-P3'
export const FRAME_ORIGINAL = 'FRAME-CASE-ORIG-FCP'
export const OPINION_ORIGINAL = 'OP-FCP-0005'
export const OPINION_REVISIT = 'RV-0001'
export const CASE_ID = 'CASE-VIS-FCP-01'
export const TICKET_ID = 'VR-FCP-20261211-01'

export function nowLabel(): string {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

/**
 * 确定性示例核对案件：完整复刻题述场景。
 * 首次打开新浏览器配置时由本地数据层播种；测试也可直接重置回本案件。
 */
export function createScenarioCase(): ReviewCase {
  const phases: VisibilityPhase[] = [
    {
      id: PHASE_ORIGINAL_VISIBLE,
      index: 1,
      round: 'original',
      state: 'visible',
      title: '工作台页面首次可见（原访问）',
      timeLabel: '2026-12-11 09:02:11',
      elapsedMs: 0,
      source: 'seed',
      bfcacheRestored: false,
      documentReloaded: false,
      note: '工作台文档首次加载，窗口处于可见阶段；PerformancePaintTiming 在本阶段记录到真实首帧，首绘意见已据此取证并出具。',
    },
    {
      id: PHASE_GALLERY_HIDDEN,
      index: 2,
      round: 'original',
      state: 'hidden',
      title: '跳转现场路线图册（窗口隐藏）',
      timeLabel: '2026-12-11 09:02:46',
      elapsedMs: 35000,
      source: 'seed',
      bfcacheRestored: false,
      documentReloaded: false,
      note: '从工作台点击「查阅路线图册」进入 /desk.html，原窗口转为隐藏；图册页是另一个文档，不产生工作台首绘。',
    },
    {
      id: PHASE_REVISIT_RESTORE,
      index: 3,
      round: 'revisit',
      state: 'visible',
      title: '图册后退恢复工作台（回访·再次可见）',
      timeLabel: '2026-12-11 09:03:02',
      elapsedMs: 51000,
      source: 'pageshow-restore',
      bfcacheRestored: true,
      documentReloaded: false,
      note: '浏览器后退恢复原文档：页面脚本未重新加载，旧画面直接还原；浏览器没有为本次恢复产生新的 first-contentful-paint，因此本阶段没有属于回访轮次的有效新首帧。',
    },
  ]

  const frames: FrameEvidence[] = [
    {
      id: FRAME_ORIGINAL,
      phaseId: PHASE_ORIGINAL_VISIBLE,
      round: 'original',
      metric: 'FCP',
      valueMs: ORIGINAL_FRAME_MS,
      element: 'workbench-first-screen',
      ratio: '72%',
      timeLabel: '2026-12-11 09:02:12',
      source: 'seed-record',
      valid: true,
      fcpEntryId: ORIGINAL_FCP_ENTRY_ID,
      fcpCode: ORIGINAL_FCP_CODE,
    },
    {
      id: 'FRAME-CASE-REVISIT-MISSING',
      phaseId: PHASE_REVISIT_RESTORE,
      round: 'revisit',
      metric: 'FCP',
      valueMs: null,
      timeLabel: '2026-12-11 09:03:02',
      source: 'seed-record',
      valid: false,
      invalidReason:
        'bfcache 缓存恢复只还原旧文档与旧画面，页面脚本未重新执行，paint 计时条目不新增；恢复后看到的仍是 P1 旧内容，不能把原访问 1180ms 计为本轮新首帧。',
    },
  ]

  const opinions: FirstPaintOpinion[] = [
    {
      id: OPINION_ORIGINAL,
      kind: 'original-first-paint',
      title: '原访问首次绘制意见（已取证·已出具）',
      status: '已出具',
      scope:
        '仅覆盖 2026-12-11 09:02 原访问 P1「工作台首次可见」阶段实际呈现的首屏：元素 workbench-first-screen，FCP 1180ms，屏幕占比 72%（业务记录 FCP-0005，证据 FRAME-CASE-ORIG-FCP）。不覆盖 09:03 图册后退后的回访阶段 P3。',
      conclusion: '原访问首绘意见已经取证：实际可见首帧 1180ms，低于 FCP 阈值 1800ms，阈值判定达标（归属原访问 P1）。',
      body:
        '复核人按可见阶段核对：首帧测量发生在 P1 可见阶段，测量时刻相对原文档起点 1180ms，绘制元素与屏幕占比和 FCP-0005 一致。证据链完整，意见已出具，可随时回看原画面与测量。',
      fcpEntryId: ORIGINAL_FCP_ENTRY_ID,
      fcpCode: ORIGINAL_FCP_CODE,
      phaseId: PHASE_ORIGINAL_VISIBLE,
      frameEvidenceId: FRAME_ORIGINAL,
      signer: '王鹏',
      issuedAtLabel: '2026-12-11 09:10:00',
    },
    {
      id: OPINION_REVISIT,
      kind: 'scoped-revisit',
      title: '图册后退缓存恢复·回访意见（尚未签出）',
      status: '未签出',
      scope:
        '范围待定：本意见只描述回访 P3 阶段「恢复后看到的是原访问 P1 的旧画面」这一事实；在发布人核验前，不得把 FCP-0005 的 1180ms 写成本轮新首帧。',
      conclusion: '回访阶段 P3 暂无独立有效首帧测量，回访意见待发布人核验后选择签出范围或继续等待新画面。',
      body:
        '同一页面经历两次可见、中间转为隐藏。后退恢复命中缓存，原文档脚本未重新加载，未取得新的首帧候选。需要发布人在阈值监控发起核验：要么基于「原画面确实已见」的事实出具范围明确的回访意见，要么保留待核直到真正出现新画面。',
      phaseId: PHASE_REVISIT_RESTORE,
      frameEvidenceId: 'FRAME-CASE-REVISIT-MISSING',
      issuedAtLabel: undefined,
    },
  ]

  return {
    id: CASE_ID,
    pagePath: '/fcp',
    title: '工作台 → 现场路线图册 → 后退：可见阶段首帧核对案件',
    createdAtLabel: '2026-12-11 09:05:00',
    phases,
    frames,
    opinions,
    ticket: {
      id: TICKET_ID,
      initiatedFrom: 'seed',
      publisher: '发布人',
      thresholdRowId: THRESHOLD_FCP_ROW_ID,
      thresholdCode: THRESHOLD_FCP_CODE,
      thresholdMetric: 'FCP',
      thresholdMs: FCP_THRESHOLD_MS,
      initiatedAtLabel: '2026-12-11 09:05:00',
      status: 'pending',
      message:
        '待核：回访 P3 为缓存恢复，本阶段尚未出现有效新画面；原访问 P1 的 1180ms 已取证，不得作为本轮新首帧。',
    },
    candidate: {
      phaseId: PHASE_REVISIT_RESTORE,
      status: 'missing',
      reason:
        '恢复原文档时没有重新加载页面脚本，也没有新的绘制计时；若本阶段尚未出现有效画面，复核人可在此查明待核原因。',
    },
    audit: [
      {
        at: '2026-12-11 09:02:12',
        action: '采集原访问首帧',
        detail: 'P1 可见阶段记录 FCP 1180ms（workbench-first-screen，72%），证据 FRAME-CASE-ORIG-FCP。',
      },
      {
        at: '2026-12-11 09:10:00',
        action: '出具原首绘意见',
        detail: 'FCP-0005 已确认，首绘意见 OP-FCP-0005 已出具并取证。',
      },
      {
        at: '2026-12-11 09:03:02',
        action: '图册后退恢复',
        detail: 'P3 再次可见（bfcache），无新 FCP 条目；生成未签出的回访意见 RV-0001 与待核候选。',
      },
      {
        at: '2026-12-11 09:05:00',
        action: '登记阈值核验单',
        detail: '阈值监控 THRE-0005（FCP 阈值 1800ms）关联本案件，状态待核。',
      },
    ],
    updatedAtLabel: '2026-12-11 09:05:00',
  }
}

// ========== 选择器 ==========

export function phaseById(caseData: ReviewCase, phaseId: string): VisibilityPhase | undefined {
  return caseData.phases.find((p) => p.id === phaseId)
}

export function frameForPhase(caseData: ReviewCase, phaseId: string): FrameEvidence | undefined {
  return caseData.frames.find((f) => f.phaseId === phaseId)
}

/** 实际可见首帧：归属某个 visible 阶段且 valid 的测量（案件中即原访问 P1 的 1180ms）。 */
export function actualVisibleFirstFrame(caseData: ReviewCase): FrameEvidence | undefined {
  return caseData.frames.find(
    (f) => f.valid && f.valueMs !== null && phaseById(caseData, f.phaseId)?.state === 'visible',
  )
}

/** 当前回访阶段（时间线最后一个 revisit 阶段）。 */
export function currentRevisitPhase(caseData: ReviewCase): VisibilityPhase | undefined {
  const revisits = caseData.phases.filter((p) => p.round === 'revisit')
  return revisits[revisits.length - 1]
}

export function phaseOrderLabel(caseData: ReviewCase, phaseId: string): string {
  const phase = phaseById(caseData, phaseId)
  return phase ? `P${phase.index}` : phaseId
}

/** 给复核人看的「为何待核」完整解释。 */
export function pendingReason(caseData: ReviewCase): string {
  const revisit = currentRevisitPhase(caseData)
  const original = actualVisibleFirstFrame(caseData)
  const parts: string[] = []
  if (revisit) {
    parts.push(
      `当前回访阶段 ${`P${revisit.index}`}（${revisit.title}）${
        revisit.bfcacheRestored ? '由 bfcache 缓存恢复，原文档脚本未重新加载' : '为再次可见阶段'
      }，恢复后呈现的仍是旧画面，本阶段没有产生新的有效首屏绘制。`,
    )
  }
  if (original && original.valueMs !== null) {
    parts.push(
      `原访问 P1 的实测首帧为 ${original.valueMs}ms（${original.fcpCode ?? original.id}），其归属阶段是 P1，只能用于原访问首绘意见与阈值复核，不能替换为本轮回访的新首帧。`,
    )
  }
  if (caseData.candidate.status === 'missing') {
    parts.push('在真正出现属于本回访阶段的新画面并登记候选之前，核验单保持「待核」，回访意见保持「未签出」。')
  }
  return parts.join(' ')
}

export interface ThresholdVerdict {
  thresholdMs: number
  original?: { valueMs: number; phaseLabel: string; code?: string; pass: boolean }
  revisit: { hasMeasurement: boolean; phaseLabel: string; pass: null }
  summary: string
}

/** 阈值复核结论：只拿「实际可见首帧 + 其归属阶段」做判定，回访无测量不判定。 */
export function evaluateThreshold(caseData: ReviewCase): ThresholdVerdict {
  const original = actualVisibleFirstFrame(caseData)
  const revisit = currentRevisitPhase(caseData)
  const thresholdMs = caseData.ticket.thresholdMs
  const revisitFrame = revisit ? frameForPhase(caseData, revisit.id) : undefined
  const revisitHas = Boolean(revisitFrame?.valid && revisitFrame.valueMs !== null)
  const verdict: ThresholdVerdict = {
    thresholdMs,
    revisit: { hasMeasurement: revisitHas, phaseLabel: revisit ? `P${revisit.index}` : '—', pass: null },
    summary: '',
  }
  if (original && original.valueMs !== null) {
    verdict.original = {
      valueMs: original.valueMs,
      phaseLabel: phaseOrderLabel(caseData, original.phaseId),
      code: original.fcpCode,
      pass: original.valueMs <= thresholdMs,
    }
    verdict.summary = `归属 ${verdict.original.phaseLabel}（原访问可见阶段）的实际可见首帧 ${original.valueMs}ms ${
      verdict.original.pass ? '≤' : '>'
    } 阈值 ${thresholdMs}ms，原访问判定「${verdict.original.pass ? '达标' : '未达标'}」；回访 ${
      verdict.revisit.phaseLabel
    } ${revisitHas ? '已有独立测量，需单独判定' : '无有效首帧测量，不参与本次达标判定，也不得沿用旧时刻'}。`
  }
  return verdict
}

export const REVIEW_STATUS_TEXT: Record<ReviewStatus, string> = {
  pending: '待核',
  'scoped-signed': '回访意见已签出',
  'waiting-new-frame': '已留待新画面',
  'new-frame-confirmed': '新首帧已确认',
}

export function visibilityStateText(state: VisibilityState): string {
  return state === 'visible' ? '可见' : '隐藏'
}

export function roundText(round: VisitRound): string {
  return round === 'original' ? '原访问' : '回访'
}

export function phaseSourceText(source: PhaseSource): string {
  switch (source) {
    case 'initial-load':
      return '文档首次加载'
    case 'visibility-change':
      return '可见性切换'
    case 'pageshow-restore':
      return '图册后退·缓存恢复'
    case 'manual':
      return '人工核对登记'
    case 'seed':
      return '场景取证播种'
  }
}

// ========== 流转（纯函数，返回新案件；失败返回错误消息） ==========

export type TransitionResult = { ok: true; case: ReviewCase; message: string } | { ok: false; message: string }

function cloneCase(caseData: ReviewCase): ReviewCase {
  return JSON.parse(JSON.stringify(caseData)) as ReviewCase
}

function touch(next: ReviewCase, action: string, detail: string): ReviewCase {
  next.updatedAtLabel = nowLabel()
  next.audit.push({ at: next.updatedAtLabel, action, detail })
  return next
}

/** 在阈值监控/首次绘制页点击「发起核验」：登记发起动作，状态仍为待核。 */
export function initiateVerification(caseData: ReviewCase, from: 'threshold' | 'fcp'): TransitionResult {
  const next = cloneCase(caseData)
  next.ticket.initiatedFrom = from
  next.ticket.initiatedAtLabel = nowLabel()
  next.ticket.message = pendingReason(next)
  touch(next, `发起核验（${from === 'threshold' ? '阈值监控' : '首次绘制'}）`, `核验单 ${next.ticket.id} 进入复核，当前状态：${REVIEW_STATUS_TEXT[next.ticket.status]}。`)
  return { ok: true, case: next, message: `已发起核验 ${next.ticket.id}，可按可见阶段核对首帧` }
}

/**
 * 路径一：用「原画面确实已被看到」的事实，签出一份范围明确的回访意见。
 * 关键约束：不新增回访首帧测量、不把 1180ms 改写成新首帧；
 * 回访意见的范围被显式限定为「引用原访问 P1 已取证事实」。
 */
export function signScopedRevisitOpinion(caseData: ReviewCase, signer = '发布人'): TransitionResult {
  const original = actualVisibleFirstFrame(caseData)
  const originalOpinion = caseData.opinions.find((o) => o.id === OPINION_ORIGINAL)
  const revisitOpinion = caseData.opinions.find((o) => o.id === OPINION_REVISIT)
  if (!original || original.valueMs === null) {
    return { ok: false, message: '缺少原访问实际可见首帧证据，不能据此签出回访意见' }
  }
  if (!originalOpinion || originalOpinion.status !== '已出具') {
    return { ok: false, message: '原访问首绘意见尚未出具取证，不能作为回访意见的事实依据' }
  }
  if (!revisitOpinion) {
    return { ok: false, message: '没有待签出的回访意见' }
  }
  if (caseData.candidate.status === 'confirmed') {
    return { ok: false, message: '本轮已确认独立新首帧，请按新首帧意见处理，不再走原画面范围签出' }
  }

  const next = cloneCase(caseData)
  const scoped = next.opinions.find((o) => o.id === OPINION_REVISIT)!
  scoped.status = '已签出'
  scoped.signer = signer
  scoped.signedAtLabel = nowLabel()
  scoped.scope =
    `本回访意见范围明确限定为：确认 2026-12-11 09:03 回访阶段 P3（图册后退 bfcache 恢复）窗口确实还原并呈现了原访问 P1 的旧画面；` +
    `其事实依据是已取证的原访问首绘意见 ${ORIGINAL_FCP_CODE} 与测量证据 ${FRAME_ORIGINAL}（P1 可见阶段 FCP ${original.valueMs}ms，${original.element ?? ''}，占比 ${original.ratio ?? ''}）。` +
    `本意见不主张 P3 产生了新的首帧：${original.valueMs}ms 仍只归属原访问 P1，不得计入本轮回访的新首绘时刻。`
  scoped.conclusion =
    `回访意见已按「原画面已见」事实签出（范围限于旧画面还原事实）；本轮回访新首帧仍缺失，若后续出现真正新画面，应另立候选并确认。`
  scoped.body = `${scoped.body}\n\n签出说明：发布人选择路径一，仅借用原访问已取证事实证明恢复后所见即原画面，未把旧首绘时刻当作本次新首帧。`

  next.ticket.status = 'scoped-signed'
  next.ticket.decision = 'use-original-evidence-scoped-opinion'
  next.ticket.decidedAtLabel = scoped.signedAtLabel
  next.ticket.message = scoped.conclusion
  // candidate 保持 missing：路径一不产生新首帧。
  next.candidate.status = 'missing'
  touch(next, '签出范围回访意见（路径一）', `签署人 ${signer}；引用 ${ORIGINAL_FCP_CODE} / ${FRAME_ORIGINAL} 作为原画面已见证据，范围限定 P3 旧画面还原，未新增回访首帧。`)
  return { ok: true, case: next, message: '已签出范围明确的回访意见：仅确认原画面在恢复时被看到，未将 1180ms 计为新首帧' }
}

/** 路径二：本轮留到真正出现新画面后再确认，核验单保持/转为待核。 */
export function deferUntilNewFrame(caseData: ReviewCase): TransitionResult {
  if (caseData.ticket.status === 'new-frame-confirmed') {
    return { ok: false, message: '本轮新首帧已经确认，无需继续等待' }
  }
  const next = cloneCase(caseData)
  next.ticket.status = 'waiting-new-frame'
  next.ticket.decision = 'wait-for-new-frame'
  next.ticket.decidedAtLabel = nowLabel()
  next.ticket.message = pendingReason(next)
  const revisitOpinion = next.opinions.find((o) => o.id === OPINION_REVISIT)
  if (revisitOpinion && revisitOpinion.status === '未签出') {
    revisitOpinion.conclusion = '发布人选择保留本轮：待回访阶段出现真正的新画面并取得独立测量后，再登记候选并确认；在此之前回访意见不签出。'
  }
  touch(next, '留待新画面（路径二）', '核验单保持待核；回访意见 RV-0001 继续未签出；旧 FCP-0005 时刻不迁移为本轮新首帧。')
  return { ok: true, case: next, message: '已保留待核：出现真正的新画面后可登记并确认本轮新首帧' }
}

export interface NewCandidateInput {
  element: string
  valueMs: number
  ratio: string
  timeLabel?: string
  source?: FrameSource
}

/** 为当前回访阶段登记一个独立的新画面候选（绝不自动沿用旧测量）。 */
export function registerNewCandidate(caseData: ReviewCase, input: NewCandidateInput): TransitionResult & { frameId?: string } {
  const revisit = currentRevisitPhase(caseData)
  if (!revisit) return { ok: false, message: '找不到回访可见阶段，无法登记新画面候选' }
  const element = input.element.trim()
  if (element.length < 2) return { ok: false, message: '绘制元素名称至少 2 个字符' }
  if (!Number.isFinite(input.valueMs) || input.valueMs < 0) {
    return { ok: false, message: '新首帧时刻必须为非负毫秒数' }
  }
  const ratioNum = Number(String(input.ratio).replace('%', ''))
  if (input.ratio.trim() && (Number.isNaN(ratioNum) || ratioNum < 0 || ratioNum > 100)) {
    return { ok: false, message: '屏幕占比必须为 0-100 的百分比值' }
  }
  const next = cloneCase(caseData)
  const frameId = `FRAME-REVISIT-NEW-${Date.now().toString(36)}`
  const frame: FrameEvidence = {
    id: frameId,
    phaseId: revisit.id,
    round: 'revisit',
    metric: 'FCP',
    valueMs: Math.round(input.valueMs),
    element,
    ratio: input.ratio.trim() || '—',
    timeLabel: input.timeLabel ?? nowLabel(),
    source: input.source ?? 'manual-register',
    valid: true,
  }
  const existingIdx = next.frames.findIndex((f) => f.phaseId === revisit.id && f.valueMs === null)
  if (existingIdx >= 0) next.frames[existingIdx] = frame
  else next.frames.push(frame)
  next.candidate.status = 'registered'
  next.candidate.phaseId = revisit.id
  next.candidate.frameEvidenceId = frameId
  next.candidate.reason = `已在回访阶段 P${revisit.index} 登记独立新画面候选 ${frameId}（${frame.valueMs}ms），等待确认并写入首次绘制记录。`
  next.ticket.status = 'pending'
  next.ticket.message = `已登记回访新画面候选 ${frame.valueMs}ms（归属 P${revisit.index}），确认后将生成与 ${ORIGINAL_FCP_CODE} 分离的新 FCP 记录。`
  touch(next, '登记回访新画面候选', `${element} @ ${frame.valueMs}ms，归属阶段 P${revisit.index}，证据 ${frameId}；与原访问 ${ORIGINAL_FRAME_MS}ms 分离。`)
  return { ok: true, case: next, message: `新画面候选已登记（${frame.valueMs}ms，归属 P${revisit.index}）`, frameId }
}

/** 确认候选：由服务层把新帧写入 fcp 模块后，回写案件关联并完结核验。 */
export function confirmNewCandidate(caseData: ReviewCase, fcpEntryId: number, fcpCode: string): TransitionResult {
  if (caseData.candidate.status !== 'registered' || !caseData.candidate.frameEvidenceId) {
    return { ok: false, message: '当前没有已登记的新画面候选' }
  }
  const next = cloneCase(caseData)
  const frame = next.frames.find((f) => f.id === next.candidate.frameEvidenceId)
  if (frame) {
    frame.fcpEntryId = fcpEntryId
    frame.fcpCode = fcpCode
    frame.source = frame.source === 'performance-observer' ? frame.source : 'manual-register'
  }
  next.candidate.status = 'confirmed'
  next.candidate.fcpEntryId = fcpEntryId
  next.candidate.fcpCode = fcpCode
  next.ticket.status = 'new-frame-confirmed'
  next.ticket.decision = 'confirm-new-frame'
  next.ticket.decidedAtLabel = nowLabel()
  next.ticket.message = `本轮回访新首帧已确认并写入首次绘制模块（${fcpCode}，${frame?.valueMs ?? '?'}ms，归属 ${frame ? phaseOrderLabel(next, frame.phaseId) : '回访阶段'}）；原访问 ${ORIGINAL_FCP_CODE} 仍保持其 P1 测量不变。`
  const revisitOpinion = next.opinions.find((o) => o.id === OPINION_REVISIT)
  if (revisitOpinion) {
    revisitOpinion.status = '已签出'
    revisitOpinion.signer = '发布人'
    revisitOpinion.signedAtLabel = nowLabel()
    revisitOpinion.scope = `本意见覆盖回访阶段 ${frame ? phaseOrderLabel(next, frame.phaseId) : 'P3'} 真正出现的新画面：独立 FCP ${frame?.valueMs ?? '?'}ms（${fcpCode}，证据 ${frame?.id ?? ''}）。与原访问 ${ORIGINAL_FCP_CODE}（P1，${ORIGINAL_FRAME_MS}ms）分别立账，互不借用时刻。`
    revisitOpinion.conclusion = next.ticket.message
  }
  touch(next, '确认本轮新首帧（路径二完成）', `新 FCP 记录 ${fcpCode}#${fcpEntryId} 归属回访阶段；原访问 ${ORIGINAL_FCP_CODE} 未改动。`)
  return { ok: true, case: next, message: `已确认新首帧并生成 ${fcpCode}` }
}

/** 实时探针追加一个阶段（去重由调用方保证 id 唯一）。 */
export function makeLivePhase(input: Omit<VisibilityPhase, 'index'> & { index?: number }, existingCount: number): VisibilityPhase {
  return { index: input.index ?? existingCount + 1, ...input }
}
