import { ref } from 'vue'

import { listRows, saveRows } from '@/data/local-store'
import {
  APP_STATUS,
  CASE_STATUS,
  credentialMatchesTower,
  deriveLedgerCredentials,
  nextCode,
  normalizeTower,
  nowIso,
  recomputeAppStatus,
  resolveEvidence,
  snapshotPhoto,
  towerKey,
  type CorrectionApplication,
  type FieldCredential,
  type PatrolCase,
  type PhotoSnapshot,
  type AttributionState,
  type VerificationReceipt,
} from '@/domain/attribution'
import {
  ATTRIBUTION_STORAGE_KEY,
  loadAttributionState,
  saveAttributionState,
} from '@/data/attribution-db'
import type { ActionResult, EntryRow } from '@/data/types'

/** 界面共享的响应式状态（同页各面板共用；整页刷新后从 localStorage 重新播种）。 */
export const attributionState = ref<AttributionState>(loadAttributionState())

let seqBootstrapped = false

function persist(): AttributionState {
  saveAttributionState(attributionState.value)
  return attributionState.value
}

export function refreshAttribution(): AttributionState {
  attributionState.value = loadAttributionState()
  return attributionState.value
}

/** 台账中的全部现场照片（工作流实时读取，台账新增附件后立即可见）。 */
export function ledgerPhotos(): EntryRow[] {
  return listRows('photo')
}

export function ledgerCredentials(): FieldCredential[] {
  return deriveLedgerCredentials(ledgerPhotos())
}

export function findPhotoByPhotoNo(photoNo: string): EntryRow | undefined {
  const wanted = String(photoNo ?? '').trim()
  if (!wanted) return undefined
  const photos = ledgerPhotos()
  return (
    photos.find((row) => String(row['照片编号'] ?? '').trim() === wanted) ||
    photos.find((row) => String(row['照片编号'] ?? '').trim().toUpperCase() === wanted.toUpperCase()) ||
    photos.find((row) => String(row['照片编号'] ?? '').includes(wanted))
  )
}

export function findPoleByTower(tower: string): EntryRow | undefined {
  const key = towerKey(tower)
  return listRows('pole').find((row) => towerKey(row['杆塔编号']) === key)
}

export function towerOwnerName(tower: string): string {
  const pole = findPoleByTower(tower)
  return String(pole?.['负责人'] ?? '').trim() || '杆塔责任人'
}

function nextSeq(): number {
  const state = attributionState.value
  state.seq += 1
  return state.seq
}

function addEvent(target: { events: { at: string; type: string; message: string }[] }, type: string, message: string) {
  target.events.push({ at: nowIso(), type, message })
}

/**
 * 补建「凭 T-9 完成的历史核查回执」。
 * 场景约定：P-014 更正前现归属 T-9，且已有一笔 T-9 已办核查。
 * 该回执引用的照片在出具时冻结，后续 P-014 改挂 T-12 也不变。
 * 幂等：固定回执 id，重复调用不会产生第二笔。
 */
export function bootstrapLegacyT9Receipt(): VerificationReceipt | undefined {
  const state = attributionState.value
  const LEGACY_ID = 'HZ-T9-LEGACY-0001'
  const existing = state.receipts.find((r) => r.id === LEGACY_ID)
  if (existing) return existing

  const photos = ledgerPhotos()
  const t9Key = towerKey('T-9')
  const t9Photos = photos.filter((row) => towerKey(row['杆塔编号']) === t9Key)
  let snapshots: PhotoSnapshot[] = t9Photos.map(snapshotPhoto)

  const p014 = findPhotoByPhotoNo('P-014')
  if (p014 && !snapshots.some((s) => s.photoNo === 'P-014')) {
    // 若补建时 P-014 已被更正，用申请里冻结的 T-9 快照补齐历史引用
    const prior = state.applications.find((app) => app.photoNo === 'P-014' && towerKey(app.currentTower) === t9Key)
    snapshots.unshift({
      photoNo: 'P-014',
      subject: String(p014['拍摄对象'] ?? prior?.reason ?? ''),
      tower: 'T-9',
      status: String(p014.status ?? '已确认'),
    })
  }
  if (!snapshots.length) return undefined

  snapshots = snapshots.sort((a, b) => (a.photoNo === 'P-014' ? -1 : b.photoNo === 'P-014' ? 1 : a.photoNo < b.photoNo ? -1 : 1))
  const p014Snapshot = snapshots.find((s) => s.photoNo === 'P-014') ?? snapshots[0]
  const receipt: VerificationReceipt = {
    id: LEGACY_ID,
    code: 'HZ-T9-20261209-001',
    kind: '历史核查回执',
    tower: 'T-9',
    photoNo: p014Snapshot.photoNo,
    referencedPhotos: snapshots,
    evidence: snapshots.slice(0, 3).map((s) => ({
      id: `photo:${s.photoNo}`,
      label: `${s.photoNo} · ${s.subject}`,
      tower: 'T-9',
    })),
    handler: '巡线员（T-9 班）',
    result: 'T-9 杆塔现场核查已完成，照片与塔号核对一致',
    createdAt: '2026-12-09T10:20:00+08:00',
    note: '更正前凭 T-9 完成的已办回执，引用照片按当时台账冻结。',
  }
  state.receipts.unshift(receipt)
  state.bootstrappedHistory = true
  persist()
  return receipt
}

/** 首次进入工作流时的初始化（幂等）。 */
export function ensureAttributionReady(): AttributionState {
  if (!seqBootstrapped) {
    seqBootstrapped = true
    refreshAttribution()
  }
  bootstrapLegacyT9Receipt()
  return attributionState.value
}

// ------------------------------------------------------------
// 凭据登记
// ------------------------------------------------------------

export type EvidenceRef =
  | { type: 'ledger'; photoId: number }
  | { type: 'credential'; credentialId: string }
  | { type: 'new'; label: string; tower?: string; source?: FieldCredential['source']; fileName?: string; note?: string }

function resolveEvidenceRefs(refs: EvidenceRef[]): string[] {
  const state = attributionState.value
  const ids: string[] = []
  for (const ref of refs) {
    if (ref.type === 'ledger') {
      ids.push(`photo:${ref.photoId}`)
    } else if (ref.type === 'credential') {
      if (state.credentials.some((c) => c.id === ref.credentialId) || ledgerCredentials().some((c) => c.id === ref.credentialId)) {
        ids.push(ref.credentialId)
      }
    } else {
      const tower = normalizeTower(ref.tower || `${ref.label} ${ref.fileName ?? ''}`)
      const cred: FieldCredential = {
        id: `cred-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
        label: ref.label.trim() || ref.fileName || '现场凭据',
        tower,
        towerRaw: ref.tower || undefined,
        source: ref.source ?? (ref.fileName ? 'attachment' : 'manual'),
        fileName: ref.fileName,
        note: ref.note,
        createdAt: nowIso(),
      }
      state.credentials.push(cred)
      ids.push(cred.id)
    }
  }
  return [...new Set(ids)]
}

export interface SubmitCorrectionInput {
  photoNo: string
  targetTower: string
  applicant?: string
  reason?: string
  evidenceRefs?: EvidenceRef[]
  /** 未显式选择凭据时，自动挂接台账中带目标塔号的照片凭据 */
  autoMatchLedger?: boolean
}

/** 提交一笔杆塔归属更正申请。 */
export function submitCorrection(input: SubmitCorrectionInput): ActionResult & { applicationId?: string } {
  ensureAttributionReady()
  const photoNo = String(input.photoNo ?? '').trim()
  const targetRaw = String(input.targetTower ?? '').trim()
  if (!photoNo) return { ok: false, message: '请输入要更正的照片编号' }
  const photo = findPhotoByPhotoNo(photoNo)
  if (!photo) return { ok: false, message: `照片台账中查不到照片编号 ${photoNo}` }
  if (!targetRaw) return { ok: false, message: '请填写申请归属（目标杆塔编号）' }

  const targetTower = normalizeTower(targetRaw) || targetRaw.toUpperCase()
  const currentTower = normalizeTower(photo['杆塔编号']) || String(photo['杆塔编号'] ?? '').trim()

  // 同一照片 + 同一目标塔的在途申请重复提交时，返回原申请（并发/重复点击保护）。
  const duplicate = attributionState.value.applications.find(
    (app) =>
      app.photoNo === photoNo &&
      towerKey(app.targetTower) === towerKey(targetTower) &&
      app.status !== APP_STATUS.REJECTED,
  )
  if (duplicate) {
    return { ok: true, message: `该归属更正申请已存在（${duplicate.code}），请勿重复提交`, applicationId: duplicate.id }
  }

  const evidenceIds = resolveEvidenceRefs(input.evidenceRefs ?? [])
  if (evidenceIds.length === 0 && input.autoMatchLedger !== false) {
    for (const cred of ledgerCredentials()) {
      if (credentialMatchesTower(cred, targetTower)) evidenceIds.push(cred.id)
    }
  }

  const seq = nextSeq()
  const app: CorrectionApplication = {
    id: `app-${Date.now().toString(36)}-${seq}`,
    code: nextCode('ZG', seq),
    photoNo,
    photoRowId: Number(photo.id) || undefined,
    currentTower,
    targetTower,
    applicant: input.applicant?.trim() || '现场经办人',
    reason: input.reason?.trim() || '现场核对塔号与台账归属不一致，申请更正',
    status: APP_STATUS.NEED_EVIDENCE,
    evidenceIds: [...new Set(evidenceIds)],
    accepted: false,
    createdAt: nowIso(),
    updatedAt: nowIso(),
    events: [],
  }
  addEvent(app, 'submit', `提交归属更正：${app.currentTower || '未登记'} → ${app.targetTower}`)

  const ledgerCreds = ledgerCredentials()
  app.status = recomputeAppStatus(app, attributionState.value, ledgerCreds)
  const matched = resolveEvidence(app, attributionState.value, ledgerCreds).filter((c) =>
    credentialMatchesTower(c, app.targetTower),
  )
  if (matched.length) {
    app.primaryEvidenceId = matched[0].id
    addEvent(app, 'evidence', `已取得带 ${app.targetTower} 塔号的现场凭据：${matched.map((c) => c.label).join('、')}`)
  } else {
    addEvent(app, 'need-evidence', `缺少带 ${app.targetTower} 塔号的现场凭据，转入待补材料`)
  }

  attributionState.value.applications.unshift(app)
  persist()
  const message =
    app.status === APP_STATUS.PENDING_CONFIRM
      ? `更正申请 ${app.code} 已提交并生成杆塔记录核查待办（${app.targetTower} 凭据齐备）`
      : `更正申请 ${app.code} 已提交；缺少带 ${app.targetTower} 塔号的现场凭据，需补材料后才能受理与确认`
  return { ok: true, message, applicationId: app.id }
}

/** 为待补申请补充现场凭据（附件 / 台账照片 / 手工凭据）。 */
export function supplementEvidence(
  applicationId: string,
  refs: EvidenceRef[],
  by = '经办人',
): ActionResult {
  ensureAttributionReady()
  const app = attributionState.value.applications.find((a) => a.id === applicationId)
  if (!app) return { ok: false, message: '找不到对应的归属更正申请' }
  if (app.status === APP_STATUS.CONFIRMED || app.status === APP_STATUS.REJECTED) {
    return { ok: false, message: `申请已${app.status}，不能再补充材料` }
  }
  const newIds = resolveEvidenceRefs(refs)
  const before = new Set(app.evidenceIds)
  app.evidenceIds = [...new Set([...app.evidenceIds, ...newIds])]
  const added = app.evidenceIds.filter((id) => !before.has(id)).length
  app.updatedAt = nowIso()
  addEvent(app, 'supplement', `${by} 补充现场凭据 ${added} 份`)

  const prevStatus = app.status
  app.status = recomputeAppStatus(app, attributionState.value, ledgerCredentials())
  const matched = resolveEvidence(app, attributionState.value, ledgerCredentials()).filter((c) =>
    credentialMatchesTower(c, app.targetTower),
  )
  if (matched.length && !app.primaryEvidenceId) app.primaryEvidenceId = matched[0].id
  if (prevStatus === APP_STATUS.NEED_EVIDENCE && app.status === APP_STATUS.PENDING_CONFIRM) {
    addEvent(app, 'ready', `补材料完成，已具备带 ${app.targetTower} 塔号的凭据，可受理与确认`)
  }
  persist()
  return {
    ok: true,
    message:
      app.status === APP_STATUS.PENDING_CONFIRM
        ? `材料已补齐：${app.targetTower} 申请进入核查待办，可由杆塔责任人确认`
        : `已收到补充材料，但仍缺少带 ${app.targetTower} 塔号的现场凭据`,
  }
}

/** 杆塔工作台受理核查待办（硬门槛：必须有目标塔号凭据）。 */
export function acceptApplication(applicationId: string, by?: string): ActionResult {
  ensureAttributionReady()
  const app = attributionState.value.applications.find((a) => a.id === applicationId)
  if (!app) return { ok: false, message: '找不到对应的归属更正申请' }
  if (app.status === APP_STATUS.REJECTED) return { ok: false, message: '申请已拒绝，不能受理' }
  if (app.status === APP_STATUS.CONFIRMED) {
    return { ok: true, message: `申请 ${app.code} 已确认受理，可直接打开巡线接件` }
  }
  if (!app.primaryEvidenceId) {
    const has = resolveEvidence(app, attributionState.value, ledgerCredentials()).some((c) =>
      credentialMatchesTower(c, app.targetTower),
    )
    if (!has) {
      return { ok: false, message: `${app.targetTower} 申请缺少带 ${app.targetTower} 塔号的现场凭据，暂不可受理，请先补材料` }
    }
  }
  app.accepted = true
  app.acceptedAt = nowIso()
  app.acceptedBy = by?.trim() || towerOwnerName(app.targetTower)
  app.updatedAt = nowIso()
  addEvent(app, 'accept', `杆塔工作台受理核查待办（受理人：${app.acceptedBy}）`)
  persist()
  return { ok: true, message: `申请 ${app.code}（${app.currentTower} → ${app.targetTower}）已受理` }
}

/**
 * 杆塔责任人确认归属更正。
 * 权限硬规则：申请必须具备与申请归属塔号一致的现场凭据；待补材料一律拒绝确认。
 * 确认后：台账照片现归属改为目标塔，并出具不可变确认回执。
 */
export function confirmApplication(applicationId: string, by?: string): ActionResult & { receiptId?: string } {
  ensureAttributionReady()
  const state = attributionState.value
  const app = state.applications.find((a) => a.id === applicationId)
  if (!app) return { ok: false, message: '找不到对应的归属更正申请' }
  if (app.status === APP_STATUS.CONFIRMED) {
    return { ok: true, message: `申请 ${app.code} 已确认，回执 ${app.receiptId ?? ''} 仍可查询`, receiptId: app.receiptId }
  }
  if (app.status === APP_STATUS.REJECTED) return { ok: false, message: '申请已拒绝，不能确认' }

  const ledgerCreds = ledgerCredentials()
  const matched = resolveEvidence(app, state, ledgerCreds).filter((c) =>
    credentialMatchesTower(c, app.targetTower),
  )
  if (!matched.length) {
    return {
      ok: false,
      message: `确认权限仅授予持有带 ${app.targetTower} 塔号现场凭据的申请；当前申请仍为「待补材料」`,
    }
  }

  const confirmer = by?.trim() || towerOwnerName(app.targetTower)
  app.status = APP_STATUS.CONFIRMED
  app.confirmedAt = nowIso()
  app.confirmedBy = confirmer
  app.accepted = true
  app.acceptedAt = app.acceptedAt ?? app.confirmedAt
  app.acceptedBy = app.acceptedBy ?? confirmer
  app.primaryEvidenceId = app.primaryEvidenceId ?? matched[0].id
  app.updatedAt = nowIso()
  addEvent(app, 'confirm', `杆塔责任人 ${confirmer} 确认：${app.photoNo} 现归属 ${app.currentTower} 更正为 ${app.targetTower}`)

  // 1) 更正照片台账中的现归属（旧回执引用的快照不受影响）
  const photos = listRows('photo')
  const idx = photos.findIndex((row) => String(row['照片编号'] ?? '').trim() === app.photoNo || Number(row.id) === Number(app.photoRowId))
  if (idx >= 0) {
    const updated: EntryRow = { ...photos[idx], '杆塔编号': app.targetTower }
    photos[idx] = updated
    saveRows('photo', photos)
  }

  // 2) 出具归属确认回执，冻结本次凭据与照片引用
  const photoRow = findPhotoByPhotoNo(app.photoNo)
  const referenced: PhotoSnapshot[] = []
  if (photoRow) referenced.push(snapshotPhoto({ ...photoRow, '杆塔编号': app.targetTower }))
  for (const cred of matched) {
    if (cred.photoNo && cred.photoNo !== app.photoNo) {
      const row = photos.find((r) => String(r['照片编号'] ?? '') === cred.photoNo)
      if (row && !referenced.some((s) => s.photoNo === cred.photoNo)) referenced.push(snapshotPhoto(row))
    }
  }
  const receiptSeq = nextSeq()
  const receipt: VerificationReceipt = {
    id: `qr-${app.id}`,
    code: nextCode('QR', receiptSeq),
    kind: '归属确认回执',
    tower: app.targetTower,
    applicationId: app.id,
    photoNo: app.photoNo,
    referencedPhotos: referenced,
    evidence: matched.map((c) => ({ id: c.id, label: c.label, tower: c.tower || app.targetTower })),
    confirmer,
    createdAt: app.confirmedAt,
    result: `确认 ${app.photoNo} 杆塔归属由 ${app.currentTower || '未登记'} 更正为 ${app.targetTower}`,
    note: '确认回执兼容后续查证；历史 T-9 回执继续保留当时引用的照片。',
  }
  state.receipts.unshift(receipt)
  app.receiptId = receipt.id

  persist()
  return {
    ok: true,
    message: `已确认 ${app.photoNo} 归属更正为 ${app.targetTower}，确认回执 ${receipt.code} 已生成`,
    receiptId: receipt.id,
  }
}

/** 杆塔责任人拒绝申请（已拒可查）。 */
export function rejectApplication(applicationId: string, reason?: string, by?: string): ActionResult {
  ensureAttributionReady()
  const app = attributionState.value.applications.find((a) => a.id === applicationId)
  if (!app) return { ok: false, message: '找不到对应的归属更正申请' }
  if (app.status === APP_STATUS.CONFIRMED) return { ok: false, message: '已确认的申请不能拒绝' }
  if (app.status === APP_STATUS.REJECTED) return { ok: true, message: `申请 ${app.code} 已是已拒绝状态` }
  const reasonText = reason?.trim() || `现场凭据不足以证明归属应更正为 ${app.targetTower}`
  app.status = APP_STATUS.REJECTED
  app.rejectReason = reasonText
  app.confirmedBy = by?.trim() || towerOwnerName(app.targetTower)
  app.updatedAt = nowIso()
  addEvent(app, 'reject', `${app.confirmedBy} 拒绝：${reasonText}`)
  persist()
  return { ok: true, message: `申请 ${app.code} 已拒绝，可在「已拒」中查询` }
}

// ------------------------------------------------------------
// 巡线接件 / 到场 / 交付
// ------------------------------------------------------------

export function findCaseByApplication(applicationId: string): PatrolCase | undefined {
  return attributionState.value.cases.find((c) => c.applicationId === applicationId)
}

export function getCase(caseId: string): PatrolCase | undefined {
  return attributionState.value.cases.find((c) => c.id === caseId)
}

/**
 * 巡线员从杆塔记录打开（首次）接件。
 * 硬规则：申请必须已由杆塔责任人确认 —— T-15 未确认前不得用于巡线接办。
 * 单例：同一申请重复打开只返回同一笔接件；启动凭据在接件时冻结，
 * 之后台账新增的 T-15 附件等不得改变本笔接件的现场凭据。
 */
export function openPatrolCase(applicationId: string, handler?: string): ActionResult & { caseId?: string } {
  ensureAttributionReady()
  const state = attributionState.value
  const app = state.applications.find((a) => a.id === applicationId)
  if (!app) return { ok: false, message: '找不到对应的归属更正申请' }

  const existing = findCaseByApplication(app.id)
  if (existing) {
    return { ok: true, message: `已存在同一笔 ${existing.tower} 接件 ${existing.code}，继续办理即可`, caseId: existing.id }
  }
  if (app.status !== APP_STATUS.CONFIRMED) {
    return {
      ok: false,
      message:
        app.status === APP_STATUS.NEED_EVIDENCE
          ? `${app.targetTower} 归属申请尚待补材料、未经责任人确认，不得用于巡线接办`
          : `${app.targetTower} 归属申请尚未确认，不能发起巡线接件`,
    }
  }

  const ledgerCreds = ledgerCredentials()
  const matched = resolveEvidence(app, state, ledgerCreds).filter((c) =>
    credentialMatchesTower(c, app.targetTower),
  )
  const initiating = matched[0] ?? resolveEvidence(app, state, ledgerCreds)[0]
  if (!initiating) {
    return { ok: false, message: '该申请缺少启动接件的现场凭据，无法打开接件' }
  }

  // 冻结接件相关照片引用：被更正照片（现已是目标塔）+ 启动凭据对应的台账照片
  const photos = ledgerPhotos()
  const refs: PhotoSnapshot[] = []
  const photoRow = findPhotoByPhotoNo(app.photoNo)
  if (photoRow) refs.push(snapshotPhoto(photoRow))
  if (initiating.photoNo && initiating.photoNo !== app.photoNo) {
    const row = photos.find((r) => String(r['照片编号'] ?? '') === initiating.photoNo)
    if (row) refs.push(snapshotPhoto(row))
  }

  const seq = nextSeq()
  const patrolCase: PatrolCase = {
    id: `case-${app.id}`,
    code: nextCode('JJ', seq),
    applicationId: app.id,
    photoNo: app.photoNo,
    tower: app.targetTower,
    fromTower: app.currentTower || '',
    status: CASE_STATUS.ACCEPTED,
    handler: handler?.trim() || '巡线员',
    initiatingCredentialId: initiating.id,
    initiatingCredentialLabel: initiating.label,
    initiatingCredentialTower: initiating.tower || app.targetTower,
    referencedPhotos: refs,
    createdAt: nowIso(),
    updatedAt: nowIso(),
    events: [],
  }
  addEvent(patrolCase, 'open', `巡线员 ${patrolCase.handler} 首次接件：${app.photoNo} / ${patrolCase.tower}，启动凭据「${initiating.label}」`)
  state.cases.unshift(patrolCase)
  app.caseId = patrolCase.id
  app.updatedAt = nowIso()
  persist()
  return { ok: true, message: `已打开 ${patrolCase.tower} 首次接件 ${patrolCase.code}`, caseId: patrolCase.id }
}

/** 杆塔端登记到场 —— 点击即同步落盘，即使确认结果尚未展示就关页也已生效。 */
export function registerArrival(caseId: string, by?: string, note?: string): ActionResult {
  ensureAttributionReady()
  const patrolCase = getCase(caseId)
  if (!patrolCase) return { ok: false, message: '找不到对应的巡线接件' }
  if (patrolCase.status === CASE_STATUS.DELIVERED) return { ok: true, message: '该接件已交付' }
  if (!patrolCase.arrival) {
    patrolCase.arrival = {
      at: nowIso(),
      by: by?.trim() || patrolCase.handler || '巡线员',
      channel: '杆塔端登记',
      note: note?.trim() || undefined,
    }
    patrolCase.status = CASE_STATUS.ARRIVED
    addEvent(patrolCase, 'arrival', `杆塔端到场登记已生效（${formatLocal(patrolCase.arrival.at)}，登记人 ${patrolCase.arrival.by}）`)
  }
  patrolCase.updatedAt = nowIso()
  persist()
  return { ok: true, message: `到场登记已生效：${patrolCase.tower} 杆塔，${formatLocal(patrolCase.arrival.at)}` }
}

/** 杆塔工作台依据实际生效的到场记录补齐缺的交付凭据。 */
export function supplementDeliveryCredential(caseId: string, by?: string): ActionResult & { credentialId?: string } {
  ensureAttributionReady()
  const patrolCase = getCase(caseId)
  if (!patrolCase) return { ok: false, message: '找不到对应的巡线接件' }
  if (!patrolCase.arrival) return { ok: false, message: '尚无实际生效的到场记录，不能据此补齐交付凭据' }
  if (patrolCase.deliveryCredentialId) {
    return { ok: true, message: '交付凭据已补齐', credentialId: patrolCase.deliveryCredentialId }
  }
  const cred: FieldCredential = {
    id: `cred-arrival-${patrolCase.id}`,
    label: `${patrolCase.tower} 杆塔到场登记凭据（${formatLocal(patrolCase.arrival.at)}）`,
    tower: normalizeTower(patrolCase.tower),
    source: 'arrival',
    note: `依据杆塔端实际生效的到场记录补齐；登记人 ${patrolCase.arrival.by}`,
    createdAt: nowIso(),
  }
  attributionState.value.credentials.push(cred)
  patrolCase.deliveryCredentialId = cred.id
  addEvent(patrolCase, 'supplement-delivery', `杆塔工作台依据到场记录补齐交付凭据：${cred.label}`)
  patrolCase.updatedAt = nowIso()
  persist()
  return { ok: true, message: `已按生效到场记录补齐 ${patrolCase.tower} 交付凭据`, credentialId: cred.id }
}

export interface DeliverCaseInput {
  result?: string
  by?: string
  credentialRef?: EvidenceRef
}

/** 巡线员重新打开原接件后实际交付核查，生成巡线核查回执（已办）。 */
export function deliverCase(caseId: string, input: DeliverCaseInput = {}): ActionResult & { receiptId?: string } {
  ensureAttributionReady()
  const state = attributionState.value
  const patrolCase = getCase(caseId)
  if (!patrolCase) return { ok: false, message: '找不到对应的巡线接件' }
  if (patrolCase.status === CASE_STATUS.DELIVERED && patrolCase.receiptId) {
    return { ok: true, message: `该接件已交付，回执 ${patrolCase.receiptId} 可查询`, receiptId: patrolCase.receiptId }
  }
  if (!patrolCase.arrival) {
    return { ok: false, message: '请先完成杆塔端到场登记，再交付核查' }
  }

  // 可选：交付时附带新的交付凭据（或使用杆塔工作台补齐的凭据）
  let deliveryCred: FieldCredential | undefined
  if (input.credentialRef) {
    const ids = resolveEvidenceRefs([input.credentialRef])
    deliveryCred = state.credentials.find((c) => c.id === ids[0]) ?? ledgerCredentials().find((c) => c.id === ids[0])
  }
  if (!deliveryCred && patrolCase.deliveryCredentialId) {
    deliveryCred = state.credentials.find((c) => c.id === patrolCase.deliveryCredentialId)
  }

  const result = input.result?.trim() || `${patrolCase.tower} 杆塔现场核查完成，塔号标识与现场凭据一致，照片已归档`
  patrolCase.delivery = {
    at: nowIso(),
    by: input.by?.trim() || patrolCase.handler || '巡线员',
    result,
    credentialId: deliveryCred?.id,
    credentialLabel: deliveryCred?.label,
  }
  patrolCase.status = CASE_STATUS.DELIVERED
  patrolCase.updatedAt = nowIso()
  addEvent(patrolCase, 'deliver', `巡线员 ${patrolCase.delivery.by} 实际交付核查：${result}`)

  const receiptSeq = nextSeq()
  const evidenceSnapshot = [
    { id: patrolCase.initiatingCredentialId, label: patrolCase.initiatingCredentialLabel, tower: patrolCase.initiatingCredentialTower },
  ]
  if (deliveryCred) evidenceSnapshot.push({ id: deliveryCred.id, label: deliveryCred.label, tower: deliveryCred.tower || patrolCase.tower })

  const receipt: VerificationReceipt = {
    id: `rcpt-${patrolCase.id}`,
    code: nextCode('HZ', receiptSeq),
    kind: '巡线核查回执',
    tower: patrolCase.tower,
    applicationId: patrolCase.applicationId,
    caseId: patrolCase.id,
    photoNo: patrolCase.photoNo,
    referencedPhotos: patrolCase.referencedPhotos.map((p) => ({ ...p })),
    evidence: evidenceSnapshot,
    handler: patrolCase.delivery.by,
    result,
    createdAt: patrolCase.delivery.at,
    note: '接件与启动凭据在首次接件时冻结；后续到达的 T-15 附件不影响本笔接件。',
  }
  state.receipts.unshift(receipt)
  patrolCase.receiptId = receipt.id

  const app = state.applications.find((a) => a.id === patrolCase.applicationId)
  if (app) app.updatedAt = nowIso()

  persist()
  return { ok: true, message: `${patrolCase.tower} 核查已交付，回执 ${receipt.code} 已生成`, receiptId: receipt.id }
}

// ------------------------------------------------------------
// 查询
// ------------------------------------------------------------

export interface ReceiptQuery {
  q?: string
  kind?: string
}

/** 回执查询：支持回执号 / 塔号（如 T-9）/ 照片号 / 引用照片文本。 */
export function queryReceipts(query: ReceiptQuery = {}): VerificationReceipt[] {
  ensureAttributionReady()
  const q = query.q?.trim().toLowerCase()
  let list = [...attributionState.value.receipts].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
  if (query.kind && query.kind !== 'all') list = list.filter((r) => r.kind === query.kind)
  if (!q) return list
  return list.filter((r) => {
    const haystack = [
      r.id,
      r.code,
      r.kind,
      r.tower,
      r.photoNo ?? '',
      r.handler ?? '',
      r.confirmer ?? '',
      r.result ?? '',
      r.note ?? '',
      ...r.referencedPhotos.flatMap((p) => [p.photoNo, p.subject, p.tower]),
      ...r.evidence.map((e) => `${e.label} ${e.tower}`),
    ]
      .join(' ')
      .toLowerCase()
    return haystack.includes(q) || towerKey(q) && towerKey(r.tower) === towerKey(q)
  })
}

export function applicationsOfPhoto(photoNo: string): CorrectionApplication[] {
  ensureAttributionReady()
  return attributionState.value.applications
    .filter((app) => app.photoNo === String(photoNo).trim())
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
}

function formatLocal(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

// ------------------------------------------------------------
// 浏览器调试 / 外部核查钩子（只读状态 + 全部动作）
// ------------------------------------------------------------

if (typeof window !== 'undefined') {
  const api = {
    storageKey: ATTRIBUTION_STORAGE_KEY,
    getState: () => refreshAttribution(),
    refresh: refreshAttribution,
    submitCorrection,
    supplementEvidence,
    acceptApplication,
    confirmApplication,
    rejectApplication,
    openPatrolCase,
    registerArrival,
    supplementDeliveryCredential,
    deliverCase,
    queryReceipts,
    findPhotoByPhotoNo,
    ledgerCredentials,
  }
  ;(window as unknown as Record<string, unknown>).__FIBER_ATTRIBUTION__ = api
}
