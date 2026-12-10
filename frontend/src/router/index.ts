import { createRouter, createWebHistory } from 'vue-router'

import Overview from '@/views/Overview.vue'
import WorkbenchView from '@/views/WorkbenchView.vue'
import CrossModulePanel from '@/views/CrossModulePanel.vue'
import PhotoDeskView from '@/views/PhotoDeskView.vue'
import PoleDeskView from '@/views/PoleDeskView.vue'
import PhotoAttributionView from '@/views/PhotoAttributionView.vue'
import PatrolCaseView from '@/views/PatrolCaseView.vue'
import AttributionDeskView from '@/views/AttributionDeskView.vue'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'overview', component: Overview },
    { path: '/cross-module', name: 'cross-module', component: CrossModulePanel },
    // 杆塔记录工作台：通用杆塔台账 + 归属更正核查待办 / 巡线接件
    { path: '/pole', name: 'pole-desk', component: PoleDeskView },
    // 现场照片工作台：通用照片台账 + 按照片号打开归属更正
    { path: '/photo', name: 'photo-desk', component: PhotoDeskView },
    // 按照片号直接打开某张照片的归属更正页（如 /photo/P-014）
    { path: '/photo/:photoNo', name: 'photo-attribution', component: PhotoAttributionView },
    // 兼容其它常见的照片详情深链写法
    { path: '/photo-detail/:photoNo', name: 'photo-attribution-alias-1', component: PhotoAttributionView },
    { path: '/photos/:photoNo', name: 'photo-attribution-alias-2', component: PhotoAttributionView },
    // 巡线原接件办理页（同一笔接件重复打开路由不变）
    { path: '/patrol/:caseId', name: 'patrol-case', component: PatrolCaseView },
    // 归属更正统一工作台（已办 / 待补 / 已拒 / 回执查询）
    { path: '/attribution', name: 'attribution-desk', component: AttributionDeskView },
    { path: '/:moduleKey', name: 'module', component: WorkbenchView, props: true },
  ],
})

export default router
