import { buildLegacyBook, flattenLegacyBook } from './legacy-book'

import type { GiftRecord, LegacyPagedGiftBook } from '../types'

function createSampleBook(): LegacyPagedGiftBook {
  return {
    meta: {
      title: '样本礼簿',
    },
    pages: [
      {
        page: 1,
        image: '原始照片/page1.jpg',
        status: 'draft',
        entries: [
          {
            name: '王虎蓉',
            amount: 400,
          },
          {
            name: '罗洛',
            amount: 800,
            note: '罗和林之女',
            needsReview: true,
          },
        ],
      },
      {
        page: 2,
        image: '原始照片/page2.jpg',
        status: 'draft',
        entries: [
          {
            name: '李德昌',
            amount: null,
            note: '老表',
          },
        ],
      },
    ],
  }
}

describe('legacy-book', () => {
  it('会把分页礼簿扁平化成 GiftRecord', () => {
    const imported = flattenLegacyBook(createSampleBook())

    expect(imported.records).toHaveLength(3)
    expect(imported.records[1]).toMatchObject({
      id: 'page-1-entry-2',
      name: '罗洛',
      amount: 800,
      note: '罗和林之女',
      reviewPending: true,
      sourcePage: 1,
      sourceIndex: 2,
    })
    expect(imported.pages).toEqual([
      { page: 1, image: '原始照片/page1.jpg', status: 'draft' },
      { page: 2, image: '原始照片/page2.jpg', status: 'draft' },
    ])
  })

  it('会把 GiftRecord 重新导出成原有分页结构', () => {
    const imported = flattenLegacyBook(createSampleBook())
    const records: GiftRecord[] = imported.records.map((record) =>
      record.id === 'page-2-entry-1'
        ? { ...record, amount: 1200, reviewPending: true, note: '老表，已核实' }
        : record,
    )

    const exported = buildLegacyBook(
      records,
      imported.meta,
      imported.pages,
      '2026-05-10T18:00:00.000Z',
      '0.1.0',
    )

    expect(exported.meta).toMatchObject({
      title: '样本礼簿',
      exportedAt: '2026-05-10T18:00:00.000Z',
      appVersion: '0.1.0',
    })
    expect(exported.pages[1]).toEqual({
      page: 2,
      image: '原始照片/page2.jpg',
      status: 'draft',
      entries: [
        {
          name: '李德昌',
          amount: 1200,
          note: '老表，已核实',
          needsReview: true,
        },
      ],
    })
  })
})
