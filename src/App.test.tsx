// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest'
import 'fake-indexeddb/auto'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import App from './App'
import { resetGiftBookDatabase } from './lib/gift-book-db'
import type { LegacyPagedGiftBook } from './types'

const sampleBook: LegacyPagedGiftBook = {
  meta: {
    title: '礼簿样本',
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

const downloadJsonFileMock = vi.fn()

vi.mock('./lib/download', () => ({
  downloadJsonFile: (...args: unknown[]) => downloadJsonFileMock(...args),
}))

function buildUploadFile(): File {
  return new File([JSON.stringify(sampleBook)], '礼金簿.json', {
    type: 'application/json',
  })
}

function hasTextContent(expected: string) {
  return (_content: string, element: Element | null) => element?.textContent === expected
}

async function uploadSampleBook(container: HTMLElement): Promise<void> {
  const fileInput = container.querySelector('input[type="file"]')
  if (!(fileInput instanceof HTMLInputElement)) {
    throw new Error('未找到文件输入框')
  }

  const file = buildUploadFile()
  fireEvent.change(fileInput, {
    target: {
      files: [file],
    },
  })

  await screen.findByText(/已导入 3 条记录/)
}

describe('App', () => {
  beforeEach(async () => {
    await resetGiftBookDatabase()
    downloadJsonFileMock.mockReset()
    vi.spyOn(window, 'confirm').mockImplementation(() => true)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    cleanup()
  })

  it('支持从空库导入并按中文、拼音、首字母和备注搜索', async () => {
    const { container } = render(<App />)

    expect(await screen.findByText('先导入礼簿')).toBeInTheDocument()
    expect(screen.getByText(hasTextContent('0当前记录'))).toBeInTheDocument()
    expect(screen.getByText(hasTextContent('0已识别页'))).toBeInTheDocument()

    await uploadSampleBook(container)

    expect(screen.getByText(hasTextContent('3当前记录'))).toBeInTheDocument()
    expect(screen.getByText(hasTextContent('2已识别页'))).toBeInTheDocument()

    const searchInput = screen.getByPlaceholderText('输入姓名、拼音、备注')
    const user = userEvent.setup()

    await user.type(searchInput, '王虎蓉')
    expect(await screen.findByText('第 1 页，第 1 条')).toBeInTheDocument()

    await user.clear(searchInput)
    await user.type(searchInput, 'luoluo')
    expect(await screen.findByText('第 1 页，第 2 条')).toBeInTheDocument()

    await user.clear(searchInput)
    await user.type(searchInput, 'zb')
    expect(await screen.findByText('第 2 页，第 1 条')).toBeInTheDocument()

    await user.clear(searchInput)
    await user.type(searchInput, '三龙场')
    expect(await screen.findByText('备注命中')).toBeInTheDocument()

    await user.clear(searchInput)
    await user.click(screen.getByLabelText('只看待核实'))
    expect(await screen.findByText('当前命中 1 条')).toBeInTheDocument()
    expect(screen.getByText('张兵')).toBeInTheDocument()
  })

  it('支持编辑、删除、刷新后持久化，并按原格式导出', async () => {
    const user = userEvent.setup()
    const firstRender = render(<App />)
    await uploadSampleBook(firstRender.container)

    await user.click(screen.getByRole('button', { name: '数据管理' }))
    const manager = await screen.findByRole('dialog', { name: '数据管理' })
    await user.click(await within(manager).findByRole('button', { name: /张兵/ }))

    const noteEditor = within(manager).getAllByRole('textbox', { name: '备注' })[1]
    await user.clear(noteEditor)
    await user.type(noteEditor, '表叔，已核实')
    await user.click(within(manager).getAllByLabelText('标记为待核实')[1])
    await user.click(within(manager).getByRole('button', { name: '保存修改' }))

    await waitFor(() => {
      expect(screen.getByText('已保存“张兵”的修改。')).toBeInTheDocument()
    })

    firstRender.unmount()

    const secondRender = render(<App />)
    expect(await screen.findByText(hasTextContent('3当前记录'))).toBeInTheDocument()

    const searchInput = screen.getByPlaceholderText('输入姓名、拼音、备注')
    await user.type(searchInput, '表叔')
    expect(await screen.findByText('张兵')).toBeInTheDocument()

    await user.clear(searchInput)
    await user.click(screen.getByRole('button', { name: '数据管理' }))
    const secondManager = await screen.findByRole('dialog', { name: '数据管理' })
    await user.click(await within(secondManager).findByRole('button', { name: /罗洛/ }))
    await user.click(within(secondManager).getByRole('button', { name: '删除记录' }))

    await waitFor(() => {
      expect(screen.getByText('已删除“罗洛”。')).toBeInTheDocument()
    })

    secondRender.unmount()

    render(<App />)
    expect(await screen.findByText(hasTextContent('2当前记录'))).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '数据管理' }))
    await user.click(
      within(await screen.findByRole('dialog', { name: '数据管理' })).getByRole('button', {
        name: '导出最终礼簿',
      }),
    )

    expect(downloadJsonFileMock).toHaveBeenCalledTimes(1)
    const [, exportedBook] = downloadJsonFileMock.mock.calls[0]
    expect(exportedBook).toMatchObject({
      meta: {
        title: '礼簿样本',
        appVersion: '0.1.0',
      },
      pages: [
        {
          page: 1,
          entries: [
            {
              name: '王虎蓉',
              amount: 400,
            },
          ],
        },
        {
          page: 2,
          entries: [
            {
              name: '张兵',
              amount: 1000,
              note: '表叔，已核实',
            },
          ],
        },
      ],
    })
  })
})
