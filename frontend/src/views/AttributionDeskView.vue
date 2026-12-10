<template>
  <section class="page attribution-page" data-module="attribution">
    <header class="page-head">
      <div>
        <h2>杆塔归属更正工作台</h2>
        <p class="page-desc">
          照片归属更正申请、杆塔记录核查待办、巡线接件与确认回执的统一办理与查询入口；已办、待补、已拒申请分别可查，历史回执兼容后续查证。
        </p>
      </div>
      <div class="page-actions">
        <RouterLink class="btn primary" to="/photo">去现场照片台账</RouterLink>
        <RouterLink class="btn" to="/pole">去杆塔记录</RouterLink>
      </div>
    </header>
    <AttributionDesk ref="deskRef" variant="full" />
  </section>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import AttributionDesk from '@/components/AttributionDesk.vue'
import { ensureAttributionReady } from '@/api/attribution-service'

const route = useRoute()
const deskRef = ref<InstanceType<typeof AttributionDesk> | null>(null)

onMounted(() => {
  ensureAttributionReady()
  const receiptId = route.query.receipt ? String(route.query.receipt) : ''
  if (receiptId) {
    // 回执查询组件在 Desk 内部，等待渲染后定位
    setTimeout(() => {
      const panel = document.querySelector('[data-testid="receipt-query-panel"]')
      panel?.scrollIntoView({ block: 'start' })
    }, 120)
  }
})
</script>
