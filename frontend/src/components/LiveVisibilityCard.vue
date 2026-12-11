<template>
  <aside class="live-card" data-testid="live-visibility-card" aria-label="本次浏览器实时可见阶段探测">
    <h4>本次浏览器实时探测（探针留痕，未登记为业务首绘）</h4>
    <p v-if="!trace.sessions.length" class="vr-muted">探针已随页面启动，正在观察可见性与 paint 条目。</p>
    <div v-for="session in trace.sessions.slice(-3).reverse()" :key="session.docSessionId" class="live-session" :data-testid="`live-session-${session.docSessionId}`">
      <div class="live-session-head">
        <span class="live-path">{{ session.path || '/' }}</span>
        <span class="vr-muted">{{ session.startedAtLabel }}</span>
        <span class="live-restore" data-testid="live-restore-count">bfcache 恢复 {{ session.restoreCount }} 次</span>
      </div>
      <ol class="live-phase-list">
        <li
          v-for="phase in session.phases"
          :key="phase.id"
          class="live-phase-chip"
          :data-state="phase.state"
          :data-round="phase.round"
          :data-testid="`live-phase-${phase.index}`"
          :title="phase.note"
        >
          <span class="live-dot" :class="phase.state"></span>
          <span class="live-phase-label">P{{ phase.index }} · {{ phase.title }}</span>
          <span class="live-round-state">{{ roundText(phase.round) }} · {{ visibilityStateText(phase.state) }}</span>
          <span v-if="phase.bfcacheRestored" class="live-bfcache">缓存恢复</span>
        </li>
      </ol>
      <ul class="live-frame-list">
        <li v-for="frame in session.frames" :key="frame.id" :data-testid="`live-frame-${frame.metric}`">
          {{ frame.metric }} {{ frame.valueMs ?? '—' }}ms ｜ 归属 P{{ phaseIndexOf(session, frame.phaseId) }}
          ｜ {{ frame.valid ? '可见阶段有效' : '非可见阶段，不计首帧' }}
        </li>
        <li v-if="!session.frames.length" class="vr-muted">本会话尚未观察到 paint 条目。</li>
      </ul>
    </div>
    <p class="live-hint">
      说明：从图册后退若命中 bfcache，原文档脚本不会重新加载，探针只追加「缓存恢复」阶段而不重放旧 FCP；
      实时轨迹与上方核对案件分开存放，任何实时测量都不会自动改写首次绘制业务记录。
    </p>
  </aside>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { getLiveTrace } from '@/data/visibility-store'
import { roundText, visibilityStateText, type LiveSession, type LiveTraceState } from '@/domain/visibility-phase'

const trace = ref<LiveTraceState>({ sessions: [] })

function refresh() {
  trace.value = getLiveTrace()
}

function phaseIndexOf(session: LiveSession, phaseId: string): number | string {
  return session.phases.find((p) => p.id === phaseId)?.index ?? '?'
}

let timer: number | undefined

onMounted(() => {
  refresh()
  window.addEventListener('fcp-live-trace-change', refresh)
  timer = window.setInterval(refresh, 1500)
})

onUnmounted(() => {
  window.removeEventListener('fcp-live-trace-change', refresh)
  if (timer) window.clearInterval(timer)
})
</script>
