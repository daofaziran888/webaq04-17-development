<template>
  <section class="attr-desk" data-testid="attribution-desk" :data-variant="variant">
    <header class="desk-head">
      <div>
        <h3>杆塔归属更正 · 核查待办</h3>
        <p class="page-desc">
          照片工作台提交的归属更正申请在此生成杆塔记录核查待办；只有持有带目标塔号现场凭据的申请才可受理、确认，确认后才能发起巡线接办。
        </p>
      </div>
      <button class="btn" type="button" data-testid="desk-refresh" @click="onRefresh">刷新待办</button>
    </header>

    <div v-if="notice" class="desk-notice" :class="noticeOk ? 'notice-ok' : 'notice-err'" role="status" data-testid="desk-notice">
      {{ notice }}
      <button class="notice-close" type="button" aria-label="关闭提示" @click="notice = ''">×</button>
    </div>

    <!-- 申请分桶：全部 / 待补 / 核查待办 / 已办 / 已拒 -->
    <div class="tab-bar" role="tablist" aria-label="更正申请状态筛选">
      <button
        v-for="bucket in APP_FILTER_BUCKETS"
        :key="bucket.key"
        type="button"
        class="tab-btn"
        :class="{ active: filter === bucket.key }"
        :data-testid="`app-filter-${bucket.key}`"
        @click="filter = bucket.key"
      >
        {{ bucket.label }}
        <span class="tab-count" :data-testid="`app-count-${bucket.key}`">{{ countFor(bucket.key) }}</span>
      </button>
    </div>

    <div class="app-list" data-testid="application-list">
      <article
        v-for="app in filteredApps"
        :key="app.id"
        class="app-card"
        :data-testid="`app-card-${app.id}`"
        :data-status="app.status"
      >
        <div class="app-card-head">
          <div class="app-id-line">
            <span class="app-code">{{ app.code }}</span>
            <RouterLink class="app-photo-link" :to="`/photo/${encodeURIComponent(app.photoNo)}`" :data-testid="`app-photo-link-${app.id}`">
              照片 {{ app.photoNo }} ↗
            </RouterLink>
          </div>
          <span class="status-badge" :class="badgeClass(app.status)" data-testid="app-status">{{ app.status }}</span>
        </div>

        <div class="attr-flow">
          <span class="tower-chip current">现归属：{{ app.currentTower || '未登记' }}</span>
          <span class="flow-arrow" aria-hidden="true">→</span>
          <span class="tower-chip to">申请归属：{{ app.targetTower }}</span>
          <span class="applicant-tag">经办人：{{ app.applicant }}</span>
        </div>

        <div class="evidence-line" :data-testid="`app-evidence-${app.id}`">
          <span class="evidence-label">现场凭据：</span>
          <template v-if="matchedCreds(app).length">
            <span v-for="cred in matchedCreds(app)" :key="cred.id" class="cred-chip ok" :data-testid="`app-cred-${cred.id}`">
              ✓ {{ cred.label }}（塔号 {{ cred.tower || app.targetTower }}）
            </span>
          </template>
          <span v-else class="cred-missing" :data-testid="`app-cred-missing-${app.id}`">
            缺少带 {{ app.targetTower }} 塔号的现场凭据，仍需补材料
          </span>
        </div>

        <p class="app-reason">{{ app.reason }}</p>
        <p v-if="app.status === APP_STATUS.REJECTED" class="reject-reason" data-testid="app-reject-reason">
          拒绝原因：{{ app.rejectReason || '—' }}
        </p>
        <p v-if="app.confirmedBy" class="app-meta-line">
          杆塔责任人：{{ app.confirmedBy }}<template v-if="app.confirmedAt"> · {{ formatTime(app.confirmedAt) }}</template>
          <template v-if="app.receiptId"> · <button type="button" class="link receipt-jump" :data-testid="`app-receipt-jump-${app.id}`" @click="jumpToReceipt(app.receiptId)">查看确认回执</button></template>
        </p>

        <div class="app-actions">
          <button class="btn small" type="button" :data-testid="`accept-app-${app.id}`" @click="doAccept(app)">受理</button>
          <button class="btn primary small" type="button" :data-testid="`confirm-app-${app.id}`" @click="doConfirm(app)">确认归属</button>
          <button class="btn danger small" type="button" :data-testid="`reject-app-${app.id}`" @click="doReject(app)">拒绝</button>
          <button
            v-if="app.status === APP_STATUS.NEED_EVIDENCE"
            class="btn small"
            type="button"
            :data-testid="`attach-ledger-${app.id}`"
            @click="attachMatchingLedger(app)"
          >
            挂接台账{{ app.targetTower }}凭据
          </button>
          <label v-if="app.status === APP_STATUS.NEED_EVIDENCE" class="btn small file-btn" :data-testid="`supplement-file-label-${app.id}`">
            上传附件补材料
            <input
              type="file"
              class="file-input"
              multiple
              accept="image/*,.pdf"
              :data-testid="`supplement-file-${app.id}`"
              @change="onSupplementFile(app, $event)"
            />
          </label>
          <button
            v-if="app.status === APP_STATUS.CONFIRMED && !app.caseId"
            class="btn primary small"
            type="button"
            :data-testid="`start-case-${app.id}`"
            @click="doStartCase(app)"
          >
            巡线首次接件
          </button>
          <RouterLink
            v-if="app.caseId"
            class="btn primary small router-btn"
            :to="`/patrol/${app.caseId}`"
            :data-testid="`open-case-${app.id}`"
          >
            打开原接件（{{ app.targetTower }}）
          </RouterLink>
        </div>
        <p v-if="cardMessage[app.id]" class="card-message" :class="cardMessageOk[app.id] ? 'msg-ok' : 'msg-err'" :data-testid="`app-message-${app.id}`">
          {{ cardMessage[app.id] }}
        </p>

        <details class="event-details">
          <summary>流转记录（{{ app.events.length }}）</summary>
          <ul class="event-list">
            <li v-for="(ev, i) in app.events" :key="i">
              <time>{{ formatTime(ev.at) }}</time> {{ ev.message }}
            </li>
          </ul>
        </details>
      </article>
      <div v-if="!filteredApps.length" class="empty-state" data-testid="app-list-empty">当前分类下暂无更正申请</div>
    </div>

    <!-- 巡线接件 -->
    <section class="cases-block" data-testid="cases-block">
      <h4>巡线接件台账（重复打开只对应同一笔接件）</h4>
      <div class="case-list">
        <article v-for="patrolCase in state.cases" :key="patrolCase.id" class="case-card" :data-testid="`case-card-${patrolCase.id}`" :data-status="patrolCase.status">
          <div class="case-head">
            <strong class="case-code">{{ patrolCase.code }}</strong>
            <span class="status-badge" :class="caseBadgeClass(patrolCase.status)" data-testid="case-status">{{ patrolCase.status }}</span>
            <span class="tower-badge to" data-testid="case-tower">{{ patrolCase.tower }}</span>
            <span class="case-from">由 {{ patrolCase.fromTower || '—' }} 更正</span>
          </div>
          <p class="case-initiating" data-testid="case-initiating-credential">
            启动接件的现场凭据：
            <b>{{ patrolCase.initiatingCredentialLabel }}</b>
            <span class="cred-tower-tag">塔号 {{ patrolCase.initiatingCredentialTower }}</span>
            <span class="cred-id">（凭据号 {{ patrolCase.initiatingCredentialId }}）</span>
          </p>
          <p class="case-refs">
            接件冻结引用照片：
            <span v-for="photo in patrolCase.referencedPhotos" :key="photo.photoNo" class="ref-photo-chip" :data-testid="`case-ref-${photo.photoNo}`">
              {{ photo.photoNo }}（{{ photo.tower }}）
            </span>
          </p>
          <p v-if="patrolCase.arrival" class="case-arrival" data-testid="case-arrival-record">
            ✓ 杆塔端到场已生效：{{ formatTime(patrolCase.arrival.at) }}（{{ patrolCase.arrival.by }} · {{ patrolCase.arrival.channel }}）
          </p>
          <p v-else class="case-arrival pending" data-testid="case-arrival-missing">尚未登记到场</p>
          <p v-if="patrolCase.delivery" class="case-delivery" data-testid="case-delivery-record">
            已交付：{{ formatTime(patrolCase.delivery.at) }} · {{ patrolCase.delivery.result }}
            <template v-if="patrolCase.delivery.credentialLabel">；交付凭据：{{ patrolCase.delivery.credentialLabel }}</template>
          </p>
          <div class="app-actions">
            <RouterLink class="btn primary small router-btn" :to="`/patrol/${patrolCase.id}`" :data-testid="`open-case-detail-${patrolCase.id}`">
              打开原接件办理
            </RouterLink>
            <button
              v-if="!patrolCase.arrival"
              class="btn small"
              type="button"
              :data-testid="`register-arrival-${patrolCase.id}`"
              @click="doArrival(patrolCase)"
            >
              杆塔端登记到场
            </button>
            <button
              v-if="patrolCase.arrival && !patrolCase.deliveryCredentialId && patrolCase.status !== CASE_STATUS.DELIVERED"
              class="btn small"
              type="button"
              :data-testid="`supplement-delivery-${patrolCase.id}`"
              @click="doSupplementDelivery(patrolCase)"
            >
              按到场记录补齐交付凭据
            </button>
            <RouterLink
              v-if="patrolCase.receiptId"
              class="link receipt-jump"
              :to="`/attribution?receipt=${encodeURIComponent(patrolCase.receiptId)}`"
              :data-testid="`case-receipt-link-${patrolCase.id}`"
            >
              查看巡线核查回执
            </RouterLink>
          </div>
        </article>
        <div v-if="!state.cases.length" class="empty-state" data-testid="cases-empty">
          暂无巡线接件：归属更正经杆塔责任人确认后，巡线员可从上方核查待办发起首次接件。
        </div>
      </div>
    </section>

    <ReceiptQuery ref="receiptQueryRef" />
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'

import ReceiptQuery from '@/components/ReceiptQuery.vue'
import {
  acceptApplication,
  attributionState,
  confirmApplication,
  ledgerCredentials,
  openPatrolCase,
  refreshAttribution,
  registerArrival,
  rejectApplication,
  supplementDeliveryCredential,
  supplementEvidence,
} from '@/api/attribution-service'
import {
  APP_FILTER_BUCKETS,
  APP_STATUS,
  CASE_STATUS,
  credentialMatchesTower,
  filterKeyToStatus,
  formatTime,
  type CorrectionApplication,
  type FieldCredential,
  type PatrolCase,
  type AppFilterKey,
} from '@/domain/attribution'
import type { ActionResult } from '@/data/types'

withDefaults(defineProps<{ variant?: 'pole' | 'full' }>(), { variant: 'full' })

const router = useRouter()
const state = attributionState
const filter = ref<AppFilterKey>('all')
const notice = ref('')
const noticeOk = ref(true)
const cardMessage = ref<Record<string, string>>({})
const cardMessageOk = ref<Record<string, boolean>>({})
const receiptQueryRef = ref<InstanceType<typeof ReceiptQuery> | null>(null)

const filteredApps = computed(() => {
  const wantedStatus = filterKeyToStatus(filter.value)
  if (!wantedStatus) return state.value.applications
  return state.value.applications.filter((app) => app.status === wantedStatus)
})

function countFor(key: AppFilterKey): number {
  if (key === 'all') return state.value.applications.length
  const status = filterKeyToStatus(key)
  return status ? state.value.applications.filter((a) => a.status === status).length : 0
}

function matchedCreds(app: CorrectionApplication): FieldCredential[] {
  const all = new Map<string, FieldCredential>()
  for (const cred of ledgerCredentials()) all.set(cred.id, cred)
  for (const cred of state.value.credentials) all.set(cred.id, cred)
  return app.evidenceIds
    .map((id) => all.get(id))
    .filter((c): c is FieldCredential => !!c && credentialMatchesTower(c, app.targetTower))
}

function badgeClass(status: string): string {
  if (status === APP_STATUS.CONFIRMED) return 'badge-confirmed'
  if (status === APP_STATUS.REJECTED) return 'badge-rejected'
  if (status === APP_STATUS.NEED_EVIDENCE) return 'badge-need'
  return 'badge-pending'
}

function caseBadgeClass(status: string): string {
  if (status === CASE_STATUS.DELIVERED) return 'badge-confirmed'
  if (status === CASE_STATUS.ARRIVED) return 'badge-pending'
  return 'badge-need'
}

function flash(result: ActionResult, appId?: string) {
  notice.value = result.message
  noticeOk.value = result.ok
  if (appId) {
    cardMessage.value[appId] = result.message
    cardMessageOk.value[appId] = result.ok
  }
}

function onRefresh() {
  // 共享状态在动作后已即时更新；这里重新从 localStorage 读取，兼容外部写入
  refreshAttribution()
  notice.value = '待办已刷新'
  noticeOk.value = true
}

function doAccept(app: CorrectionApplication) {
  flash(acceptApplication(app.id), app.id)
}

function doConfirm(app: CorrectionApplication) {
  const result = confirmApplication(app.id)
  flash(result, app.id)
  if (result.ok && result.receiptId) {
    // 回执组件随状态响应刷新；稍后可由用户点击「查看确认回执」定位
  }
}

function doReject(app: CorrectionApplication) {
  flash(rejectApplication(app.id), app.id)
}

function attachMatchingLedger(app: CorrectionApplication) {
  const refs = ledgerCredentials()
    .filter((cred) => credentialMatchesTower(cred, app.targetTower))
    .map((cred) => ({ type: 'ledger' as const, photoId: Number(cred.id.replace('photo:', '')) || 0 }))
  if (!refs.length) {
    flash({ ok: false, message: `照片台账中暂无带 ${app.targetTower} 塔号的照片凭据，请上传附件或登记凭据` }, app.id)
    return
  }
  flash(supplementEvidence(app.id, refs), app.id)
}

function onSupplementFile(app: CorrectionApplication, event: Event) {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  if (!files.length) return
  const refs = files.map((file) => ({
    type: 'new' as const,
    label: file.name,
    tower: (file.name.match(/[Tt]\s*-?\s*0*(\d{1,4})/) ? `T-${Number(file.name.match(/[Tt]\s*-?\s*0*(\d{1,4})/)![1])}` : ''),
    source: 'attachment' as const,
    fileName: file.name,
  }))
  const result = supplementEvidence(app.id, refs)
  flash(result, app.id)
  input.value = ''
}

function doStartCase(app: CorrectionApplication) {
  const result = openPatrolCase(app.id)
  flash(result, app.id)
  if (result.ok && result.caseId) {
    void router.push(`/patrol/${result.caseId}`)
  }
}

function doArrival(patrolCase: PatrolCase) {
  flash(registerArrival(patrolCase.id), patrolCase.id)
}

function doSupplementDelivery(patrolCase: PatrolCase) {
  flash(supplementDeliveryCredential(patrolCase.id), patrolCase.id)
}

function jumpToReceipt(receiptId: string) {
  receiptQueryRef.value?.showReceipt(receiptId)
  document.querySelector('[data-testid="receipt-query-panel"]')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}
</script>

<style scoped>
.attr-desk {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.desk-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
  flex-wrap: wrap;
}
.desk-head h3 {
  margin: 0 0 4px;
  font-size: 18px;
  color: #163e32;
}
.desk-head .page-desc {
  margin: 0;
  max-width: 760px;
}
.desk-notice {
  display: flex;
  align-items: center;
  gap: 8px;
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
.notice-close {
  margin-left: auto;
  border: none;
  background: none;
  font-size: 16px;
  cursor: pointer;
  color: inherit;
}
.tab-bar {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.tab-btn {
  border: 1px solid var(--border);
  background: #fff;
  border-radius: 999px;
  padding: 7px 14px;
  font-size: 13px;
  cursor: pointer;
  color: #344e40;
  min-height: 38px;
}
.tab-btn.active {
  background: #175849;
  border-color: #175849;
  color: #fff;
  font-weight: 700;
}
.tab-count {
  display: inline-block;
  margin-left: 6px;
  background: rgb(0 0 0 / 8%);
  border-radius: 999px;
  padding: 0 8px;
  font-size: 12px;
  line-height: 18px;
}
.tab-btn.active .tab-count {
  background: rgb(255 255 255 / 22%);
}
.app-list,
.case-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.app-card,
.case-card {
  background: #fff;
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 12px 14px;
}
.app-card[data-status='待补材料'] {
  border-left: 4px solid #d9931f;
}
.app-card[data-status='待确认'] {
  border-left: 4px solid #1f6feb;
}
.app-card[data-status='已确认'] {
  border-left: 4px solid #22c55e;
}
.app-card[data-status='已拒绝'] {
  border-left: 4px solid #dc2626;
  opacity: 0.92;
}
.app-card-head,
.case-head {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.app-id-line {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.app-code,
.case-code {
  font-family: 'IBM Plex Mono', monospace;
  font-weight: 700;
  font-size: 13px;
  color: #163e32;
}
.app-photo-link {
  font-size: 13px;
  color: var(--brand);
  text-decoration: none;
  font-weight: 600;
}
.status-badge {
  margin-left: auto;
  border-radius: 999px;
  padding: 3px 12px;
  font-size: 12px;
  font-weight: 700;
  white-space: nowrap;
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
.badge-rejected {
  background: #fde4e2;
  color: #b42318;
}
.attr-flow {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin: 10px 0 6px;
  font-size: 13px;
}
.tower-chip {
  border-radius: 6px;
  padding: 4px 10px;
  font-weight: 700;
  font-size: 13px;
  border: 1px solid;
}
.tower-chip.current {
  background: #f1f5f9;
  border-color: #cbd5e1;
  color: #334155;
}
.tower-chip.to {
  background: #e7f3ec;
  border-color: #b9d8c6;
  color: #1d5c43;
}
.flow-arrow {
  color: var(--muted);
  font-weight: 700;
}
.applicant-tag,
.case-from {
  color: var(--muted);
  font-size: 12px;
}
.evidence-line {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  font-size: 12px;
  margin: 4px 0;
}
.evidence-label {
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
.cred-missing {
  color: #9a6208;
  font-weight: 600;
}
.app-reason {
  margin: 6px 0;
  font-size: 13px;
  color: #334155;
}
.reject-reason {
  margin: 4px 0;
  font-size: 12px;
  color: #b42318;
}
.app-meta-line {
  margin: 4px 0;
  font-size: 12px;
  color: var(--muted);
}
.receipt-jump {
  font-size: 12px;
}
.app-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  align-items: center;
  margin-top: 10px;
}
.btn.small {
  min-height: 36px;
  padding: 5px 12px;
  font-size: 13px;
}
.btn.danger {
  color: #b42318;
  border-color: #f3b8b2;
  background: #fff;
}
.router-btn {
  display: inline-flex;
  align-items: center;
  text-decoration: none;
}
.file-btn {
  position: relative;
  overflow: hidden;
  cursor: pointer;
}
.file-input {
  position: absolute;
  inset: 0;
  opacity: 0;
  cursor: pointer;
}
.card-message {
  margin: 8px 0 0;
  font-size: 12px;
  line-height: 1.5;
}
.msg-ok {
  color: #15803d;
}
.msg-err {
  color: #b42318;
}
.event-details {
  margin-top: 8px;
  font-size: 12px;
}
.event-details summary {
  cursor: pointer;
  color: var(--muted);
}
.event-list {
  margin: 6px 0 0;
  padding-left: 18px;
  display: flex;
  flex-direction: column;
  gap: 3px;
  color: #475569;
}
.event-list time {
  color: var(--muted);
  margin-right: 6px;
  font-family: 'IBM Plex Mono', monospace;
}
.cases-block h4 {
  margin: 6px 0 8px;
  font-size: 15px;
  color: #163e32;
}
.case-card[data-status='已交付'] {
  border-left: 4px solid #22c55e;
}
.case-card[data-status='已到场'] {
  border-left: 4px solid #1f6feb;
}
.case-card[data-status='已接件'] {
  border-left: 4px solid #d9931f;
}
.case-initiating,
.case-refs,
.case-arrival,
.case-delivery {
  margin: 6px 0;
  font-size: 13px;
  line-height: 1.6;
}
.cred-tower-tag {
  background: #e7f3ec;
  border-radius: 4px;
  padding: 1px 8px;
  font-weight: 700;
  color: #1d5c43;
  margin-left: 4px;
}
.cred-id {
  color: var(--muted);
  font-size: 12px;
}
.ref-photo-chip {
  display: inline-block;
  background: #f1f5f9;
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 1px 8px;
  font-size: 12px;
  margin: 2px 4px 2px 0;
}
.case-arrival {
  color: #15803d;
  font-weight: 600;
}
.case-arrival.pending {
  color: #9a6208;
}
.case-delivery {
  color: #1d5c43;
}
.empty-state {
  text-align: center;
  color: var(--muted);
  padding: 18px;
  font-size: 13px;
  background: #fff;
  border: 1px dashed var(--border);
  border-radius: 10px;
}
@media (max-width: 720px) {
  .status-badge {
    margin-left: 0;
  }
  .app-actions .btn {
    flex: 0 0 auto;
  }
}
</style>
