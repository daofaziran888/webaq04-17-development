<template>
  <WorkbenchView module-key="pole">
    <template #above-stats>
      <AttributionDesk variant="pole" />
    </template>
  </WorkbenchView>
</template>

<script setup lang="ts">
import WorkbenchView from '@/views/WorkbenchView.vue'
import AttributionDesk from '@/components/AttributionDesk.vue'
import { ensureAttributionReady } from '@/api/attribution-service'

// 杆塔记录工作台挂载即就绪：更正申请核查待办、巡线接件与回执查询都在此页。
ensureAttributionReady()
</script>
