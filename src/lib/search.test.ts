import { searchGiftRecords } from './search'

import type { GiftRecord } from '../types'

const sampleRecords: GiftRecord[] = [
  {
    id: '1',
    name: '王虎蓉',
    amount: 400,
    note: '',
    reviewPending: false,
    sourcePage: 1,
    sourceIndex: 1,
    createdAt: '2026-05-10T18:00:00.000Z',
    updatedAt: '2026-05-10T18:00:00.000Z',
  },
  {
    id: '2',
    name: '张兵',
    amount: 1000,
    note: '三龙场',
    reviewPending: true,
    sourcePage: 1,
    sourceIndex: 2,
    createdAt: '2026-05-10T18:00:00.000Z',
    updatedAt: '2026-05-10T18:00:00.000Z',
  },
  {
    id: '3',
    name: '李德昌',
    amount: 800,
    note: '老表',
    reviewPending: false,
    sourcePage: 2,
    sourceIndex: 1,
    createdAt: '2026-05-10T18:00:00.000Z',
    updatedAt: '2026-05-10T18:00:00.000Z',
  },
]

describe('search', () => {
  it('支持中文姓名模糊和精确排序', () => {
    const hits = searchGiftRecords(sampleRecords, '王虎蓉', false)
    expect(hits[0].record.name).toBe('王虎蓉')
    expect(hits[0].reason).toBe('name-exact')
  })

  it('支持拼音全拼和首字母', () => {
    expect(searchGiftRecords(sampleRecords, 'wanghurong', false)[0].record.name).toBe('王虎蓉')
    expect(searchGiftRecords(sampleRecords, 'whr', false)[0].record.name).toBe('王虎蓉')
  })

  it('支持备注搜索和待核实筛选', () => {
    const byNote = searchGiftRecords(sampleRecords, '三龙场', false)
    expect(byNote[0].record.name).toBe('张兵')
    expect(byNote[0].reason).toBe('note')

    const pendingOnly = searchGiftRecords(sampleRecords, '', true)
    expect(pendingOnly).toHaveLength(1)
    expect(pendingOnly[0].record.name).toBe('张兵')
  })
})
