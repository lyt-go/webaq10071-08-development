# 加载时序图

登记页面加载时序剖面，记录首次加载至交互就绪的完整资源序列。

界面使用 Vue 3 + Vite + TypeScript。业务数据由
`frontend/src/data/` 下的本地数据层提供：首次打开用示例数据播种，之后的登记、筛选与状态流转
结果都持久化在浏览器 `localStorage` 里，刷新或重开浏览器都还在。dev server 已关掉自动打开页面，
启动后按终端打印的地址手工打开。

## 目录结构

```text
.
├── frontend/                 Vue 3 + Vite + TypeScript 前端（唯一运行单元）
│   ├── src/views/WorkbenchView.vue|tsx  全部模块共享工作台
│   ├── src/domain/           每个模块独立数据计算与状态逻辑
│   ├── src/api/local-service.ts   本地数据服务：列表、筛选、动作流转、导出
│   ├── src/data/             模块元数据 / 示例数据 / localStorage 持久化
│   └── vite.config.ts        dev server 配置（open: false，无 /api 代理）
├── .gitignore
└── docker-compose.yml
```

## 启动

```bash
cd frontend
npm ci
npm run dev
```

前端默认监听 `http://127.0.0.1:5173/`，dev server 不会自动打开浏览器，需要自己访问。

生产构建：

```bash
cd frontend
npm run build
```

## 业务模块

| 模块 | 目录 | 业务对象 | 主要字段 |
| --- | --- | --- | --- |
| 加载序列 | `timeline` | 加载序列 | 页面路径、起始时刻、就绪时刻 |
| DNS解析 | `dns` | DNS解析 | 解析域名、解析耗时、返回地址 |
| TCP连接 | `tcp` | TCP连接 | 目标地址、握手耗时、复用标记 |
| TLS握手 | `ssl` | TLS握手 | 证书域名、协议版本、握手耗时 |
| 首字节时间 | `ttfb` | 首字节时间 | 请求URL、TTFB毫秒、服务响应 |
| 首次绘制 | `fcp` | 首次绘制 | 绘制元素、绘制时刻、屏幕占比 |
| 最大绘制 | `lcp` | 最大绘制 | 元素标签、呈现时刻、加载来源 |
| 首次输入 | `fid` | 首次输入 | 事件类型、输入延迟、处理耗时 |
| 交互就绪 | `tti` | 交互就绪 | 就绪时刻、长任务数、阻塞因素 |
| 慢资源 | `slow` | 慢资源 | 资源路径、加载耗时、阻塞影响 |
| 加载优先级 | `priority` | 加载优先级 | 资源路径、请求优先级、获取次序 |
| 阻塞清单 | `block` | 阻塞清单 | 阻塞资源、阻塞类型、阻塞时长 |
| 渲染阶段 | `render` | 渲染阶段 | 阶段名称、开始时刻、结束时刻 |
| 内存回收 | `gc` | 内存回收 | 回收类型、回收时刻、释放体积 |
| 事件处理 | `event` | 事件处理 | 事件类型、捕获时间、处理耗时 |
| 聚合分析 | `summary` | 聚合分析 | 页面路径、采样次数、中位耗时 |
| 阈值监控 | `threshold` | 阈值监控 | 指标名称、预设阈值、达标判定 |
| 导出报告 | `export` | 导出报告 | 报告格式、覆盖日期、生成时刻 |

## 约定

- 所有模块共享 `frontend/src/views/WorkbenchView.vue|tsx`，读写统一走
  `frontend/src/api/local-service.ts`。
- 字段、状态、动作与流转目标集中在 `frontend/src/data/modules.ts`；示例数据在
  `frontend/src/data/seed.ts`。
- 状态流转由 `local-service.ts` 统一落盘，模块级字段校验和动作规则在
  `frontend/src/domain/<模块>.ts`，共享页面不写业务判断。
- 想回到初始数据：清掉浏览器里 `load-timeline:entries` 这一项，或调用 `resetModule(模块)`。

## 可见阶段首帧核对（首次绘制 / 阈值监控）

针对「工作台 → 现场路线图册（`desk.html`）→ 浏览器后退」中窗口
可见 → 隐藏 → 再可见、后退可能命中 bfcache 的场景，新增按实际页面可见阶段核对首帧的能力：

- 入口：`/fcp`（首次绘制）页头「按可见阶段核对首帧」与每行「阶段核对」；
  `/threshold`（阈值监控）页头「发起可见阶段核验」与 FCP 行的「阈值复核」。
  两个页面共用同一个核对面板 `src/components/FirstFrameReviewPanel.vue`，状态经 localStorage 共享。
- 领域规则在 `src/domain/visibility-phase.ts`：阶段（P1 原访问可见 / P2 隐藏 /
  P3 回访缓存恢复可见）、首帧证据归属、阈值判定与两条核验路径。
- 持久化键：`load-timeline:visibility-case:v1`（核对案件：时间线、证据、意见、核验单、审计）
  与 `load-timeline:visibility-live:v1`（探针实时轨迹）。首次打开播种题述案件
  `CASE-VIS-FCP-01`（原访问 `FCP-0005` / `THRE-0005`，P1 实测 1180ms；
  回访 P3 缓存恢复无有效新帧，回访意见 `RV-0001` 未签出）。
- 实时探针 `src/metrics/visibility-probe.ts` 随文档启动，记录 `visibilitychange`、
  `pageshow(persisted)` 与 paint 条目；不使用 buffered 重放，bfcache 恢复不产生新候选，
  也绝不自动改写 `fcp` 业务记录。
- 发布人两条互斥路径：
  1. 以「原画面确实已见」的事实签出范围明确的回访意见（只引用 P1 已取证测量，
     不把 1180ms 当本轮新首帧，候选仍为缺失）；
  2. 保留「待核」，待回访阶段出现真正新画面后登记独立候选并确认，
     确认时在 `fcp` 模块生成与 `FCP-0005` 分离的新记录（如 `FCP-0006`）。
- 「历史意见」弹窗为只读取证查看，不调用任何导出/下载；面板内「重置核对案件」可回到初始场景。
- 浏览器控制台/自动化可用 `window.__fcpVisibilityReview` 读取案件与实时轨迹、
  执行两条流转或注入一次确定性的缓存恢复阶段。

