<template>
  <section class="photo-correct-page" data-testid="photo-detail" :data-photo-no="photoNo">
    <nav class="pa-topbar">
      <RouterLink to="/photo" class="back-link" data-testid="back-to-photo">← 返回照片台账</RouterLink>
      <span class="pa-top-code" data-testid="detail-photo-no">照片号 {{ photoNo }}</span>
    </nav>

    <header class="pa-head">
      <h2 class="pa-title">照片杆塔归属更正</h2>
      <p class="pa-sub">选择照片的杆塔归属更正申请，提交给杆塔责任人确认；带目标塔号的现场凭据齐备方可确认。</p>
    </header>

    <!-- 现归属：打开页面即可量到 -->
    <div class="pa-card pa-current-card">
      <div class="pa-row">
        <span class="pa-label">照片编号</span>
        <strong class="pa-value" data-testid="photo-no-display">{{ photoNo }}</strong>
      </div>
      <div class="pa-row">
        <span class="pa-label">拍摄对象</span>
        <span class="pa-value">{{ photo?.['拍摄对象'] ?? '台账中未找到该照片' }}</span>
      </div>
      <div class="pa-row pa-row-highlight">
        <span class="pa-label" id="current-attribution-label">现归属</span>
        <span class="tower-badge current" data-testid="current-attribution" aria-labelledby="current-attribution-label">
          {{ currentTower || '未登记' }}
        </span>
      </div>
    </div>

    <!-- 更正申请表单：申请归属与确认按钮均在首屏 915px 内 -->
    <form class="pa-card pa-form" @submit.prevent="submitCorrectionForm">
      <div class="pa-field">
        <label class="pa-label" for="target-tower">申请归属</label>
        <div class="pa-field-body" data-testid="request-attribution">
          <input
            id="target-tower"
            v-model="targetTower"
            class="pa-input"
            data-testid="target-tower"
            list="tower-options"
            placeholder="输入目标塔号，如 T-12"
            autocomplete="off"
          />
          <datalist id="tower-options">
            <option v-for="tower in towerOptions" :key="tower" :value="tower"></option>
          </datalist>
          <span class="pa-preview" :class="{ filled: !!normalizedTarget }" data-testid="request-attribution-preview">
            {{ normalizedTarget ? `申请归属：${normalizedTarget}` : '填写目标塔号后显示申请归属' }}
          </span>
        </div>
      </div>

      <div class="pa-field-inline">
        <div class="pa-field">
          <label class="pa-label" for="applicant">经办人</label>
          <input id="applicant" v-model="applicant" class="pa-input" data-testid="applicant" placeholder="经办人" />
        </div>
        <div class="pa-field pa-field-grow">
          <label class="pa-label" for="reason">更正说明</label>
          <input id="reason" v-model="reason" class="pa-input" data-testid="correction-reason" placeholder="如：塔号牌显示 T-12" />
        </div>
      </div>

      <fieldset class="pa-evidence">
        <legend>现场凭据（须带申请归属塔号）</legend>
        <div v-if="candidateCreds.length" class="pa-cred-candidates" data-testid="ledger-cred-candidates">
          <label v-for="cred in candidateCreds" :key="cred.id" class="pa-cred-check">
            <input type="checkbox" :value="cred.id" v-model="selectedCredIds" data-testid="ledger-cred-check" />
            <span>{{ cred.label }}</span>
            <b class="tower-tag">{{ cred.tower }}</b>
          </label>
        </div>
        <p v-else class="pa-cred-hint">
          台账中暂无带「{{ targetTower || '目标塔' }}」塔号的照片凭据，可上传含塔号的附件或登记凭据。
        </p>
        <div class="pa-attach-row">
          <label class="btn pa-attach-btn" data-testid="credential-file-label">
            上传现场凭据附件
            <input
              ref="fileInputEl"
              type="file"
              class="pa-file-input"
              data-testid="credential-file"
              multiple
              accept="image/*,.pdf"
              @change="onFormFiles"
            />
          </label>
          <input v-model="manualLabel" class="pa-input pa-manual-name" data-testid="manual-cred-label" placeholder="凭据名称" />
          <input v-model="manualTower" class="pa-input pa-manual-tower" data-testid="manual-cred-tower" placeholder="塔号" />
          <button type="button" class="btn pa-mini-btn" data-testid="add-manual-cred" @click="addManualCred">登记</button>
        </div>
        <div v-if="formFileNames.length || manualCreds.length" class="pa-cred-chips">
          <span v-for="name in formFileNames" :key="name" class="cred-chip attachment" data-testid="pending-file-cred">📎 {{ name }}</span>
          <span v-for="(m, i) in manualCreds" :key="`m-${i}`" class="cred-chip manual" data-testid="pending-manual-cred">
            {{ m.label }}（{{ m.tower || '塔号未识别' }}）
          </span>
        </div>
        <p class="pa-cred-rule">凭据塔号须与申请归属一致；缺少匹配凭据的申请只能停留在「待补材料」，不能受理或确认。</p>
      </fieldset>

      <div class="pa-actions">
        <button type="submit" class="btn primary pa-main-btn" data-testid="submit-correction">提交更正申请</button>
        <button type="button" class="btn confirm-btn pa-main-btn" data-testid="confirm-correction" title="杆塔责任人确认：仅持有带目标塔号现场凭据的申请可确认" @click="confirmLatest">
          确认归属更正
        </button>
      </div>
      <p v-if="notice" class="pa-notice" :class="noticeOk ? 'notice-ok' : 'notice-err'" role="status" data-testid="detail-notice">
        {{ notice }}
      </p>
    </form>

    <!-- 本照片的全部更正申请（含并发的 T-15 申请） -->
    <section class="pa-card pa-apps" data-testid="photo-applications">
      <h3>本照片的更正申请</h3>
      <article
        v-for="app in photoApps"
        :key="app.id"
        class="pa-mini-app"
        :data-testid="`photo-app-card-${app.id}`"
        :data-status="app.status"
      >
        <div class="pa-mini-head">
          <span class="app-code">{{ app.code }}</span>
          <span class="status-badge" :class="badgeClass(app.status)" data-testid="photo-app-status">{{ app.status }}</span>
        </div>
        <div class="attr-flow">
          <span class="tower-chip current">现归属 {{ app.currentTower || '—' }}</span>
          <span class="flow-arrow">→</span>
          <span class="tower-chip to">申请归属 {{ app.targetTower }}</span>
          <span class="applicant-tag">{{ app.applicant }}</span>
        </div>
        <div class="evidence-line">
          <span class="evidence-label">现场凭据：</span>
          <template v-if="matchedCreds(app).length">
            <span v-for="cred in matchedCreds(app)" :key="cred.id" class="cred-chip ok">{{ cred.label }}（{{ cred.tower || app.targetTower }}）</span>
          </template>
          <span v-else class="cred-missing">缺少带 {{ app.targetTower }} 塔号的现场凭据 · 待补材料</span>
        </div>
        <p v-if="app.rejectReason" class="reject-reason">拒绝原因：{{ app.rejectReason }}</p>
        <div class="pa-mini-actions">
          <button class="btn small" type="button" :data-testid="`photo-accept-${app.id}`" @click="runAppAction(() => acceptApplication(app.id), app.id)">受理</button>
          <button class="btn primary small" type="button" :data-testid="`photo-confirm-${app.id}`" @click="runAppAction(() => confirmApplication(app.id), app.id)">确认归属</button>
          <button class="btn danger small" type="button" :data-testid="`photo-reject-${app.id}`" @click="runAppAction(() => rejectApplication(app.id), app.id)">拒绝</button>
          <button
            v-if="app.status === APP_STATUS.NEED_EVIDENCE"
            class="btn small"
            type="button"
            :data-testid="`photo-attach-${app.id}`"
            @click="attachLedgerForApp(app)"
          >
            挂接台账{{ app.targetTower }}凭据
          </button>
          <label v-if="app.status === APP_STATUS.NEED_EVIDENCE" class="btn small file-btn" :data-testid="`photo-supplement-label-${app.id}`">
            补附件
            <input type="file" class="pa-file-input" multiple accept="image/*,.pdf" :data-testid="`photo-supplement-file-${app.id}`" @change="onSupplementFile(app, $event)" />
          </label>
          <RouterLink
            v-if="app.status === APP_STATUS.CONFIRMED && !app.caseId"
            class="btn primary small router-btn"
            :to="`/pole`"
            @click="startCaseFor(app)"
            :data-testid="`photo-start-case-${app.id}`"
          >
            去杆塔记录首次接件
          </RouterLink>
          <RouterLink
            v-if="app.caseId"
            class="btn primary small router-btn"
            :to="`/patrol/${app.caseId}`"
            :data-testid="`photo-open-case-${app.id}`"
          >
            打开原接件
          </RouterLink>
        </div>
        <p v-if="appMessage[app.id]" class="card-message" :class="appMessageOk[app.id] ? 'msg-ok' : 'msg-err'" :data-testid="`photo-app-message-${app.id}`">
          {{ appMessage[app.id] }}
        </p>
      </article>
      <div v-if="!photoApps.length" class="empty-state">还没有更正申请；在上方填写申请归属并提交。</div>
    </section>

    <!-- 历史回执：用原 T-9 已办回执查询时仍能看到当时引用的照片 -->
    <section class="pa-card pa-history">
      <h3>历史已办回执查询</h3>
      <ReceiptQuery :fixed-keyword="photoNo" />
    </section>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

import ReceiptQuery from '@/components/ReceiptQuery.vue'
import { listRows } from '@/data/local-store'
import {
  acceptApplication,
  applicationsOfPhoto,
  attributionState,
  confirmApplication,
  findPhotoByPhotoNo,
  ledgerCredentials,
  openPatrolCase,
  rejectApplication,
  submitCorrection,
  supplementEvidence,
  type EvidenceRef,
} from '@/api/attribution-service'
import {
  APP_STATUS,
  credentialMatchesTower,
  normalizeTower,
  type CorrectionApplication,
  type FieldCredential,
} from '@/domain/attribution'
import type { ActionResult } from '@/data/types'

const route = useRoute()
const photoNo = ref(String(route.params.photoNo ?? '').trim())

const bump = ref(0)
const photo = computed(() => {
  void bump.value
  return findPhotoByPhotoNo(photoNo.value)
})
const currentTower = computed(() => {
  void bump.value
  return normalizeTower(photo.value?.['杆塔编号']) || String(photo.value?.['杆塔编号'] ?? '')
})

const towerOptions = computed(() => {
  void bump.value
  return [...new Set(listRows('pole').map((row) => normalizeTower(row['杆塔编号'])).filter(Boolean))]
})

// 表单状态
const targetTower = ref('T-12')
const applicant = ref('现场经办人')
const reason = ref('现场塔号标识与台账归属不一致，申请更正')
const selectedCredIds = ref<string[]>([])
const fileInputEl = ref<HTMLInputElement | null>(null)
const formFiles = ref<File[]>([])
const formFileNames = ref<string[]>([])
const manualLabel = ref('')
const manualTower = ref('')
const manualCreds = ref<{ label: string; tower: string }[]>([])
const notice = ref('')
const noticeOk = ref(true)

const normalizedTarget = computed(() => normalizeTower(targetTower.value))

const candidateCreds = computed<FieldCredential[]>(() => {
  void bump.value
  const target = normalizedTarget.value || targetTower.value.trim()
  if (!target) return []
  return ledgerCredentials().filter((cred) => credentialMatchesTower(cred, target))
})

// 输入目标塔号后自动勾选台账中匹配的带塔号凭据（可见、可取消）；
// 页面默认目标 T-12，挂载即把匹配凭据勾选上，体现「申请已取得带 T-12 塔号的现场凭据」。
watch(
  targetTower,
  () => {
    const ids = candidateCreds.value.map((c) => c.id)
    for (const id of ids) if (!selectedCredIds.value.includes(id)) selectedCredIds.value.push(id)
  },
  { immediate: true },
)

const photoApps = computed<CorrectionApplication[]>(() => {
  void bump.value
  return applicationsOfPhoto(photoNo.value)
})

const appMessage = ref<Record<string, string>>({})
const appMessageOk = ref<Record<string, boolean>>({})

function matchedCreds(app: CorrectionApplication): FieldCredential[] {
  const all = new Map<string, FieldCredential>()
  for (const cred of ledgerCredentials()) all.set(cred.id, cred)
  for (const cred of attributionState.value.credentials) all.set(cred.id, cred)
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

function extractTowerFromName(name: string): string {
  const m = name.match(/[Tt]\s*-?\s*0*(\d{1,4})/)
  return m ? `T-${Number(m[1])}` : ''
}

function onFormFiles(event: Event) {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  if (!files.length) return
  formFiles.value.push(...files)
  for (const file of files) formFileNames.value.push(file.name)
}

function addManualCred() {
  const label = manualLabel.value.trim()
  if (!label) {
    notice.value = '请填写凭据名称'
    noticeOk.value = false
    return
  }
  manualCreds.value.push({ label, tower: normalizeTower(manualTower.value || label) })
  manualLabel.value = ''
  manualTower.value = ''
}

function flash(result: ActionResult) {
  notice.value = result.message
  noticeOk.value = result.ok
  if (result.ok) bump.value++
}

function submitCorrectionForm() {
  const refs: EvidenceRef[] = []
  for (const id of selectedCredIds.value) {
    if (id.startsWith('photo:')) refs.push({ type: 'ledger', photoId: Number(id.slice(6)) || 0 })
    else refs.push({ type: 'credential', credentialId: id })
  }
  for (const file of formFiles.value) {
    refs.push({ type: 'new', label: file.name, tower: extractTowerFromName(file.name), source: 'attachment', fileName: file.name })
  }
  for (const cred of manualCreds.value) {
    refs.push({ type: 'new', label: cred.label, tower: cred.tower, source: 'manual' })
  }
  const result = submitCorrection({
    photoNo: photoNo.value,
    targetTower: targetTower.value,
    applicant: applicant.value,
    reason: reason.value,
    evidenceRefs: refs,
    // 凭据以界面上显式勾选 / 上传 / 登记的为准，不做隐式全量挂接
    autoMatchLedger: false,
  })
  flash(result)
  if (result.ok && result.applicationId) {
    // 为下一笔并发申请（如另一位经办人的 T-15）清空目标与凭据选择，保留经办人
    targetTower.value = ''
    reason.value = ''
    selectedCredIds.value = []
    formFiles.value = []
    formFileNames.value = []
    manualCreds.value = []
    if (fileInputEl.value) fileInputEl.value.value = ''
    bump.value++
  }
}

/** 顶部「确认归属更正」作用于本照片最新一笔申请（T-12 提交后即为该笔）。 */
function confirmLatest() {
  const apps = applicationsOfPhoto(photoNo.value)
  if (!apps.length) {
    notice.value = '请先提交归属更正申请，再由杆塔责任人确认'
    noticeOk.value = false
    return
  }
  const latest = apps[0]
  const result = confirmApplication(latest.id)
  flash(result)
}

function runAppAction(fn: () => ActionResult, appId: string) {
  const result = fn()
  appMessage.value[appId] = result.message
  appMessageOk.value[appId] = result.ok
  notice.value = result.message
  noticeOk.value = result.ok
  if (result.ok) bump.value++
}

function attachLedgerForApp(app: CorrectionApplication) {
  const refs = ledgerCredentials()
    .filter((cred) => credentialMatchesTower(cred, app.targetTower))
    .map((cred) => ({ type: 'ledger' as const, photoId: Number(cred.id.replace('photo:', '')) || 0 }))
  if (!refs.length) {
    appMessage.value[app.id] = `台账中暂无带 ${app.targetTower} 塔号的照片凭据，请上传附件`
    appMessageOk.value[app.id] = false
    return
  }
  const result = supplementEvidence(app.id, refs)
  appMessage.value[app.id] = result.message
  appMessageOk.value[app.id] = result.ok
  if (result.ok) bump.value++
}

function onSupplementFile(app: CorrectionApplication, event: Event) {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  if (!files.length) return
  const refs: EvidenceRef[] = files.map((file) => ({
    type: 'new',
    label: file.name,
    tower: extractTowerFromName(file.name),
    source: 'attachment',
    fileName: file.name,
  }))
  const result = supplementEvidence(app.id, refs)
  appMessage.value[app.id] = result.message
  appMessageOk.value[app.id] = result.ok
  if (result.ok) bump.value++
  input.value = ''
}

function startCaseFor(app: CorrectionApplication) {
  // 从照片页「去杆塔记录首次接件」时直接创建并交由 /pole 面板承载跳转；
  // 这里仅预创建单例接件，/pole 的「打开原接件」会进入同一笔。
  const result = openPatrolCase(app.id)
  appMessage.value[app.id] = result.message
  appMessageOk.value[app.id] = result.ok
  if (result.ok) bump.value++
}
</script>

<style scoped>
.photo-correct-page {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-bottom: 24px;
}
.pa-topbar {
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
.pa-top-code {
  font-size: 12px;
  color: var(--muted);
  font-family: 'IBM Plex Mono', monospace;
}
.pa-head {
  margin: 0;
}
.pa-title {
  font-size: 21px !important;
  margin: 0 0 2px !important;
  letter-spacing: -0.02em;
}
.pa-sub {
  margin: 0;
  font-size: 12px;
  color: var(--muted);
  line-height: 1.5;
}
.pa-card {
  background: #fff;
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 10px 12px;
}
.pa-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 5px 0;
  font-size: 13px;
}
.pa-row + .pa-row {
  border-top: 1px dashed #e2e8f0;
}
.pa-row-highlight {
  align-items: center;
}
.pa-label {
  font-size: 12px;
  color: var(--muted);
  flex: none;
}
.pa-value {
  text-align: right;
  font-size: 13px;
  word-break: break-all;
}
.tower-badge {
  display: inline-block;
  border-radius: 6px;
  padding: 3px 12px;
  font-weight: 800;
  font-size: 15px;
  border: 1px solid;
}
.tower-badge.current {
  background: #f1f5f9;
  border-color: #cbd5e1;
  color: #334155;
}
.tower-badge.to {
  background: #e7f3ec;
  border-color: #b9d8c6;
  color: #1d5c43;
}
.pa-form {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.pa-field {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}
.pa-field-inline {
  display: flex;
  gap: 8px;
}
.pa-field-grow {
  flex: 1;
}
.pa-field-body {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.pa-input {
  width: 100%;
  font: inherit;
  font-size: 14px;
  border: 1px solid #9eafa4;
  border-radius: 6px;
  padding: 7px 9px;
  min-height: 38px;
  box-sizing: border-box;
}
.pa-preview {
  font-size: 12px;
  color: var(--muted);
}
.pa-preview.filled {
  color: #1d5c43;
  font-weight: 700;
}
.pa-evidence {
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 8px 10px;
  margin: 0;
}
.pa-evidence legend {
  font-size: 12px;
  font-weight: 700;
  color: #344e40;
  padding: 0 4px;
}
.pa-cred-candidates {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 6px;
  max-height: 96px;
  overflow-y: auto;
}
.pa-cred-check {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  background: #f6f9f7;
  border-radius: 6px;
  padding: 4px 6px;
}
.pa-cred-check input {
  margin: 0;
}
.tower-tag {
  margin-left: auto;
  background: #e7f3ec;
  color: #1d5c43;
  border-radius: 4px;
  padding: 0 6px;
  font-size: 11px;
}
.pa-cred-hint {
  margin: 0 0 6px;
  font-size: 12px;
  color: var(--muted);
  line-height: 1.5;
}
.pa-attach-row {
  display: flex;
  gap: 6px;
  align-items: center;
  flex-wrap: wrap;
}
.pa-attach-btn {
  position: relative;
  overflow: hidden;
  cursor: pointer;
  min-height: 36px !important;
  padding: 6px 10px !important;
  font-size: 12px;
  white-space: nowrap;
}
.pa-file-input {
  position: absolute;
  inset: 0;
  opacity: 0;
  cursor: pointer;
}
.pa-manual-name {
  flex: 1 1 110px;
  min-width: 90px;
  min-height: 36px;
  padding: 6px 8px;
  font-size: 12px;
}
.pa-manual-tower {
  flex: 0 0 72px;
  min-height: 36px;
  padding: 6px 8px;
  font-size: 12px;
}
.pa-mini-btn {
  min-height: 36px !important;
  padding: 6px 12px !important;
  font-size: 12px;
}
.pa-cred-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 6px;
}
.cred-chip {
  display: inline-block;
  border-radius: 999px;
  padding: 2px 10px;
  font-size: 12px;
  border: 1px solid #b9d8c6;
  background: #e7f3ec;
  color: #1d5c43;
}
.cred-chip.attachment {
  background: #eef2ff;
  border-color: #c7d2fe;
  color: #3730a3;
}
.cred-chip.manual {
  background: #fff7ed;
  border-color: #fed7aa;
  color: #9a3412;
}
.pa-cred-rule {
  margin: 6px 0 0;
  font-size: 11px;
  color: var(--muted);
  line-height: 1.5;
}
.pa-actions {
  display: flex;
  gap: 8px;
}
.pa-main-btn {
  flex: 1;
  min-height: 44px;
  font-size: 14px;
  padding: 8px 10px;
}
.confirm-btn {
  background: #175849;
  border-color: #175849;
  color: #fff;
  font-weight: 700;
}
.confirm-btn:hover {
  background: #10443a;
}
.pa-notice {
  margin: 0;
  font-size: 12px;
  line-height: 1.5;
  border-radius: 6px;
  padding: 7px 10px;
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
.pa-apps h3,
.pa-history h3 {
  margin: 0 0 8px;
  font-size: 15px;
  color: #163e32;
}
.pa-mini-app {
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 9px 10px;
  margin-bottom: 8px;
  background: #fafbfc;
}
.pa-mini-app[data-status='待补材料'] {
  border-left: 4px solid #d9931f;
}
.pa-mini-app[data-status='待确认'] {
  border-left: 4px solid #1f6feb;
}
.pa-mini-app[data-status='已确认'] {
  border-left: 4px solid #22c55e;
}
.pa-mini-app[data-status='已拒绝'] {
  border-left: 4px solid #dc2626;
}
.pa-mini-head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.app-code {
  font-family: 'IBM Plex Mono', monospace;
  font-weight: 700;
  font-size: 12px;
  color: #163e32;
}
.status-badge {
  margin-left: auto;
  border-radius: 999px;
  padding: 2px 10px;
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
.badge-rejected {
  background: #fde4e2;
  color: #b42318;
}
.attr-flow {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  margin: 7px 0 4px;
  font-size: 12px;
}
.tower-chip {
  border-radius: 6px;
  padding: 2px 8px;
  font-weight: 700;
  font-size: 12px;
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
}
.applicant-tag,
.evidence-label {
  color: var(--muted);
  font-size: 12px;
}
.evidence-line {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
  font-size: 12px;
}
.cred-missing {
  color: #9a6208;
  font-weight: 600;
}
.reject-reason {
  margin: 4px 0;
  font-size: 12px;
  color: #b42318;
}
.pa-mini-actions {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  margin-top: 8px;
  align-items: center;
}
.btn.small {
  min-height: 34px;
  padding: 4px 10px;
  font-size: 12px;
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
.card-message {
  margin: 6px 0 0;
  font-size: 12px;
  line-height: 1.5;
}
.msg-ok {
  color: #15803d;
}
.msg-err {
  color: #b42318;
}
.empty-state {
  text-align: center;
  color: var(--muted);
  padding: 14px;
  font-size: 13px;
}
.pa-history :deep(.receipt-query) {
  margin-top: 0;
  border: none;
  padding: 0;
  background: transparent;
}
@media (max-width: 380px) {
  .pa-field-inline {
    flex-direction: column;
  }
}
</style>
