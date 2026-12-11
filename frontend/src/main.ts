import { createApp } from 'vue'

import App from './App.vue'
import router from './router'
import { startVisibilityProbe } from './metrics/visibility-probe'
import './styles/global.css'

// 每个文档启动一次可见阶段探针：记录 visible/hidden 阶段与真实 paint 证据，
// 为首次绘制 / 阈值监控的「按可见阶段核对首帧」提供本机实测轨迹。
startVisibilityProbe()

const app = createApp(App)
app.use(router)
app.mount('#app')
