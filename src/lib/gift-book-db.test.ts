import 'fake-indexeddb/auto'

import {
  createGiftRecord,
  deleteGiftRecord,
  exportGiftBook,
  getGiftBookSnapshot,
  replaceGiftBookFromLegacy,
  resetGiftBookDatabase,
  updateGiftRecord,
} from './gift-book-db'

import type { LegacyPagedGiftBook } from '../types'

const sampleBook: LegacyPagedGiftBook = {
  meta: {
    title: '测试礼簿',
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
      ],
    },
    {
      page: 2,
      image: '原始照片/page2.jpg',
      status: 'draft',
      entries: [
        {
          name: '张兵',
          amount: 1000,
          note: '三龙场',
          needsReview: true,
        },
      ],
    },
  ],
}

describe('gift-book-db', () => {
  beforeEach(async () => {
    await resetGiftBookDatabase()
  })

  it('会导入、编辑、新增、删除并导出礼簿', async () => {
    let snapshot = await replaceGiftBookFromLegacy(sampleBook)
    expect(snapshot.records).toHaveLength(2)
    expect(snapshot.pageNumbers).toEqual([1, 2])

    await updateGiftRecord(snapshot.records[0].id, {
      name: '王虎蓉',
      amount: 600,
      note: '已补金额',
      reviewPending: false,
    })

    await createGiftRecord(2, {
      name: '李德昌',
      amount: null,
      note: '老表',
      reviewPending: true,
    })

    snapshot = await getGiftBookSnapshot()
    expect(snapshot.records).toHaveLength(3)
    expect(snapshot.records[2]).toMatchObject({
      name: '李德昌',
      sourcePage: 2,
      sourceIndex: 2,
    })

    await deleteGiftRecord(snapshot.records[1].id)
    snapshot = await getGiftBookSnapshot()
    expect(snapshot.records).toHaveLength(2)

    const exported = await exportGiftBook('0.1.0')
    expect(exported.meta).toMatchObject({
      title: '测试礼簿',
      appVersion: '0.1.0',
    })
    expect(exported.pages[1].entries).toEqual([
      {
        name: '李德昌',
        amount: null,
        note: '老表',
        needsReview: true,
      },
    ])
  })
})
