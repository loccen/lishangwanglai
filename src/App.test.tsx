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

  fireEvent.change(fileInput, {
    target: {
      files: [buildUploadFile()],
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

  it('首页支持查询并直接编辑、确认待核实记录', async () => {
    const user = userEvent.setup()
    const { container } = render(<App />)

    expect(await screen.findByText('还没导入礼簿')).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: '管理' }))
    await uploadSampleBook(container)

    expect(screen.getByText('L', { selector: '.directory-sticky-title' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'W' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Z' })).toBeInTheDocument()

    const searchInput = screen.getByPlaceholderText('输入姓名、拼音、备注')

    await user.type(searchInput, '王虎蓉')
    expect(await screen.findByText('第 1 页，第 1 条')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'L' })).not.toBeInTheDocument()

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
    expect(await screen.findByText('当前显示 1 条待核实记录')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '编辑' }))
    await user.clear(screen.getByLabelText('姓名'))
    await user.type(screen.getByLabelText('姓名'), '张兵叔')
    await user.clear(screen.getByLabelText('备注'))
    await user.type(screen.getByLabelText('备注'), '表叔，已核实')
    await user.click(screen.getByRole('button', { name: '确认保存' }))

    await waitFor(() => {
      expect(screen.getByText('已确认并保存“张兵叔”。')).toBeInTheDocument()
    })

    expect(screen.queryByLabelText('只看待核实')).not.toBeInTheDocument()

    await user.clear(searchInput)
    await user.type(searchInput, '表叔')
    expect(await screen.findByText('张兵叔')).toBeInTheDocument()
    expect(screen.queryByText('待核实')).not.toBeInTheDocument()
  })

  it('数据管理以二级页面展示，支持按页筛选、直接编辑和切换待核实状态', async () => {
    const user = userEvent.setup()
    const { container } = render(<App />)

    await user.click(await screen.findByRole('tab', { name: '管理' }))
    await uploadSampleBook(container)
    await user.click(screen.getByRole('tab', { name: '管理' }))

    await user.click(screen.getByRole('button', { name: '进入数据管理' }))
    expect(screen.queryByRole('dialog', { name: '数据管理' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '返回' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '导出' })).toBeInTheDocument()

    const pageFilter = screen.getByRole('combobox')
    await user.selectOptions(pageFilter, '2')
    expect(await screen.findByText('当前筛选第 2 页')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: '张兵' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '确认' }))
    await waitFor(() => {
      expect(screen.getByText('已确认“张兵”。')).toBeInTheDocument()
    })

    await user.selectOptions(pageFilter, '1')
    const managePanel = screen.getByRole('tabpanel', { name: '管理' })
    expect(
      within(managePanel)
        .getAllByRole('heading', { level: 3 })
        .map((element) => element.textContent),
    ).toEqual(['王虎蓉', '罗洛'])

    const wanghurongCard = screen.getByRole('heading', { level: 3, name: '王虎蓉' }).closest('.result-card')
    if (!(wanghurongCard instanceof HTMLElement)) {
      throw new Error('未找到王虎蓉记录卡片')
    }

    await user.click(within(wanghurongCard).getByRole('button', { name: '标记待核实' }))
    await waitFor(() => {
      expect(screen.getByText('已把“王虎蓉”标记为待核实。')).toBeInTheDocument()
    })

    const luoluoCard = screen.getByRole('heading', { level: 3, name: '罗洛' }).closest('.result-card')
    if (!(luoluoCard instanceof HTMLElement)) {
      throw new Error('未找到罗洛记录卡片')
    }

    await user.click(within(luoluoCard).getByRole('button', { name: '编辑' }))
    await user.clear(within(luoluoCard).getByLabelText('备注'))
    await user.type(within(luoluoCard).getByLabelText('备注'), '罗和林之女，已改')
    await user.click(within(luoluoCard).getByRole('button', { name: '保存修改' }))

    await waitFor(() => {
      expect(screen.getByText('已保存“罗洛”的修改。')).toBeInTheDocument()
    })

    await user.click(screen.getByRole('button', { name: '导出' }))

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
              needsReview: true,
            },
            {
              name: '罗洛',
              amount: 800,
              note: '罗和林之女，已改',
            },
          ],
        },
        {
          page: 2,
          entries: [
            {
              name: '张兵',
              amount: 1000,
              note: '三龙场',
            },
          ],
        },
      ],
    })
    expect(exportedBook.pages[1]?.entries[0]?.needsReview).toBeUndefined()

    await user.click(screen.getByRole('button', { name: '返回' }))
    expect(await screen.findByRole('button', { name: '进入数据管理' })).toBeInTheDocument()
  })

  it('名单字母索引只滚动名单容器', async () => {
    const user = userEvent.setup()
    const { container } = render(<App />)

    await user.click(await screen.findByRole('tab', { name: '管理' }))
    await uploadSampleBook(container)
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

  it('顶部反馈会自动消失', async () => {
    const user = userEvent.setup()
    const { container } = render(<App />)

    await user.click(await screen.findByRole('tab', { name: '管理' }))
    await uploadSampleBook(container)

    expect(await screen.findByText('已导入 3 条记录，现在可以查询和浏览名单。')).toBeInTheDocument()

    await waitFor(
      () => {
        expect(screen.queryByText('已导入 3 条记录，现在可以查询和浏览名单。')).not.toBeInTheDocument()
      },
      { timeout: 3000 },
    )
  })
})
