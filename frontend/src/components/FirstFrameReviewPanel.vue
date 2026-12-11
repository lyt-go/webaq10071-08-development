<template>
  <section class="vr-panel" data-testid="visibility-review-panel" :data-context="context" :class="{ 'vr-flash': flash }" aria-labelledby="vr-panel-title">
    <div class="vr-head">
      <div class="vr-head-text">
        <h3 id="vr-panel-title">按实际页面可见阶段核对首帧</h3>
        <p class="vr-sub">
          案件 {{ caseData.id }} ｜ 页面 {{ caseData.pagePath }} ｜ 核验单 {{ caseData.ticket.id }}
          ｜ 发起角色：{{ caseData.ticket.publisher }}
        </p>
      </div>
      <div class="vr-head-actions">
        <span class="vr-status-badge" data-testid="review-status-badge" :data-status="caseData.ticket.status">
          {{ statusText }}
        </span>
        <button class="btn ghost vr-reset-btn" data-testid="visibility-case-reset" type="button" @click="onReset">
          重置核对案件
        </button>
      </div>
    </div>

    <p class="vr-story">{{ caseData.title }}</p>

    <!-- 可见阶段时间线：可见 → 隐藏 → 再可见 -->
    <ol class="vr-timeline" data-testid="phase-timeline">
      <li
        v-for="phase in caseData.phases"
        :key="phase.id"
        class="vr-phase"
        :data-testid="`phase-node-${phase.index}`"
        :data-phase-id="phase.id"
        :data-state="phase.state"
        :data-round="phase.round"
      >
        <div class="vr-phase-rail">
          <span class="vr-phase-dot" :class="phase.state"></span>
          <span v-if="phase.index < caseData.phases.length" class="vr-phase-line"></span>
        </div>
        <article class="vr-phase-card">
          <header class="vr-phase-head">
            <span class="vr-phase-no">P{{ phase.index }}</span>
            <span class="vr-phase-title">{{ phase.title }}</span>
            <span class="vr-state-tag" :class="phase.state">{{ visibilityStateText(phase.state) }}</span>
            <span class="vr-round-tag" :class="phase.round">{{ roundText(phase.round) }}</span>
          </header>
          <p class="vr-phase-meta">
            {{ phase.timeLabel }} ｜ {{ phaseSourceText(phase.source) }}
            <template v-if="phase.bfcacheRestored">｜ bfcache 缓存恢复</template>
            <template v-if="phase.documentReloaded">｜ 文档脚本重新执行</template>
          </p>
          <p class="vr-phase-note">{{ phase.note }}</p>
          <div v-if="frameOf(phase.id)" class="vr-phase-frame" :data-testid="`phase-frame-${phase.index}`">
            <template v-if="frameOf(phase.id)?.valueMs !== null && frameOf(phase.id)?.valueMs !== undefined">
              <span class="vr-frame-label">实际可见首帧测量</span>
              <strong class="vr-frame-value">{{ frameOf(phase.id)?.valueMs }}ms</strong>
              <span>（{{ frameOf(phase.id)?.metric }} ·
                {{ frameOf(phase.id)?.element || '—' }} ·
                屏幕占比 {{ frameOf(phase.id)?.ratio || '—' }}）</span>
              <span class="vr-phase-owner">
                归属阶段：<strong>{{ phaseOrderLabel(caseData, phase.id) }}</strong>（{{ roundText(phase.round) }}可见阶段）
              </span>
              <span class="vr-evidence-id">证据 {{ frameOf(phase.id)?.id }}
                <template v-if="frameOf(phase.id)?.fcpCode">
                  ｜ 关联首绘记录 {{ frameOf(phase.id)?.fcpCode }}
                </template>
              </span>
            </template>
            <template v-else>
              <span class="vr-no-frame" :data-testid="`phase-noframe-${phase.index}`">
                本阶段无有效首帧测量：{{ frameOf(phase.id)?.invalidReason }}
              </span>
            </template>
          </div>
        </article>
      </li>
    </ol>

    <!-- 为何待核 -->
    <div class="vr-pending" data-testid="pending-reason-box" :class="{ 'is-pending': caseData.ticket.status === 'pending' || caseData.ticket.status === 'waiting-new-frame' }">
      <h4>本轮为何待核</h4>
      <p data-testid="pending-reason">{{ pendingReasonText }}</p>
      <p v-if="caseData.candidate.status === 'missing'" class="vr-pending-candidate" data-testid="candidate-missing-reason">
        候选状态：待核缺失 —— {{ caseData.candidate.reason }}
      </p>
    </div>

    <!-- 意见与证据：原访问意见 vs 回访意见 -->
    <div class="vr-opinion-grid">
      <article class="vr-opinion-card" data-testid="original-opinion-card">
        <header>
          <h4>原访问 · 首绘意见</h4>
          <span class="vr-tag ok" data-testid="original-opinion-status">{{ originalOpinion.status }}</span>
        </header>
        <p class="vr-opinion-title">{{ originalOpinion.title }}</p>
        <dl class="vr-evidence-dl">
          <dt>实际可见首帧</dt>
          <dd>{{ originalFrame?.valueMs ?? '—' }}ms ｜ {{ originalFrame?.element ?? '—' }} ｜ {{ originalFrame?.ratio ?? '—' }}</dd>
          <dt>归属阶段</dt>
          <dd>{{ originalFrame ? phaseOrderLabel(caseData, originalFrame.phaseId) : '—' }}（原访问可见阶段）</dd>
          <dt>业务记录</dt>
          <dd>{{ originalOpinion.fcpCode }}（表格状态：{{ originalFcpRow?.status ?? '已确认' }}）</dd>
          <dt>取证人 / 时间</dt>
          <dd>{{ originalOpinion.signer ?? '—' }} ｜ {{ originalOpinion.issuedAtLabel ?? '—' }}</dd>
        </dl>
        <p class="vr-scope"><span>意见范围：</span>{{ originalOpinion.scope }}</p>
        <button class="link vr-opinion-link" data-testid="view-original-opinion" type="button" @click="openOpinion(originalOpinion.id)">
          查看原首绘意见与取证链
        </button>
      </article>

      <article class="vr-opinion-card" data-testid="revisit-opinion-card">
        <header>
          <h4>回访 · 回访意见</h4>
          <span class="vr-tag" :class="revisitOpinion.status === '已签出' ? 'ok' : 'warn'" data-testid="revisit-opinion-status">
            {{ revisitOpinion.status }}
          </span>
        </header>
        <p class="vr-opinion-title">{{ revisitOpinion.title }}</p>
        <dl class="vr-evidence-dl">
          <dt>恢复阶段</dt>
          <dd>{{ revisitPhase ? phaseOrderLabel(caseData, revisitPhase.id) : '—' }}（{{ revisitPhase?.title ?? '—' }}）</dd>
          <dt>本轮新首帧</dt>
          <dd data-testid="revisit-newframe-slot">
            <template v-if="caseData.candidate.status === 'missing'">无（缓存恢复未产生新画面）</template>
            <template v-else>{{ revisitCandidateFrame?.valueMs ?? '—' }}ms ｜ {{ caseData.candidate.fcpCode ?? '待写入' }}</template>
          </dd>
          <dt>签署</dt>
          <dd>{{ revisitOpinion.signer ? `${revisitOpinion.signer} ｜ ${revisitOpinion.signedAtLabel ?? ''}` : '尚未签出' }}</dd>
        </dl>
        <p class="vr-scope"><span>意见范围：</span>{{ revisitOpinion.scope }}</p>
        <button class="link vr-opinion-link" data-testid="view-revisit-opinion" type="button" @click="openOpinion(revisitOpinion.id)">
          查看回访意见
        </button>
      </article>
    </div>

    <!-- 阈值复核（阈值监控页重点呈现，首次绘制页同样可见） -->
    <div class="vr-threshold" data-testid="threshold-review-block" :data-context="context">
      <header class="vr-threshold-head">
        <h4>阈值复核：查回实际可见首帧的测量及其归属阶段</h4>
        <button
          v-if="context === 'threshold'"
          class="btn primary"
          data-testid="threshold-start-verification"
          type="button"
          @click="onInitiate"
        >
          发起核验
        </button>
      </header>
      <div class="table-scroll">
        <table class="data-table vr-threshold-table">
          <thead>
            <tr>
              <th>阈值记录</th><th>指标</th><th>预设阈值</th><th>实际可见首帧测量</th><th>归属阶段</th><th>复核判定</th>
            </tr>
          </thead>
          <tbody>
            <tr data-testid="threshold-verdict-row">
              <td>{{ thresholdRow?.['登记编号'] ?? caseData.ticket.thresholdCode }}</td>
              <td>{{ caseData.ticket.thresholdMetric }}</td>
              <td>{{ caseData.ticket.thresholdMs }}ms</td>
              <td data-testid="threshold-actual-frame">
                {{ thresholdVerdict.original ? `${thresholdVerdict.original.valueMs}ms` : '—' }}
                <span class="vr-muted">（{{ thresholdVerdict.original?.code ?? ORIGINAL_FCP_CODE }}）</span>
              </td>
              <td data-testid="threshold-phase-attribution">{{ thresholdVerdict.original?.phaseLabel ?? '—' }} · 原访问可见阶段</td>
              <td>
                <span v-if="thresholdVerdict.original" :class="thresholdVerdict.original.pass ? 'pass-tag' : 'fail-tag'" data-testid="threshold-original-verdict">
                  原访问{{ thresholdVerdict.original.pass ? '达标' : '未达标' }}
                </span>
                <span class="warn-tag" data-testid="threshold-revisit-verdict">回访{{ thresholdVerdict.revisit.phaseLabel }}：无测量不判定</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="vr-verdict-summary" data-testid="threshold-verdict">{{ thresholdVerdict.summary }}</p>
      <p v-if="thresholdRow" class="vr-muted">阈值业务记录当前状态：{{ thresholdRow.status }} ｜ 负责人 {{ thresholdRow['负责人'] ?? '—' }}</p>
    </div>

    <!-- 发布人两条处理路径 -->
    <div class="vr-decisions" data-testid="decision-paths">
      <h4>发布人核验处理（两条路径互斥；都不得把旧首绘时刻当成本次新首帧）</h4>
      <div class="vr-decision-actions">
        <button
          class="btn primary vr-decision-btn"
          data-testid="sign-scoped-opinion"
          type="button"
          :disabled="caseData.ticket.status === 'scoped-signed' || caseData.ticket.status === 'new-frame-confirmed'"
          @click="onSignScoped"
        >
          路径一：以「原画面确实已见」的事实，签出范围明确的回访意见
        </button>
        <button
          class="btn vr-decision-btn"
          data-testid="defer-new-frame"
          type="button"
          :disabled="caseData.ticket.status === 'waiting-new-frame' || caseData.ticket.status === 'new-frame-confirmed'"
          @click="onDefer"
        >
          路径二：将该轮留到真正出现新画面后再确认（保留待核）
        </button>
      </div>
      <p v-if="actionMessage" class="vr-message" data-testid="review-message" role="status">{{ actionMessage }}</p>

      <details v-if="caseData.candidate.status !== 'confirmed'" class="vr-candidate" data-testid="new-candidate-form">
        <summary>路径二后续：本轮真正出现新画面后，登记并确认独立新首帧候选</summary>
        <form class="vr-candidate-form" @submit.prevent="submitCandidate">
          <label class="create-field">
            <span>新画面绘制元素</span>
            <input v-model="candidateForm.element" data-testid="candidate-element" placeholder="例如 restore-new-content" />
          </label>
          <label class="create-field">
            <span>新首帧时刻（毫秒，相对本回访文档起点）</span>
            <input v-model="candidateForm.timeMs" data-testid="candidate-time" inputmode="numeric" placeholder="例如 640" />
          </label>
          <label class="create-field">
            <span>屏幕占比</span>
            <input v-model="candidateForm.ratio" data-testid="candidate-ratio" placeholder="例如 68%" />
          </label>
          <button class="btn" data-testid="register-candidate-submit" type="submit">登记新画面候选（归属回访阶段）</button>
        </form>
      </details>
      <div v-if="caseData.candidate.status === 'registered'" class="vr-candidate-registered" data-testid="candidate-registered">
        <p>
          候选 {{ caseData.candidate.frameEvidenceId }} 已归属回访阶段
          {{ revisitPhase ? phaseOrderLabel(caseData, revisitPhase.id) : '—' }}：
          {{ revisitCandidateFrame?.valueMs }}ms（{{ revisitCandidateFrame?.element }}）。
          该测量独立于原访问 {{ ORIGINAL_FRAME_MS }}ms / {{ ORIGINAL_FCP_CODE }}。
        </p>
        <button class="btn primary" data-testid="confirm-new-frame" type="button" @click="confirmCandidate">
          确认新首帧并写入首次绘制清单
        </button>
      </div>
      <div v-if="caseData.ticket.status === 'new-frame-confirmed'" class="vr-confirmed" data-testid="new-frame-confirmed">
        已确认本轮新首帧并生成业务记录 {{ caseData.candidate.fcpCode }}（表格编号 #{{ caseData.candidate.fcpEntryId }}），
        与原访问 {{ ORIGINAL_FCP_CODE }}（{{ ORIGINAL_FRAME_MS }}ms 归属 P1）分别留存。
      </div>
    </div>

    <!-- 历史意见：只读，不触发下载 -->
    <div class="vr-history" data-testid="history-opinions">
      <h4>历史意见与取证（只读查看）</h4>
      <p class="vr-muted" data-testid="history-readonly-note">
        证据缺失时也可查看历史意见：这里的查看是只读操作，不会重新触发工作台下载（不会导出 CSV/JSON，也不会重新拉取或播种记录）。
      </p>
      <ul class="vr-history-list">
        <li v-for="opinion in caseData.opinions" :key="opinion.id" class="vr-history-item" :data-testid="`history-item-${opinion.id}`">
          <span class="vr-history-id">{{ opinion.id }}</span>
          <span class="vr-history-title">{{ opinion.title }}</span>
          <span class="vr-tag" :class="opinion.status === '已签出' || opinion.status === '已出具' ? 'ok' : 'warn'">{{ opinion.status }}</span>
          <button class="link" :data-testid="`view-history-${opinion.id}`" type="button" @click="openOpinion(opinion.id)">查看</button>
        </li>
      </ul>
      <ol class="vr-audit" data-testid="audit-log">
        <li v-for="(entry, idx) in caseData.audit" :key="idx" :data-testid="`audit-${idx + 1}`">
          <time>{{ entry.at }}</time><strong>{{ entry.action }}</strong><span>{{ entry.detail }}</span>
        </li>
      </ol>
    </div>

    <LiveVisibilityCard />

    <!-- 意见取证详情（只读弹窗） -->
    <div v-if="activeOpinion" class="modal-backdrop" data-testid="opinion-modal" @click.self="closeOpinion">
      <div class="modal vr-opinion-modal" role="dialog" aria-modal="true" aria-label="意见取证详情">
        <h3 data-testid="opinion-modal-title">{{ activeOpinion.title }}</h3>
        <p class="vr-opinion-modal-status">
          编号 {{ activeOpinion.id }} ｜ 状态
          <span class="vr-tag" :class="activeOpinion.status !== '未签出' ? 'ok' : 'warn'">{{ activeOpinion.status }}</span>
        </p>
        <dl class="vr-evidence-dl">
          <dt>明确范围</dt>
          <dd data-testid="opinion-scope">{{ activeOpinion.scope }}</dd>
          <dt>复核结论</dt>
          <dd data-testid="opinion-conclusion">{{ activeOpinion.conclusion }}</dd>
          <dt>取证正文</dt>
          <dd class="vr-opinion-body">{{ activeOpinion.body }}</dd>
          <template v-if="activeOpinion.frameEvidenceId">
            <dt>关联测量证据</dt>
            <dd data-testid="opinion-frame">
              {{ activeOpinion.frameEvidenceId }}
              <template v-if="opinionFrame">
                ：{{ opinionFrame.metric }} {{ opinionFrame.valueMs ?? '无测量' }}ms，
                归属阶段 {{ opinionPhase ? phaseOrderLabel(caseData, opinionPhase.id) : '—' }}
                （{{ opinionPhase ? roundText(opinionPhase.round) : '' }}）
                <template v-if="opinionFrame.fcpCode">｜业务记录 {{ opinionFrame.fcpCode }}</template>
              </template>
            </dd>
          </template>
          <template v-if="activeOpinion.signer">
            <dt>签署</dt>
            <dd>{{ activeOpinion.signer }} ｜ {{ activeOpinion.signedAtLabel ?? activeOpinion.issuedAtLabel ?? '' }}</dd>
          </template>
        </dl>
        <div class="page-actions">
          <button class="btn primary" data-testid="close-opinion-modal" type="button" @click="closeOpinion">关闭</button>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'

import LiveVisibilityCard from '@/components/LiveVisibilityCard.vue'
import { listEntries, registerRevisitFcpFrame } from '@/api/local-service'
import type { EntryRow } from '@/data/types'
import {
  actualVisibleFirstFrame,
  confirmNewCandidate,
  createScenarioCase,
  deferUntilNewFrame,
  evaluateThreshold,
  initiateVerification,
  nowLabel,
  pendingReason,
  phaseById,
  phaseOrderLabel,
  phaseSourceText,
  registerNewCandidate,
  REVIEW_STATUS_TEXT,
  roundText,
  signScopedRevisitOpinion,
  visibilityStateText,
  ORIGINAL_FCP_CODE,
  ORIGINAL_FRAME_MS,
  type FirstPaintOpinion,
  type FrameEvidence,
  type ReviewCase,
} from '@/domain/visibility-phase'
import { getReviewCase, saveReviewCase, subscribeReviewCase } from '@/data/visibility-store'

const props = defineProps<{ context: 'fcp' | 'threshold' }>()

const caseData = ref<ReviewCase>(getReviewCase())
const actionMessage = ref('')
const activeOpinionId = ref<string | null>(null)
const flash = ref(false)
const candidateForm = ref({ element: '', timeMs: '', ratio: '' })
const fcpRows = ref<EntryRow[]>([])
const thresholdRows = ref<EntryRow[]>([])

const statusText = computed(() => REVIEW_STATUS_TEXT[caseData.value.ticket.status])
const pendingReasonText = computed(() => pendingReason(caseData.value))
const thresholdVerdict = computed(() => evaluateThreshold(caseData.value))
const originalFrame = computed(() => actualVisibleFirstFrame(caseData.value))
const originalOpinion = computed<FirstPaintOpinion>(
  () => caseData.value.opinions.find((o) => o.id === 'OP-FCP-0005') ?? caseData.value.opinions[0],
)
const revisitOpinion = computed<FirstPaintOpinion>(
  () => caseData.value.opinions.find((o) => o.id === 'RV-0001') ?? caseData.value.opinions[1] ?? caseData.value.opinions[0],
)
const revisitPhase = computed(() => {
  const revisits = caseData.value.phases.filter((p) => p.round === 'revisit')
  return revisits[revisits.length - 1]
})
const revisitCandidateFrame = computed<FrameEvidence | undefined>(() =>
  caseData.value.candidate.frameEvidenceId
    ? caseData.value.frames.find((f) => f.id === caseData.value.candidate.frameEvidenceId)
    : undefined,
)
const originalFcpRow = computed(() =>
  fcpRows.value.find((r) => String(r['登记编号']) === ORIGINAL_FCP_CODE)
  ?? fcpRows.value.find((r) => Number(r.id) === 5),
)
const thresholdRow = computed(() =>
  thresholdRows.value.find((r) => String(r['登记编号']) === caseData.value.ticket.thresholdCode)
  ?? thresholdRows.value.find((r) => String(r['指标名称']) === 'FCP'),
)
const activeOpinion = computed(() => caseData.value.opinions.find((o) => o.id === activeOpinionId.value) ?? null)
const opinionFrame = computed(() =>
  activeOpinion.value?.frameEvidenceId
    ? caseData.value.frames.find((f) => f.id === activeOpinion.value!.frameEvidenceId)
    : undefined,
)
const opinionPhase = computed(() => (opinionFrame.value ? phaseById(caseData.value, opinionFrame.value.phaseId) : undefined))

function frameOf(phaseId: string): FrameEvidence | undefined {
  return caseData.value.frames.find((f) => f.phaseId === phaseId)
}

function refresh() {
  caseData.value = getReviewCase()
}

function loadLinkedRows() {
  try {
    fcpRows.value = listEntries('fcp').items
    thresholdRows.value = listEntries('threshold').items
  } catch {
    // 关联记录读取失败不影响案件面板自身。
  }
}

let unsubscribe: (() => void) | null = null
let flashTimer: number | undefined

function onFocusEvent(event: Event) {
  const detail = (event as CustomEvent<{ opinionId?: string; fcpEntryId?: number; thresholdRowId?: number }>).detail ?? {}
  if (detail.opinionId) {
    activeOpinionId.value = detail.opinionId
    return
  }
  if (detail.fcpEntryId === 5 || detail.thresholdRowId === 5) {
    // FCP-0005 / THRE-0005 都指向原访问 P1 的实际可见首帧证据。
    activeOpinionId.value = 'OP-FCP-0005'
    return
  }
  flash.value = true
  document.getElementById('visibility-review-anchor')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  if (flashTimer) window.clearTimeout(flashTimer)
  flashTimer = window.setTimeout(() => {
    flash.value = false
  }, 1600)
}

onMounted(() => {
  refresh()
  loadLinkedRows()
  unsubscribe = subscribeReviewCase(refresh)
  window.addEventListener('fcp-visibility-change', refresh)
  window.addEventListener('load-timeline:entries-changed', loadLinkedRows)
  window.addEventListener('fcp-visibility-focus', onFocusEvent as EventListener)
})

onUnmounted(() => {
  unsubscribe?.()
  window.removeEventListener('fcp-visibility-change', refresh)
  window.removeEventListener('load-timeline:entries-changed', loadLinkedRows)
  window.removeEventListener('fcp-visibility-focus', onFocusEvent as EventListener)
  if (flashTimer) window.clearTimeout(flashTimer)
})

interface TransitionLike {
  ok: boolean
  message: string
  case?: ReviewCase
}

function applyResult(result: TransitionLike) {
  actionMessage.value = result.message
  if (result.ok && result.case) {
    caseData.value = saveReviewCase(result.case)
  }
}

function onReset() {
  caseData.value = saveReviewCase(createScenarioCase())
  actionMessage.value = '核对案件已重置为初始可见阶段场景'
  candidateForm.value = { element: '', timeMs: '', ratio: '' }
  loadLinkedRows()
}

function onInitiate() {
  applyResult(initiateVerification(caseData.value, props.context === 'threshold' ? 'threshold' : 'fcp'))
}

function onSignScoped() {
  applyResult(signScopedRevisitOpinion(caseData.value))
}

function onDefer() {
  applyResult(deferUntilNewFrame(caseData.value))
}

function submitCandidate() {
  const result = registerNewCandidate(caseData.value, {
    element: candidateForm.value.element,
    valueMs: Number(candidateForm.value.timeMs),
    ratio: candidateForm.value.ratio,
    timeLabel: nowLabel(),
  })
  if (!result.ok) {
    actionMessage.value = result.message
    return
  }
  applyResult(result)
  candidateForm.value = { element: '', timeMs: '', ratio: '' }
}

async function confirmCandidate() {
  const frame = revisitCandidateFrame.value
  if (!frame || frame.valueMs === null) {
    actionMessage.value = '缺少已登记的新画面测量，无法确认'
    return
  }
  const registered = registerRevisitFcpFrame({
    element: frame.element ?? 'revisit-new-frame',
    timeMs: frame.valueMs,
    ratio: frame.ratio ?? '',
    note: `可见阶段核对路径二：确认回访阶段独立新首帧 ${frame.valueMs}ms（证据 ${frame.id}，案件 ${caseData.value.id}，阶段 ${frame.phaseId}）；与原访问 ${ORIGINAL_FCP_CODE} 于 P1 的 ${ORIGINAL_FRAME_MS}ms 分别立账。`,
    reviewCaseId: caseData.value.id,
    phaseId: frame.phaseId,
    frameEvidenceId: frame.id,
  })
  if (!registered.ok || !registered.id || !registered.code) {
    actionMessage.value = registered.message
    return
  }
  const result = confirmNewCandidate(caseData.value, registered.id, registered.code)
  applyResult(result)
  await loadLinkedRows()
}

function openOpinion(id: string) {
  activeOpinionId.value = id
}

function closeOpinion() {
  activeOpinionId.value = null
}
</script>
