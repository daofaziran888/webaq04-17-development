<template>
  <section class="case-page" data-testid="patrol-case-page" :data-case-id="caseId">
    <nav class="case-topbar">
      <RouterLink to="/pole" class="back-link" data-testid="back-to-pole">← 返回杆塔记录</RouterLink>
      <span class="case-top-code" data-testid="case-code-top">{{ patrolCase?.code ?? caseId }}</span>
    </nav>

    <template v-if="patrolCase">
      <header class="case-head">
        <h2 class="case-title">巡线核查接件 · {{ patrolCase.tower }}</h2>
        <div class="case-badges">
          <span class="status-badge" :class="caseBadgeClass(patrolCase.status)" data-testid="case-status">{{ patrolCase.status }}</span>
          <span class="tower-badge to" data-testid="case-tower">{{ patrolCase.tower }}</span>
          <span class="case-from">更正前归属 {{ patrolCase.fromTower || '—' }}</span>
        </div>
      </header>

      <p v-if="notice" class="case-notice" :class="noticeOk ? 'notice-ok' : 'notice-err'" role="status" data-testid="case-notice">
        {{ notice }}
      </p>

      <!-- 启动凭据：明确是哪一份现场凭据启动了接件（冻结） -->
      <div class="case-card initiator-card" data-testid="initiator-card">
        <h3>启动接件的现场凭据</h3>
        <div class="initiator-grid" data-testid="initiating-credential">
          <div><span class="k">凭据名称</span><strong data-testid="initiating-credential-label">{{ patrolCase.initiatingCredentialLabel }}</strong></div>
          <div><span class="k">凭据塔号</span><b class="tower-tag-lg" data-testid="initiating-credential-tower">{{ patrolCase.initiatingCredentialTower }}</b></div>
          <div><span class="k">凭据编号</span><code data-testid="initiating-credential-id">{{ patrolCase.initiatingCredentialId }}</code></div>
          <div><span class="k">关联照片</span><span>{{ patrolCase.photoNo }}</span></div>
        </div>
        <p class="freeze-note">该凭据在首次接件时冻结；之后台账新增的其他塔号附件（如 T-15 材料）不会改变本笔接件的现场凭据。</p>
        <div class="frozen-photos">
          <span class="k">接件时引用的照片：</span>
          <span v-for="photo in patrolCase.referencedPhotos" :key="photo.photoNo" class="ref-photo-chip" :data-testid="`case-frozen-photo-${photo.photoNo}`">
            {{ photo.photoNo }} · {{ photo.subject || '现场照片' }} · {{ photo.tower }}
          </span>
        </div>
      </div>

      <!-- 到场登记 -->
      <div class="case-card arrival-card">
        <h3>杆塔端到场登记</h3>
        <div v-if="patrolCase.arrival" class="arrival-record" data-testid="arrival-record">
          <p>✓ 到场登记已实际生效并落盘（关闭页面也不丢失）</p>
          <dl class="kv-grid">
            <div><dt>登记时间</dt><dd data-testid="arrival-at">{{ formatTime(patrolCase.arrival.at) }}</dd></div>
            <div><dt>登记人</dt><dd data-testid="arrival-by">{{ patrolCase.arrival.by }}</dd></div>
            <div><dt>登记渠道</dt><dd>{{ patrolCase.arrival.channel }}</dd></div>
          </dl>
        </div>
        <div v-else class="arrival-pending">
          <p>尚未登记到场。点击后立即生效，即使确认结果未及显示就关闭页面，重开本接件仍能看到。</p>
          <button class="btn primary" type="button" data-testid="register-arrival" @click="doArrival">杆塔端登记到场</button>
        </div>
        <div v-if="patrolCase.arrival && patrolCase.status !== CASE_STATUS.DELIVERED" class="supplement-row">
          <button class="btn" type="button" data-testid="supplement-delivery" @click="doSupplementDelivery">
            由杆塔工作台按到场记录补齐缺的交付凭据
          </button>
          <span v-if="patrolCase.deliveryCredentialId" class="supplemented-ok" data-testid="delivery-credential-ready">
            ✓ 交付凭据已补齐：{{ deliveryCredentialLabel }}
          </span>
        </div>
      </div>

      <!-- 交付核查 -->
      <div class="case-card delivery-card">
        <h3>交付这次核查</h3>
        <template v-if="patrolCase.status === CASE_STATUS.DELIVERED && patrolCase.delivery">
          <div class="delivery-record" data-testid="delivery-record">
            <dl class="kv-grid">
              <div><dt>交付时间</dt><dd>{{ formatTime(patrolCase.delivery.at) }}</dd></div>
              <div><dt>交付人</dt><dd>{{ patrolCase.delivery.by }}</dd></div>
              <div><dt>核查结果</dt><dd data-testid="delivery-result">{{ patrolCase.delivery.result }}</dd></div>
              <div v-if="patrolCase.delivery.credentialLabel"><dt>交付凭据</dt><dd>{{ patrolCase.delivery.credentialLabel }}</dd></div>
            </dl>
            <RouterLink class="btn primary" :to="`/attribution?receipt=${encodeURIComponent(patrolCase.receiptId ?? '')}`" data-testid="view-delivery-receipt">
              查看本次核查回执
            </RouterLink>
          </div>
        </template>
        <template v-else>
          <label class="delivery-label" for="delivery-result">核查结论</label>
          <textarea id="delivery-result" v-model="deliveryResult" class="delivery-textarea" data-testid="delivery-result-input" rows="3"
            placeholder="填写 T-12 杆塔现场核查结论（留空使用默认结论）"></textarea>
          <div class="delivery-actions">
            <button class="btn primary" type="button" data-testid="deliver-case" @click="doDeliver">实际交付核查</button>
          </div>
          <p class="hint">交付后生成巡线核查回执，冻结本次接件引用的照片与启动凭据，可在回执查询中按 T-12 / 接件号检索。</p>
        </template>
      </div>

      <!-- 流转时间线 -->
      <details class="case-card event-card" open>
        <summary>接件流转记录</summary>
        <ul class="event-list" data-testid="case-events">
          <li v-for="(ev, i) in patrolCase.events" :key="i">
            <time>{{ formatTime(ev.at) }}</time> {{ ev.message }}
          </li>
        </ul>
      </details>
    </template>

    <div v-else class="case-card empty-state" data-testid="case-not-found">
      找不到接件 {{ caseId }}；可返回杆塔记录工作台重新打开 T-12 原接件。
      <RouterLink to="/pole" class="btn primary">前往杆塔记录</RouterLink>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'

import {
  attributionState,
  getCase,
  registerArrival,
  supplementDeliveryCredential,
  deliverCase,
} from '@/api/attribution-service'
import { CASE_STATUS, formatTime } from '@/domain/attribution'

const route = useRoute()
const caseId = ref(String(route.params.caseId ?? ''))
const bump = ref(0)
const notice = ref('')
const noticeOk = ref(true)
const deliveryResult = ref('')

const patrolCase = computed(() => {
  void bump.value
  void attributionState.value.cases.length
  return getCase(caseId.value)
})

const deliveryCredentialLabel = computed(() => {
  const id = patrolCase.value?.deliveryCredentialId
  if (!id) return ''
  return attributionState.value.credentials.find((c) => c.id === id)?.label ?? id
})

function caseBadgeClass(status: string): string {
  if (status === CASE_STATUS.DELIVERED) return 'badge-confirmed'
  if (status === CASE_STATUS.ARRIVED) return 'badge-pending'
  return 'badge-need'
}

function show(result: { ok: boolean; message: string }) {
  notice.value = result.message
  noticeOk.value = result.ok
  if (result.ok) bump.value++
}

function doArrival() {
  show(registerArrival(caseId.value))
}

function doSupplementDelivery() {
  show(supplementDeliveryCredential(caseId.value))
}

function doDeliver() {
  show(deliverCase(caseId.value, { result: deliveryResult.value }))
  if (noticeOk.value) deliveryResult.value = ''
}
</script>

<style scoped>
.case-page {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-bottom: 24px;
}
.case-topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.back-link {
  color: var(--brand);
  font-size: 13px;
  text-decoration: none;
  font-weight: 600;
  min-height: 32px;
  display: inline-flex;
  align-items: center;
}
.case-top-code {
  font-family: 'IBM Plex Mono', monospace;
  font-size: 12px;
  color: var(--muted);
}
.case-head h2 {
  font-size: 22px;
  margin: 0 0 6px;
}
.case-badges {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.status-badge {
  border-radius: 999px;
  padding: 3px 12px;
  font-size: 12px;
  font-weight: 700;
}
.badge-need {
  background: #fdf0d9;
  color: #9a6208;
}
.badge-pending {
  background: #e3edff;
  color: #1d4ed8;
}
.badge-confirmed {
  background: #e2f5e9;
  color: #15803d;
}
.tower-badge {
  display: inline-block;
  border-radius: 6px;
  padding: 3px 12px;
  font-weight: 800;
  font-size: 14px;
  border: 1px solid #b9d8c6;
  background: #e7f3ec;
  color: #1d5c43;
}
.case-from {
  font-size: 12px;
  color: var(--muted);
}
.case-notice {
  margin: 0;
  border-radius: 8px;
  padding: 9px 12px;
  font-size: 13px;
  line-height: 1.5;
}
.notice-ok {
  background: #e7f3ec;
  border: 1px solid #b9d8c6;
  color: #1d5c43;
}
.notice-err {
  background: #fdeceb;
  border: 1px solid #f3b8b2;
  color: #b42318;
}
.case-card {
  background: #fff;
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 12px 14px;
}
.case-card h3 {
  margin: 0 0 8px;
  font-size: 15px;
  color: #163e32;
}
.initiator-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px 14px;
}
.initiator-grid > div {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.initiator-grid .k,
.k {
  font-size: 12px;
  color: var(--muted);
}
.initiator-grid strong {
  font-size: 13px;
  word-break: break-all;
}
.tower-tag-lg {
  align-self: flex-start;
  background: #e7f3ec;
  color: #1d5c43;
  border-radius: 6px;
  padding: 2px 10px;
  font-size: 15px;
}
.initiator-grid code {
  font-size: 11px;
  color: #475569;
  word-break: break-all;
}
.freeze-note {
  margin: 10px 0 6px;
  font-size: 12px;
  color: #8a4b12;
  background: #fff7ed;
  border: 1px solid #fed7aa;
  border-radius: 6px;
  padding: 6px 9px;
  line-height: 1.5;
}
.frozen-photos {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
  font-size: 12px;
}
.ref-photo-chip {
  display: inline-block;
  background: #f1f5f9;
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 2px 8px;
  font-size: 12px;
}
.arrival-record p {
  margin: 0 0 8px;
  color: #15803d;
  font-weight: 700;
  font-size: 13px;
}
.kv-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 8px 14px;
  margin: 0;
}
.kv-grid dt {
  font-size: 12px;
  color: var(--muted);
}
.kv-grid dd {
  margin: 2px 0 0;
  font-size: 13px;
}
.arrival-pending p {
  margin: 0 0 10px;
  font-size: 13px;
  color: #334155;
  line-height: 1.6;
}
.supplement-row {
  margin-top: 12px;
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.supplemented-ok {
  font-size: 12px;
  color: #15803d;
  font-weight: 700;
}
.delivery-label {
  display: block;
  font-size: 12px;
  color: var(--muted);
  margin-bottom: 4px;
}
.delivery-textarea {
  width: 100%;
  box-sizing: border-box;
  font: inherit;
  font-size: 14px;
  border: 1px solid #9eafa4;
  border-radius: 6px;
  padding: 8px 10px;
  resize: vertical;
}
.delivery-actions {
  margin-top: 10px;
}
.hint {
  margin: 8px 0 0;
  font-size: 12px;
  color: var(--muted);
  line-height: 1.5;
}
.delivery-record .btn {
  margin-top: 12px;
  text-decoration: none;
}
.event-card summary {
  cursor: pointer;
  font-weight: 700;
  font-size: 15px;
  color: #163e32;
}
.event-list {
  margin: 10px 0 0;
  padding-left: 18px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
  color: #475569;
}
.event-list time {
  color: var(--muted);
  margin-right: 6px;
  font-family: 'IBM Plex Mono', monospace;
}
.empty-state {
  text-align: center;
  color: var(--muted);
  display: flex;
  flex-direction: column;
  gap: 12px;
  align-items: center;
}
@media (max-width: 420px) {
  .initiator-grid {
    grid-template-columns: 1fr;
  }
}
</style>
