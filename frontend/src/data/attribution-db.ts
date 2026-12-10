import type { AttributionState } from '@/domain/attribution'

/**
 * 归属更正工作流的独立持久化键。
 * 与台账条目键 `fiber-patrol-desk:entries` 分开：台账照片/杆塔仍走 local-store，
 * 更正申请、接件、到场、交付、回执保存在这里，刷新 / 关页重开都还在。
 */
export const ATTRIBUTION_STORAGE_KEY = 'fiber-patrol-desk:attribution-v1'

export function emptyAttributionState(): AttributionState {
  return {
    version: 1,
    seq: 0,
    applications: [],
    cases: [],
    credentials: [],
    receipts: [],
    bootstrappedHistory: false,
    currentRole: '杆塔责任人',
  }
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

export function loadAttributionState(): AttributionState {
  const fallback = emptyAttributionState()
  if (typeof window === 'undefined' || !window.localStorage) return fallback
  const raw = window.localStorage.getItem(ATTRIBUTION_STORAGE_KEY)
  if (!raw) {
    window.localStorage.setItem(ATTRIBUTION_STORAGE_KEY, JSON.stringify(fallback))
    return fallback
  }
  try {
    const parsed = JSON.parse(raw) as Partial<AttributionState>
    return {
      ...fallback,
      ...parsed,
      version: 1,
      applications: Array.isArray(parsed.applications) ? parsed.applications : [],
      cases: Array.isArray(parsed.cases) ? parsed.cases : [],
      credentials: Array.isArray(parsed.credentials) ? parsed.credentials : [],
      receipts: Array.isArray(parsed.receipts) ? parsed.receipts : [],
    }
  } catch {
    window.localStorage.setItem(ATTRIBUTION_STORAGE_KEY, JSON.stringify(fallback))
    return fallback
  }
}

export function saveAttributionState(state: AttributionState): void {
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(ATTRIBUTION_STORAGE_KEY, JSON.stringify(clone(state)))
  }
}

export function resetAttributionState(): AttributionState {
  const state = emptyAttributionState()
  saveAttributionState(state)
  return state
}
