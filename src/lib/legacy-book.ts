import type { GiftRecord, LegacyPagedGiftBook } from '../types'

interface StoredPageDescriptor {
  page: number
  image?: string
  status?: string
}

export interface ImportedLegacyBook {
  records: GiftRecord[]
  meta: Record<string, unknown>
  pages: StoredPageDescriptor[]
}

function ensureObject(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${label} 不是对象`)
  }
  return value as Record<string, unknown>
}

function readString(value: unknown): string {
  if (typeof value !== 'string') {
    return ''
  }
  return value.trim()
}

function readNumber(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${label} 必须是有限数字`)
  }
  return value
}

function readAmount(value: unknown, label: string): number | null {
  if (value === null || value === undefined || value === '') {
    return null
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }
  throw new Error(`${label} 必须是数字或 null`)
}

function buildImportedId(page: number, index: number): string {
  return `page-${page}-entry-${index}`
}

function sortPages(pages: StoredPageDescriptor[]): StoredPageDescriptor[] {
  return [...pages].sort((left, right) => left.page - right.page)
}

export function flattenLegacyBook(book: LegacyPagedGiftBook): ImportedLegacyBook {
  const root = ensureObject(book, '礼簿根节点')
  const meta = ensureObject(root.meta ?? {}, 'meta')
  const rawPages = root.pages
  if (!Array.isArray(rawPages)) {
    throw new Error('pages 必须是数组')
  }

  const importedAt = new Date().toISOString()
  const pages: StoredPageDescriptor[] = []
  const records: GiftRecord[] = []

  for (const rawPage of rawPages) {
    const pageObject = ensureObject(rawPage, 'page')
    const page = readNumber(pageObject.page, 'page.page')
    const image = readString(pageObject.image)
    const status = readString(pageObject.status) || 'draft'
    const rawEntries = pageObject.entries
    if (!Array.isArray(rawEntries)) {
      throw new Error(`第 ${page} 页的 entries 必须是数组`)
    }

    pages.push({
      page,
      image: image || undefined,
      status,
    })

    rawEntries.forEach((rawEntry, index) => {
      const entry = ensureObject(rawEntry, `第 ${page} 页第 ${index + 1} 条`)
      const name = readString(entry.name)
      if (!name) {
        throw new Error(`第 ${page} 页第 ${index + 1} 条缺少姓名`)
      }
      records.push({
        id: buildImportedId(page, index + 1),
        name,
        amount: readAmount(entry.amount, `第 ${page} 页第 ${index + 1} 条金额`),
        note: readString(entry.note),
        reviewPending: Boolean(entry.needsReview),
        sourcePage: page,
        sourceIndex: index + 1,
        createdAt: importedAt,
        updatedAt: importedAt,
      })
    })
  }

  return {
    records,
    meta,
    pages: sortPages(pages),
  }
}

function compactEntry(record: GiftRecord): LegacyPagedGiftBook['pages'][number]['entries'][number] {
  const entry: LegacyPagedGiftBook['pages'][number]['entries'][number] = {
    name: record.name,
    amount: record.amount,
  }
  if (record.note.trim()) {
    entry.note = record.note.trim()
  }
  if (record.reviewPending) {
    entry.needsReview = true
  }
  return entry
}

function mergePageDescriptors(
  pages: StoredPageDescriptor[],
  records: GiftRecord[],
): StoredPageDescriptor[] {
  const byPage = new Map<number, StoredPageDescriptor>()
  for (const page of pages) {
    byPage.set(page.page, page)
  }
  for (const record of records) {
    if (!byPage.has(record.sourcePage)) {
      byPage.set(record.sourcePage, {
        page: record.sourcePage,
        status: 'draft',
      })
    }
  }
  return sortPages([...byPage.values()])
}

export function buildLegacyBook(
  records: GiftRecord[],
  meta: Record<string, unknown>,
  pages: StoredPageDescriptor[],
  exportedAt: string,
  appVersion: string,
): LegacyPagedGiftBook {
  const grouped = new Map<number, GiftRecord[]>()
  for (const record of records) {
    const list = grouped.get(record.sourcePage) ?? []
    list.push(record)
    grouped.set(record.sourcePage, list)
  }

  const normalizedPages = mergePageDescriptors(pages, records)
  const exportedMeta: Record<string, unknown> = {
    ...meta,
    exportedAt,
    appVersion,
  }

  return {
    meta: exportedMeta,
    pages: normalizedPages.map((pageDescriptor) => {
      const pageRecords = [...(grouped.get(pageDescriptor.page) ?? [])].sort((left, right) => {
        return left.sourceIndex - right.sourceIndex
      })
      return {
        page: pageDescriptor.page,
        ...(pageDescriptor.image ? { image: pageDescriptor.image } : {}),
        status: pageDescriptor.status ?? 'draft',
        entries: pageRecords.map(compactEntry),
      }
    }),
  }
}
