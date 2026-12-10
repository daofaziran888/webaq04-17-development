// @vitest-environment jsdom
/**
 * 杆塔归属更正链路 — 领域规则与本地服务状态机测试
 *
 * 覆盖任务中的关键不变量：
 * - 塔号规范化 / 凭据塔号匹配 / 分桶映射
 * - 无带目标塔号凭据的申请只能「待补材料」，受理/确认/接办均被拦截
 * - 凭据齐备的 T-12 申请可确认，确认后台账现归属更正并出具回执
 * - T-15 未确认不得巡线接办；T-12 接件单例且启动凭据冻结
 * - 到场登记即时落盘；交付生成回执；T-9 历史回执冻结当时引用照片
 * - 已办 / 待补 / 已拒分桶
 */
import { beforeAll, describe, expect, it } from 'vitest'

import * as domain from '@/domain/attribution'
import * as svc from '@/api/attribution-service'

function fixtureEntries() {
  const photos = [
    { id: 2, status: '已确认', pending: false, abnormal: false, 照片编号: 'P-002', 拍摄对象: '2号杆照片', 杆塔编号: 'T-02', 登记编号: 'P-002', 负责人: '甲', 生效版本: 'v1', 附注: '' },
    { id: 9, status: '已确认', pending: false, abnormal: false, 照片编号: 'P-009', 拍摄对象: 'T-9 基础照片', 杆塔编号: 'T-9', 登记编号: 'P-009', 负责人: '甲', 生效版本: 'v1', 附注: '' },
    { id: 12, status: '已确认', pending: false, abnormal: false, 照片编号: 'P-012', 拍摄对象: 'T-12 塔号牌凭据', 杆塔编号: 'T-12', 登记编号: 'P-012', 负责人: '甲', 生效版本: 'v1', 附注: '' },
    { id: 14, status: '已确认', pending: false, abnormal: false, 照片编号: 'P-014', 拍摄对象: '14号杆照片', 杆塔编号: 'T-9', 登记编号: 'P-014', 负责人: '甲', 生效版本: 'v1', 附注: '' },
  ]
  const poles = [
    { id: 1, status: '已确认', pending: false, abnormal: false, 杆塔编号: 'T-9', 杆塔类型: '角钢塔', 经纬坐标: 'x', 登记编号: 'T-9', 负责人: '周建国', 生效版本: 'v1', 附注: '' },
    { id: 2, status: '已确认', pending: false, abnormal: false, 杆塔编号: 'T-12', 杆塔类型: '钢管塔', 经纬坐标: 'y', 登记编号: 'T-12', 负责人: '周建国', 生效版本: 'v1', 附注: '' },
    { id: 3, status: '待确认', pending: true, abnormal: false, 杆塔编号: 'T-15', 杆塔类型: '水泥杆', 经纬坐标: 'z', 登记编号: 'T-15', 负责人: '吴敏', 生效版本: 'v1', 附注: '' },
  ]
  return { photo: photos, pole: poles }
}

beforeAll(() => {
  window.localStorage.clear()
  window.localStorage.setItem('fiber-patrol-desk:entries', JSON.stringify(fixtureEntries()))
})

describe('attribution 纯领域规则', () => {
  it('normalizeTower 兼容多种塔号写法', () => {
    expect(domain.normalizeTower('T9')).toBe('T-9')
    expect(domain.normalizeTower('t-12')).toBe('T-12')
    expect(domain.normalizeTower('T 015')).toBe('T-15')
    expect(domain.normalizeTower('塔号T12塔号牌')).toBe('T-12')
    expect(domain.towerKey('T-12')).toBe(domain.towerKey('t12'))
  })

  it('credentialMatchesTower 按规范化塔号匹配', () => {
    expect(domain.credentialMatchesTower({ tower: 'T12', label: 'x' }, 'T-12')).toBe(true)
    expect(domain.credentialMatchesTower({ tower: '', label: 'T-15-附件.jpg' }, 'T-15')).toBe(true)
    expect(domain.credentialMatchesTower({ tower: 'T-9', label: '' }, 'T-12')).toBe(false)
  })

  it('filterKeyToStatus 映射短标签分桶', () => {
    expect(domain.filterKeyToStatus('待补')).toBe('待补材料')
    expect(domain.filterKeyToStatus('已办')).toBe('已确认')
    expect(domain.filterKeyToStatus('已拒')).toBe('已拒绝')
    expect(domain.filterKeyToStatus('all')).toBeUndefined()
  })
})

describe('归属更正服务状态机（jsdom + localStorage）', () => {
  it('初始化补建 T-9 历史回执并冻结 P-014 的 T-9 引用', () => {
    const receipt = svc.bootstrapLegacyT9Receipt()
    expect(receipt).toBeTruthy()
    expect(receipt?.tower).toBe('T-9')
    const p014 = receipt?.referencedPhotos.find((p) => p.photoNo === 'P-014')
    expect(p014?.tower).toBe('T-9')
    expect(svc.bootstrapLegacyT9Receipt()?.id).toBe(receipt?.id)
  })

  it('T-12 显式挂接台账凭据后可确认；T-15 无凭据停留待补且全链路拦截', () => {
    const r12 = svc.submitCorrection({
      photoNo: 'P-014',
      targetTower: 'T-12',
      applicant: '经办人甲',
      evidenceRefs: [{ type: 'ledger', photoId: 12 }],
      autoMatchLedger: false,
    })
    expect(r12.ok).toBe(true)
    const app12 = svc.attributionState.value.applications.find((a) => a.id === r12.applicationId)!
    expect(app12.status).toBe('待确认')
    expect(app12.primaryEvidenceId).toBe('photo:12')

    const r15 = svc.submitCorrection({
      photoNo: 'P-014',
      targetTower: 'T-15',
      applicant: '经办人乙',
      evidenceRefs: [],
      autoMatchLedger: false,
    })
    expect(r15.ok).toBe(true)
    const app15 = svc.attributionState.value.applications.find((a) => a.id === r15.applicationId)!
    expect(app15.status).toBe('待补材料')

    expect(svc.acceptApplication(app15.id).ok).toBe(false)
    expect(svc.confirmApplication(app15.id).ok).toBe(false)
    expect(svc.openPatrolCase(app15.id).ok).toBe(false)

    expect(svc.acceptApplication(app12.id).ok).toBe(true)
    const confirmed = svc.confirmApplication(app12.id)
    expect(confirmed.ok).toBe(true)
    expect(svc.attributionState.value.applications.find((a) => a.id === app12.id)?.status).toBe('已确认')

    const p014 = svc.ledgerPhotos().find((r) => r['照片编号'] === 'P-014')
    expect(String(p014?.['杆塔编号'])).toBe('T-12')

    const receipt = svc.queryReceipts({ q: app12.id }).find((r) => r.kind === '归属确认回执')
    expect(receipt?.kind).toBe('归属确认回执')
    expect(receipt?.referencedPhotos.some((p) => p.photoNo === 'P-014')).toBe(true)
  })

  it('T-12 接件单例、启动凭据冻结、到场落盘、补齐交付凭据并交付回执', () => {
    const app12 = svc.attributionState.value.applications.find((a) => a.targetTower === 'T-12' && a.photoNo === 'P-014')!
    const opened = svc.openPatrolCase(app12.id, '巡线员小赵')
    expect(opened.ok).toBe(true)
    const caseId = opened.caseId!
    const again = svc.openPatrolCase(app12.id)
    expect(again.caseId).toBe(caseId)
    expect(svc.attributionState.value.cases.filter((c) => c.tower === 'T-12')).toHaveLength(1)

    const c = svc.getCase(caseId)!
    expect(c.initiatingCredentialId).toBe('photo:12')
    expect(c.initiatingCredentialTower).toBe('T-12')

    const arrival = svc.registerArrival(caseId, '巡线员小赵')
    expect(arrival.ok).toBe(true)
    expect(svc.getCase(caseId)?.arrival?.channel).toBe('杆塔端登记')
    const persisted = JSON.parse(window.localStorage.getItem('fiber-patrol-desk:attribution-v1')!)
    expect(persisted.cases[0].arrival.at).toBeTruthy()

    expect(svc.getCase(caseId)?.initiatingCredentialId).toBe('photo:12')

    const sup = svc.supplementDeliveryCredential(caseId)
    expect(sup.ok).toBe(true)
    expect(svc.getCase(caseId)?.deliveryCredentialId).toBe(sup.credentialId)

    const delivered = svc.deliverCase(caseId, { result: 'T-12 核查完成' })
    expect(delivered.ok).toBe(true)
    const done = svc.getCase(caseId)!
    expect(done.status).toBe('已交付')
    expect(done.delivery?.result).toBe('T-12 核查完成')
    const rcpt = svc.queryReceipts({ q: 'T-12' }).find((r) => r.caseId === caseId)
    expect(rcpt?.kind).toBe('巡线核查回执')
    expect(rcpt?.evidence.some((e) => e.id === 'photo:12')).toBe(true)
  })

  it('拒绝申请进入已拒分桶；三桶计数正确', () => {
    const r = svc.submitCorrection({ photoNo: 'P-002', targetTower: 'T-77', evidenceRefs: [], autoMatchLedger: false })
    const app = svc.attributionState.value.applications.find((a) => a.id === r.applicationId)!
    expect(app.status).toBe('待补材料')
    expect(svc.rejectApplication(app.id, '凭据不符').ok).toBe(true)
    const all = svc.attributionState.value.applications
    expect(all.filter((a) => a.status === '已拒绝')).toHaveLength(1)
    expect(all.filter((a) => a.status === '待补材料')).toHaveLength(1)
    expect(all.filter((a) => a.status === '已确认')).toHaveLength(1)
  })
})
