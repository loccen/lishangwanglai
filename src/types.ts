export interface LegacyPagedGiftBook {
  meta: Record<string, unknown>
  pages: Array<{
    page: number
    image?: string
    status?: string
    entries: Array<{
      name: string
      amount?: number | null
      note?: string
      needsReview?: boolean
    }>
  }>
}

export interface GiftRecord {
  id: string
  name: string
  amount: number | null
  note: string
  reviewPending: boolean
  sourcePage: number
  sourceIndex: number
  createdAt: string
  updatedAt: string
}
