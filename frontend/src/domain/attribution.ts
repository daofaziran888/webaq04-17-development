/**
 * 杆塔归属更正 — 领域模型与纯规则
 *
 * 业务链路：
 *   现场照片(P-014 现归属 T-9)
 *     └─ 提交归属更正申请（目标塔 T-12 / T-15 …，附带塔号的现场凭据）
 *          └─ 生成杆塔记录工作台的「核查待办」
 *               ├─ 缺少与目标塔号一致的现场凭据 → 待补材料（不可受理 / 不可确认 / 不可接办）
 *               └─ 凭据齐备 → 待确认
 *                    ├─ 杆塔责任人确认 → 照片现归属更正 + 确认回执（旧回执冻结当时引用照片）
 *                    └─ 拒绝 → 已拒绝（可查询）
 *   已确认申请 → 巡线员首次接件（同一申请/塔号只生成同一笔接件，冻结启动凭据）
 *     → 杆塔端登记到场（即时落盘）→ 重新打开原接件 → 交付核查 → 巡线核查回执
 *   杆塔工作台可依据已生效的到场记录补齐交付凭据。
 */

import type { EntryRow } from '@/data/types'

// ------------------------------------------------------------
// 状态常量
// ------------------------------------------------------------

/** 更正申请状态 */
export const APP_STATUS = {
  NEED_EVIDENCE: '待补材料',
  PENDING_CONFIRM: '待确认',
  CONFIRMED: '已确认',
  REJECTED: '已拒绝',
} as const

export type AppStatus = (typeof APP_STATUS)[keyof typeof APP_STATUS]

/** 巡线接件（核查案件）状态 */
export const CASE_STATUS = {
  ACCEPTED: '已接件',
  ARRIVED: '已到场',
  DELIVERED: '已交付',
} as const

export type CaseStatus = (typeof CASE_STATUS)[keyof typeof CASE_STATUS]

/** 凭据来源 */
export type CredentialSource = 'ledger-photo' | 'attachment' | 'manual' | 'arrival' | 'delivery'

export interface FieldCredential {
  /** 全局唯一凭据 id；台账照片派生凭据固定为 `photo:<rowId>` */
  id: string
  /** 凭据名称（界面展示用，如「T-12 塔号牌现场照片」） */
  label: string
  /** 规范化塔号，如 T-12；无法识别时为空字符串 */
  tower: string
  /** 原始塔号文本 */
  towerRaw?: string
  source: CredentialSource
  /** 关联的台账照片编号（若来自照片台账） */
  photoNo?: string
  /** 附件文件名（若来自上传附件） */
  fileName?: string
  note?: string
  createdAt: string
}

export interface PhotoSnapshot {
  photoNo: string
  subject: string
  tower: string
  status: string
}

export interface AppEvent {
  at: string
  type: string
  message: string
}

export interface CorrectionApplication {
  id: string
  /** 申请编号，如 ZG-20261210-0001 */
  code: string
  /** 被更正的照片编号，如 P-014 */
  photoNo: string
  /** 照片台账行 id（若能解析） */
  photoRowId?: number
  /** 提交时的现归属塔号快照，如 T-9 */
  currentTower: string
  /** 申请归属（目标塔号），如 T-12 */
  targetTower: string
  /** 经办人 */
  applicant: string
  reason: string
  status: AppStatus
  /** 已挂接的现场凭据 id 列表 */
  evidenceIds: string[]
  /** 使申请具备确认条件的主凭据 id（带目标塔号） */
  primaryEvidenceId?: string
  /** 杆塔工作台是否已受理 */
  accepted: boolean
  acceptedAt?: string
  acceptedBy?: string
  /** 杆塔责任人确认信息 */
  confirmedAt?: string
  confirmedBy?: string
  /** 拒绝原因 */
  rejectReason?: string
  /** 归属确认回执 id */
  receiptId?: string
  /** 关联的巡线接件 id */
  caseId?: string
  createdAt: string
  updatedAt: string
  events: AppEvent[]
}

export interface ArrivalRecord {
  at: string
  by: string
  /** 登记渠道：杆塔端登记 */
  channel: '杆塔端登记'
  note?: string
}

export interface DeliveryRecord {
  at: string
  by: string
  result: string
  /** 交付凭据 id（可由杆塔工作台按到场记录补齐） */
  credentialId?: string
  credentialLabel?: string
}

export interface PatrolCase {
  id: string
  /** 接件编号，如 JJ-T12-0001 */
  code: string
  applicationId: string
  photoNo: string
  /** 接件时冻结的塔号（申请归属），如 T-12 */
  tower: string
  /** 更正前塔号，如 T-9 */
  fromTower: string
  status: CaseStatus
  handler: string
  /** 启动接件的现场凭据（冻结快照，后续 T-15 新材料不得改变） */
  initiatingCredentialId: string
  initiatingCredentialLabel: string
  initiatingCredentialTower: string
  /** 接件时冻结的相关照片引用 */
  referencedPhotos: PhotoSnapshot[]
  arrival?: ArrivalRecord
  delivery?: DeliveryRecord
  /** 补齐的交付凭据 id */
  deliveryCredentialId?: string
  receiptId?: string
  createdAt: string
  updatedAt: string
  events: AppEvent[]
}

export interface VerificationReceipt {
  id: string
  code: string
  /** 回执类型：归属确认回执 / 巡线核查回执 / 历史核查回执 */
  kind: '归属确认回执' | '巡线核查回执' | '历史核查回执'
  tower: string
  applicationId?: string
  caseId?: string
  photoNo?: string
  /** 回执出具时引用的照片快照（不可变） */
  referencedPhotos: PhotoSnapshot[]
  /** 凭据快照 */
  evidence: Pick<FieldCredential, 'id' | 'label' | 'tower'>[]
  handler?: string
  confirmer?: string
  result?: string
  createdAt: string
  note?: string
}

export interface AttributionState {
  version: 1
  seq: number
  applications: CorrectionApplication[]
  cases: PatrolCase[]
  /** 手工登记 / 附件凭据（台账照片派生凭据不落盘，实时计算） */
  credentials: FieldCredential[]
  receipts: VerificationReceipt[]
  /** 历史 T-9 已办回执是否已补建 */
  bootstrappedHistory: boolean
  /** 当前工作台角色（仅用于展示，不替代凭据硬规则） */
  currentRole: string
}

// ------------------------------------------------------------
// 塔号规范化与凭据匹配（纯函数）
// ------------------------------------------------------------

/**
 * 把各种写法的塔号规范化为 `T-<数字>`：
 * `T9` / `t-9` / `T 09` / `塔号T12` / `T-12塔号牌` → `T-9` / `T-12`。
 * 提取不到数字时返回去空格大写的原文。
 */
export function normalizeTower(raw: unknown): string {
  if (raw === null || raw === undefined) return ''
  const text = String(raw).trim()
  if (!text) return ''
  const match = text.match(/[Tt]\s*-?\s*0*(\d{1,4})/)
  if (match) return `T-${Number(match[1])}`
  const chinese = text.match(/(\d{1,4})\s*号?塔/)
  if (chinese) return `T-${Number(chinese[1])}`
  return text.toUpperCase().replace(/\s+/g, '')
}

/** 匹配键：T12（去掉连字符），用于比较 */
export function towerKey(tower: unknown): string {
  return normalizeTower(tower).replace(/[^A-Z0-9]/g, '')
}

/** 文本中是否携带指定塔号（按规范化键比较） */
export function textMentionsTower(text: unknown, tower: string): boolean {
  const key = towerKey(tower)
  if (!key) return false
  return towerKey(text) === key || String(text ?? '').toUpperCase().includes(normalizeTower(tower))
}

/** 凭据是否为目标塔号的现场凭据（塔号一致即视为带塔号凭据） */
export function credentialMatchesTower(cred: Pick<FieldCredential, 'tower' | 'label' | 'fileName' | 'photoNo'>, tower: string): boolean {
  const key = towerKey(tower)
  if (!key) return false
  if (towerKey(cred.tower) === key) return true
  const haystack = `${cred.label ?? ''} ${cred.fileName ?? ''} ${cred.photoNo ?? ''}`
  return textMentionsTower(haystack, tower)
}

/** 从照片台账行派生现场凭据候选（照片本身即现场凭据，塔号取自杆塔编号/文本） */
export function deriveLedgerCredentials(photos: EntryRow[]): FieldCredential[] {
  return photos.map((row) => {
    const photoNo = String(row['照片编号'] ?? `row-${row.id}`)
    const subject = String(row['拍摄对象'] ?? '')
    const towerRaw = String(row['杆塔编号'] ?? '')
    const tower = normalizeTower(towerRaw) || normalizeTower(`${photoNo} ${subject} ${row['附注'] ?? ''}`)
    return {
      id: `photo:${Number(row.id) || photoNo}`,
      label: `${photoNo}${subject ? ` · ${subject}` : ''}`,
      tower,
      towerRaw: towerRaw || undefined,
      source: 'ledger-photo' as const,
      photoNo,
      note: String(row['附注'] ?? '') || undefined,
      createdAt: '',
    }
  })
}

/** 由照片行构造不可变快照 */
export function snapshotPhoto(row: EntryRow): PhotoSnapshot {
  return {
    photoNo: String(row['照片编号'] ?? `row-${row.id}`),
    subject: String(row['拍摄对象'] ?? ''),
    tower: String(row['杆塔编号'] ?? ''),
    status: String(row.status ?? ''),
  }
}

export function snapshotPhotos(photos: EntryRow[], photoNos?: string[]): PhotoSnapshot[] {
  const wanted = photoNos ? new Set(photoNos.map((n) => String(n).trim())) : null
  return photos
    .filter((row) => !wanted || wanted.has(String(row['照片编号'] ?? '')))
    .map(snapshotPhoto)
}

// ------------------------------------------------------------
// 申请规则
// ------------------------------------------------------------

/** 解析申请挂接的全部凭据（手工/附件落盘凭据 + 台账照片派生凭据） */
export function resolveEvidence(
  app: CorrectionApplication,
  state: AttributionState,
  ledgerCredentials: FieldCredential[],
): FieldCredential[] {
  const all = new Map<string, FieldCredential>()
  for (const cred of ledgerCredentials) all.set(cred.id, cred)
  for (const cred of state.credentials) all.set(cred.id, cred)
  return app.evidenceIds.map((id) => all.get(id)).filter((c): c is FieldCredential => !!c)
}

/** 找出申请上与目标塔号一致的凭据 */
export function matchingEvidence(
  app: CorrectionApplication,
  state: AttributionState,
  ledgerCredentials: FieldCredential[],
): FieldCredential[] {
  return resolveEvidence(app, state, ledgerCredentials).filter((cred) =>
    credentialMatchesTower(cred, app.targetTower),
  )
}

/** 申请是否具备「带目标塔号现场凭据」——确认/受理/接办的硬门槛 */
export function hasTargetEvidence(
  app: CorrectionApplication,
  state: AttributionState,
  ledgerCredentials: FieldCredential[],
): boolean {
  return matchingEvidence(app, state, ledgerCredentials).length > 0
}

/**
 * 提交/补材料后重算申请状态：
 * 有匹配凭据 → 待确认（核查待办可受理、责任人可确认）；否则 → 待补材料。
 * 已确认 / 已拒绝为终态，不被重算覆盖。
 */
export function recomputeAppStatus(
  app: CorrectionApplication,
  state: AttributionState,
  ledgerCredentials: FieldCredential[],
): AppStatus {
  if (app.status === APP_STATUS.CONFIRMED || app.status === APP_STATUS.REJECTED) return app.status
  return hasTargetEvidence(app, state, ledgerCredentials) ? APP_STATUS.PENDING_CONFIRM : APP_STATUS.NEED_EVIDENCE
}

/** 申请在某照片下的活跃（未终结）版本 */
export function activeAppsForPhoto(state: AttributionState, photoNo: string): CorrectionApplication[] {
  return state.applications
    .filter((app) => app.photoNo === photoNo)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
}

/** 同一申请/同一目标塔的接件单例查找键 */
export function caseSingletonKey(app: CorrectionApplication): string {
  return `${app.id}@${normalizeTower(app.targetTower)}`
}

/** 状态过滤分桶（界面 Tab 与查询共用；key 为短标签，查询时映射到状态） */
export const APP_FILTER_BUCKETS = [
  { key: 'all', label: '全部' },
  { key: '待补', label: '待补' },
  { key: '核查待办', label: '核查待办' },
  { key: '已办', label: '已办' },
  { key: '已拒', label: '已拒' },
] as const

export type AppFilterKey = (typeof APP_FILTER_BUCKETS)[number]['key']

/** 分桶 key → 申请状态；'all' 与未知值返回 undefined（不过滤） */
export function filterKeyToStatus(key: string): AppStatus | undefined {
  if (key === '待补') return APP_STATUS.NEED_EVIDENCE
  if (key === '核查待办') return APP_STATUS.PENDING_CONFIRM
  if (key === '已办') return APP_STATUS.CONFIRMED
  if (key === '已拒') return APP_STATUS.REJECTED
  if (key === APP_STATUS.NEED_EVIDENCE || key === APP_STATUS.PENDING_CONFIRM || key === APP_STATUS.CONFIRMED || key === APP_STATUS.REJECTED) {
    return key
  }
  return undefined
}

export function appMatchesFilter(app: CorrectionApplication, filter: string): boolean {
  if (filter === 'all' || !filter) return true
  const status = filterKeyToStatus(filter)
  if (status) return app.status === status
  return app.status === filter
}

/** 生成业务编号 */
export function nextCode(prefix: string, seq: number, at: Date = new Date()): string {
  const y = at.getFullYear()
  const m = String(at.getMonth() + 1).padStart(2, '0')
  const d = String(at.getDate()).padStart(2, '0')
  return `${prefix}-${y}${m}${d}-${String(seq).padStart(4, '0')}`
}

export function nowIso(): string {
  return new Date().toISOString()
}

/** 便于界面展示的本地时间（YYYY-MM-DD HH:mm:ss） */
export function formatTime(iso: string | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}
