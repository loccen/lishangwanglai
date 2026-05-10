import { pinyin } from 'pinyin-pro'

import type { GiftRecord } from '../types'

export type MatchReason = 'browse' | 'name-exact' | 'name-fuzzy' | 'pinyin' | 'note'

export interface SearchHit {
  record: GiftRecord
  reason: MatchReason
}

const pinyinCache = new Map<string, { full: string; initials: string }>()

function normalizeText(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, '')
}

function getPinyinKeys(name: string): { full: string; initials: string } {
  const cached = pinyinCache.get(name)
  if (cached) {
    return cached
  }
  const parts = pinyin(name, {
    toneType: 'none',
    type: 'array',
  })
    .map((item) => item.toLowerCase())
    .filter(Boolean)
  const keys = {
    full: parts.join(''),
    initials: parts.map((item) => item[0] ?? '').join(''),
  }
  pinyinCache.set(name, keys)
  return keys
}

function compareRecordPosition(left: GiftRecord, right: GiftRecord): number {
  if (left.sourcePage !== right.sourcePage) {
    return left.sourcePage - right.sourcePage
  }
  return left.sourceIndex - right.sourceIndex
}

function compareHitPriority(left: SearchHit, right: SearchHit): number {
  const priority: Record<Exclude<MatchReason, 'browse'>, number> = {
    'name-exact': 0,
    'name-fuzzy': 1,
    pinyin: 2,
    note: 3,
  }
  const leftValue = left.reason === 'browse' ? 99 : priority[left.reason]
  const rightValue = right.reason === 'browse' ? 99 : priority[right.reason]
  if (leftValue !== rightValue) {
    return leftValue - rightValue
  }
  return compareRecordPosition(left.record, right.record)
}

function getMatchReason(record: GiftRecord, query: string): MatchReason | null {
  const normalizedName = normalizeText(record.name)
  if (normalizedName === query) {
    return 'name-exact'
  }
  if (normalizedName.includes(query)) {
    return 'name-fuzzy'
  }

  const { full, initials } = getPinyinKeys(record.name)
  if (
    full === query ||
    initials === query ||
    full.includes(query) ||
    initials.startsWith(query) ||
    initials.includes(query)
  ) {
    return 'pinyin'
  }

  const normalizedNote = normalizeText(record.note)
  if (normalizedNote && normalizedNote.includes(query)) {
    return 'note'
  }

  return null
}

export function searchGiftRecords(
  records: GiftRecord[],
  rawQuery: string,
  onlyPending: boolean,
): SearchHit[] {
  const normalizedQuery = normalizeText(rawQuery)
  const filtered = onlyPending ? records.filter((record) => record.reviewPending) : records

  if (!normalizedQuery) {
    return [...filtered]
      .sort(compareRecordPosition)
      .map((record) => ({ record, reason: 'browse' as const }))
  }

  return filtered
    .map((record) => {
      const reason = getMatchReason(record, normalizedQuery)
      return reason ? ({ record, reason } as SearchHit) : null
    })
    .filter((hit): hit is SearchHit => hit !== null)
    .sort(compareHitPriority)
}

export function getMatchReasonLabel(reason: MatchReason): string {
  switch (reason) {
    case 'name-exact':
      return '姓名精确'
    case 'name-fuzzy':
      return '姓名模糊'
    case 'pinyin':
      return '拼音命中'
    case 'note':
      return '备注命中'
    case 'browse':
      return '顺序浏览'
  }
}
