import Dexie, { type Table } from 'dexie'

import type { GiftRecord, LegacyPagedGiftBook } from '../types'
import { buildLegacyBook, flattenLegacyBook } from './legacy-book'

const BOOK_CONTEXT_KEY = 'legacy-book-context'

interface StoredPageDescriptor {
  page: number
  image?: string
  status?: string
}

interface StoredBookContext {
  key: typeof BOOK_CONTEXT_KEY
  meta: Record<string, unknown>
  pages: StoredPageDescriptor[]
  importedAt: string
}

export interface GiftBookSnapshot {
  records: GiftRecord[]
  pageNumbers: number[]
  importedAt: string | null
  meta: Record<string, unknown>
}

interface RecordMutation {
  name: string
  amount: number | null
  note: string
  reviewPending: boolean
}

class GiftBookDatabase extends Dexie {
  records!: Table<GiftRecord, string>
  context!: Table<StoredBookContext, string>

  constructor() {
    super('lishangwanglai-gift-book')
    this.version(1).stores({
      records: 'id, name, sourcePage, sourceIndex, [sourcePage+sourceIndex], reviewPending, updatedAt',
      context: 'key',
    })
  }
}

const database = new GiftBookDatabase()

function sortPageNumbers(pageNumbers: number[]): number[] {
  return [...pageNumbers].sort((left, right) => left - right)
}

function getUniquePageNumbers(records: GiftRecord[]): number[] {
  return sortPageNumbers([...new Set(records.map((record) => record.sourcePage))])
}

async function readContext(): Promise<StoredBookContext | undefined> {
  return database.context.get(BOOK_CONTEXT_KEY)
}

async function readOrderedRecords(): Promise<GiftRecord[]> {
  return database.records.orderBy('[sourcePage+sourceIndex]').toArray()
}

export async function getGiftBookSnapshot(): Promise<GiftBookSnapshot> {
  const [records, context] = await Promise.all([readOrderedRecords(), readContext()])
  const pageNumbers = context?.pages.length ? context.pages.map((page) => page.page) : getUniquePageNumbers(records)
  return {
    records,
    pageNumbers: sortPageNumbers(pageNumbers),
    importedAt: context?.importedAt ?? null,
    meta: context?.meta ?? {},
  }
}

export async function replaceGiftBookFromLegacy(book: LegacyPagedGiftBook): Promise<GiftBookSnapshot> {
  const imported = flattenLegacyBook(book)
  const importedAt = new Date().toISOString()

  await database.transaction('rw', database.records, database.context, async () => {
    await database.records.clear()
    if (imported.records.length > 0) {
      await database.records.bulkAdd(imported.records)
    }
    await database.context.put({
      key: BOOK_CONTEXT_KEY,
      meta: imported.meta,
      pages: imported.pages,
      importedAt,
    })
  })

  return getGiftBookSnapshot()
}

export async function createGiftRecord(
  sourcePage: number,
  mutation: RecordMutation,
): Promise<GiftRecord> {
  const recordsOnPage = await database.records.where('sourcePage').equals(sourcePage).toArray()
  const nextIndex =
    Math.max(0, ...recordsOnPage.map((record) => record.sourceIndex)) + 1
  const now = new Date().toISOString()
  const record: GiftRecord = {
    id: crypto.randomUUID(),
    name: mutation.name.trim(),
    amount: mutation.amount,
    note: mutation.note.trim(),
    reviewPending: mutation.reviewPending,
    sourcePage,
    sourceIndex: nextIndex,
    createdAt: now,
    updatedAt: now,
  }

  await database.records.add(record)

  const context = await readContext()
  if (context && !context.pages.some((page) => page.page === sourcePage)) {
    const pagesByNumber = new Map(context.pages.map((page) => [page.page, page]))
    pagesByNumber.set(sourcePage, {
      page: sourcePage,
      status: 'draft',
    })
    await database.context.put({
      ...context,
      pages: [...pagesByNumber.values()].sort((left, right) => left.page - right.page),
    })
  }

  return record
}

export async function updateGiftRecord(id: string, mutation: RecordMutation): Promise<void> {
  const existing = await database.records.get(id)
  if (!existing) {
    throw new Error('要编辑的记录不存在')
  }

  await database.records.put({
    ...existing,
    name: mutation.name.trim(),
    amount: mutation.amount,
    note: mutation.note.trim(),
    reviewPending: mutation.reviewPending,
    updatedAt: new Date().toISOString(),
  })
}

export async function deleteGiftRecord(id: string): Promise<void> {
  await database.records.delete(id)
}

export async function exportGiftBook(appVersion: string): Promise<LegacyPagedGiftBook> {
  const [records, context] = await Promise.all([readOrderedRecords(), readContext()])
  return buildLegacyBook(
    records,
    context?.meta ?? {},
    context?.pages ?? [],
    new Date().toISOString(),
    appVersion,
  )
}

export async function resetGiftBookDatabase(): Promise<void> {
  await database.transaction('rw', database.records, database.context, async () => {
    await database.records.clear()
    await database.context.clear()
  })
}
