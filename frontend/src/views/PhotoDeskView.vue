<template>
  <WorkbenchView module-key="photo">
    <template #above-stats>
      <PhotoLookupBar />
    </template>
    <template #row-actions="{ row }">
      <RouterLink
        class="link correction-link"
        :to="`/photo/${encodeURIComponent(String(row['照片编号'] ?? row.id))}`"
        :data-testid="`row-correction-${row.id}`"
      >
        归属更正
      </RouterLink>
    </template>
  </WorkbenchView>
</template>

<script setup lang="ts">
import { onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import WorkbenchView from '@/views/WorkbenchView.vue'
import PhotoLookupBar from '@/components/PhotoLookupBar.vue'
import { ensureAttributionReady } from '@/api/attribution-service'

// 进入照片工作台即初始化更正工作流，并补建 T-9 历史已办回执（幂等）。
ensureAttributionReady()

const route = useRoute()
const router = useRouter()

// 兼容 /photo?photoNo=P-014 这类按照片号直接打开的入口。
onMounted(() => {
  const code = route.query.photoNo ?? route.query.photo ?? route.query['照片编号']
  if (typeof code === 'string' && code.trim()) {
    void router.replace(`/photo/${encodeURIComponent(code.trim())}`)
  }
})
</script>

<style scoped>
.correction-link {
  font-weight: 700;
  white-space: nowrap;
}
</style>
