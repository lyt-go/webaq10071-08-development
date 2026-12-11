/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE?: string
  readonly VITE_APP_NAME?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

interface Window {
  /** 可见阶段首帧核对的控制台/自动化 API，由 src/metrics/visibility-probe.ts 安装。 */
  __fcpVisibilityReview?: {
    version: number
    docSessionId: () => string
    getCase: () => unknown
    getLiveTrace: () => unknown
    resetCase: () => unknown
    initiateThreshold: () => { ok: boolean; message: string }
    signScopedOpinion: () => { ok: boolean; message: string }
    deferNewFrame: () => { ok: boolean; message: string }
    simulateBfcacheRestore: () => unknown
  }
}
