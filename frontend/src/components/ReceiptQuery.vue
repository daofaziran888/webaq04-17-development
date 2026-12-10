<template>
  <section class="receipt-query" data-testid="receipt-query-panel">
    <div class="receipt-query-head">
      <h4>确认回执 / 已办回执查询</h4>
      <p class="page-desc">按回执号、塔号（如 T-9）或照片号（如 P-014）查询；回执中的引用照片按出具时冻结，后续归属更正不影响历史回执。</p>
    </div>
    <form class="receipt-search" @submit.prevent="doQuery">
      <input
        v-model="keyword"
        class="lookup-input"
        data-testid="receipt-query-input"
        placeholder="输入回执号 / T-9 / P-014 后查询"
        aria-label="回执查询关键字"
      />
      <button class="btn primary" type="submit" data-testid="receipt-query-btn">查询回执</button>
      <button class="btn ghost" type="button" data-testid="receipt-query-clear" @click="keyword = ''">清空</button>
    </form>

    <div class="receipt-list">
      <article
        v-for="receipt in results"
        :key="receipt.id"
        class="receipt-card"
        :class="{ highlighted: highlightedId === receipt.id }"
        :data-testid="`receipt-card-${receipt.id}`"
      >
        <header class="receipt-card-head">
          <strong data-testid="receipt-code">{{ receipt.code }}</strong>
          <span class="receipt-kind">{{ receipt.kind }}</span>
          <span class="tower-badge" :class="receipt.tower === 'T-9' ? 'current' : 'to'">{{ receipt.tower }}</span>
          <time>{{ formatTime(receipt.createdAt) }}</time>
        </header>
        <p v-if="receipt.result" class="receipt-result">{{ receipt.result }}</p>
        <div class="receipt-photos">
          <span class="receipt-field-label">当时引用的照片（{{ receipt.referencedPhotos.length }}）：</span>
          <ul class="ref-photo-list">
            <li
              v-for="photo in receipt.referencedPhotos"
              :key="`${receipt.id}-${photo.photoNo}`"
              class="ref-photo-item"
              :data-testid="`receipt-ref-photo-${photo.photoNo}`"
            >
              <span class="ref-photo-no">{{ photo.photoNo }}</span>
              <span class="ref-photo-subject">{{ photo.subject || '现场照片' }}</span>
              <span class="ref-photo-tower">当时归属 {{ photo.tower || '—' }}</span>
            </li>
          </ul>
        </div>
        <p v-if="receipt.evidence.length" class="receipt-evidence">
          凭据：
          <span v-for="(ev, i) in receipt.evidence" :key="`${ev.id}-${i}`" class="cred-chip ok">{{ ev.label }}（{{ ev.tower }}）</span>
        </p>
        <p v-if="receipt.note" class="receipt-note">{{ receipt.note }}</p>
      </article>
      <div v-if="!results.length" class="empty-state" data-testid="receipt-empty">没有匹配的回执，可换用 T-9、P-014 或回执号查询</div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { attributionState, queryReceipts } from '@/api/attribution-service'
import { formatTime } from '@/domain/attribution'

const props = defineProps<{ fixedKeyword?: string }>()

const keyword = ref(props.fixedKeyword ?? '')
const highlightedId = ref('')

const results = computed(() => {
  // 依赖共享状态，交付 / 确认后回执列表自动刷新
  void attributionState.value.receipts.length
  return queryReceipts({ q: keyword.value })
})

function doQuery() {
  highlightedId.value = ''
}

/** 供父组件从申请卡片跳转并定位某笔回执 */
function showReceipt(id: string) {
  const receipt = attributionState.value.receipts.find((r) => r.id === id)
  if (receipt) {
    keyword.value = receipt.code
    highlightedId.value = id
  }
}

defineExpose({ showReceipt })
</script>

<style scoped>
.receipt-query {
  margin-top: 18px;
  background: #fff;
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 14px;
}
.receipt-query-head h4 {
  margin: 0 0 4px;
  font-size: 15px;
  color: #163e32;
}
.receipt-search {
  display: flex;
  gap: 8px;
  margin: 10px 0 12px;
  flex-wrap: wrap;
}
.lookup-input {
  flex: 1;
  min-width: 180px;
  font: inherit;
  border: 1px solid #9eafa4;
  border-radius: 6px;
  padding: 9px 10px;
}
.receipt-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.receipt-card {
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 10px 12px;
  background: #fafbfc;
}
.receipt-card.highlighted {
  border-color: #ab6e29;
  box-shadow: 0 0 0 2px rgb(171 110 41 / 18%);
}
.receipt-card-head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 13px;
}
.receipt-card-head time {
  margin-left: auto;
  color: var(--muted);
  font-size: 12px;
}
.receipt-kind {
  background: #e6ede7;
  color: #344e40;
  border-radius: 999px;
  padding: 2px 10px;
  font-size: 12px;
}
.receipt-result {
  margin: 8px 0 6px;
  font-size: 13px;
}
.receipt-field-label {
  font-size: 12px;
  color: var(--muted);
}
.ref-photo-list {
  list-style: none;
  margin: 6px 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.ref-photo-item {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 12px;
  background: #fff;
  border: 1px dashed var(--border);
  border-radius: 6px;
  padding: 6px 8px;
}
.ref-photo-no {
  font-weight: 700;
  color: #175849;
}
.ref-photo-subject {
  flex: 1;
  min-width: 120px;
}
.ref-photo-tower {
  color: #8a4b12;
  font-weight: 600;
}
.receipt-evidence {
  margin: 8px 0 0;
  font-size: 12px;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
}
.receipt-note {
  margin: 6px 0 0;
  font-size: 12px;
  color: var(--muted);
}
.cred-chip {
  display: inline-block;
  background: #e7f3ec;
  border: 1px solid #b9d8c6;
  color: #1d5c43;
  border-radius: 999px;
  padding: 2px 10px;
  font-size: 12px;
}
.cred-chip.ok {
  background: #e7f3ec;
}
@media (max-width: 720px) {
  .receipt-card-head time {
    margin-left: 0;
    width: 100%;
  }
}
</style>
