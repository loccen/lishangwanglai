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
    window.HTMLElement.prototype.scrollIntoView = vi.fn()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    cleanup()
  })

  it('首页默认只做查询，并支持从管理页导入后按中文、拼音、首字母和备注搜索', async () => {
    const user = userEvent.setup()
    const { container } = render(<App />)

    expect(await screen.findByText('还没导入礼簿')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: '查询' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.queryByRole('button', { name: '打开数据管理' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: '管理' }))
    expect(await screen.findByRole('button', { name: '现在导入' })).toBeInTheDocument()

    await uploadSampleBook(container)

    expect(screen.getByRole('tab', { name: '查询' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('开始查询')).toBeInTheDocument()

    const searchInput = screen.getByPlaceholderText('输入姓名、拼音、备注')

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

    await user.click(screen.getByLabelText('只看待核实'))
    await user.click(screen.getByRole('tab', { name: '名单' }))
    expect(await screen.findByRole('heading', { name: 'L' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'W' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Z' })).toBeInTheDocument()
    expect(screen.getByText('罗洛')).toBeInTheDocument()
    expect(screen.getByText('王虎蓉')).toBeInTheDocument()
    expect(screen.getByText('张兵')).toBeInTheDocument()
  })

  it('支持编辑、删除、刷新后持久化，并按原格式导出', async () => {
    const user = userEvent.setup()
    const firstRender = render(<App />)

    await user.click(await screen.findByRole('tab', { name: '管理' }))
    await uploadSampleBook(firstRender.container)
    await user.click(screen.getByRole('tab', { name: '管理' }))
    await user.click(screen.getByRole('button', { name: '打开数据管理' }))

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
    expect(await screen.findByText('开始查询')).toBeInTheDocument()

    const searchInput = screen.getByPlaceholderText('输入姓名、拼音、备注')
    await user.type(searchInput, '表叔')
    expect(await screen.findByText('张兵')).toBeInTheDocument()

    await user.clear(searchInput)
    await user.click(screen.getByRole('tab', { name: '管理' }))
    await user.click(screen.getByRole('button', { name: '打开数据管理' }))
    const secondManager = await screen.findByRole('dialog', { name: '数据管理' })
    await user.click(await within(secondManager).findByRole('button', { name: /罗洛/ }))
    await user.click(within(secondManager).getByRole('button', { name: '删除记录' }))

    await waitFor(() => {
      expect(screen.getByText('已删除“罗洛”。')).toBeInTheDocument()
    })

    secondRender.unmount()

    render(<App />)
    expect(await screen.findByText('开始查询')).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: '管理' }))
    await user.click(screen.getByRole('button', { name: '打开数据管理' }))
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

  it('名单字母索引只滚动名单容器', async () => {
    const user = userEvent.setup()
    const { container } = render(<App />)

    await user.click(await screen.findByRole('tab', { name: '管理' }))
    await uploadSampleBook(container)
    await user.click(screen.getByRole('tab', { name: '名单' }))
    await screen.findByRole('heading', { name: 'Z' })

    const directoryList = document.querySelector('.directory-list')
    const targetSection = screen.getByRole('heading', { name: 'Z' }).parentElement
    if (!(directoryList instanceof HTMLDivElement) || !(targetSection instanceof HTMLDivElement)) {
      throw new Error('未找到名单滚动容器或目标分组')
    }

    const scrollToMock = vi.fn()
    directoryList.scrollTo = scrollToMock
    Object.defineProperty(directoryList, 'scrollTop', {
      value: 48,
      writable: true,
    })

    directoryList.getBoundingClientRect = vi.fn(() => ({
      width: 320,
      height: 520,
      top: 120,
      right: 320,
      bottom: 640,
      left: 0,
      x: 0,
      y: 120,
      toJSON: () => ({}),
    }))

    targetSection.getBoundingClientRect = vi.fn(() => ({
      width: 320,
      height: 160,
      top: 280,
      right: 320,
      bottom: 440,
      left: 0,
      x: 0,
      y: 280,
      toJSON: () => ({}),
    }))

    await user.click(screen.getByRole('button', { name: 'Z' }))

    expect(scrollToMock).toHaveBeenCalledWith({
      top: 208,
      behavior: 'smooth',
    })
  })
})
