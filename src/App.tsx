import { useDeferredValue, useEffect, useRef, useState } from 'react'

import './App.css'
import { downloadJsonFile } from './lib/download'
import { buildDirectorySections, directoryLetters, type DirectoryLetter } from './lib/directory'
import {
  createGiftRecord,
  deleteGiftRecord,
  exportGiftBook,
  getGiftBookSnapshot,
  replaceGiftBookFromLegacy,
  updateGiftRecord,
  type GiftBookSnapshot,
} from './lib/gift-book-db'
import { getMatchReasonLabel, searchGiftRecords } from './lib/search'
import type { LegacyPagedGiftBook, GiftRecord } from './types'

type FeedbackTone = 'neutral' | 'success' | 'error'
type ViewMode = 'search' | 'directory' | 'manage'

interface FeedbackMessage {
  tone: FeedbackTone
  text: string
}

interface RecordFormState {
  name: string
  amount: string
  note: string
  reviewPending: boolean
}

const emptyForm = (): RecordFormState => ({
  name: '',
  amount: '',
  note: '',
  reviewPending: false,
})

function formatAmount(amount: number | null): string {
  if (amount === null) {
    return '待补记'
  }
  return `¥${amount}`
}

function formatDateTime(value: string | null): string {
  if (!value) {
    return '还没导入'
  }
  return new Intl.DateTimeFormat('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}

function buildExportFilename(): string {
  const now = new Date()
  const pad = (value: number) => value.toString().padStart(2, '0')
  return `礼尚往来-最终礼簿-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}.json`
}

function normalizeAmountInput(value: string): number | null {
  const trimmed = value.trim()
  if (!trimmed) {
    return null
  }
  const parsed = Number(trimmed)
  if (!Number.isFinite(parsed)) {
    throw new Error('金额必须是数字，留空则表示待补记')
  }
  return parsed
}

function recordToForm(record: GiftRecord): RecordFormState {
  return {
    name: record.name,
    amount: record.amount === null ? '' : String(record.amount),
    note: record.note,
    reviewPending: record.reviewPending,
  }
}

function summarizeTotalAmount(records: GiftRecord[]): number {
  return records.reduce((total, record) => total + (record.amount ?? 0), 0)
}

function App() {
  const [records, setRecords] = useState<GiftRecord[]>([])
  const [pageNumbers, setPageNumbers] = useState<number[]>([])
  const [importedAt, setImportedAt] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [activeView, setActiveView] = useState<ViewMode>('search')
  const [query, setQuery] = useState('')
  const [onlyPending, setOnlyPending] = useState(false)
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null)
  const [manageOpen, setManageOpen] = useState(false)
  const [manageFilter, setManageFilter] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [editForm, setEditForm] = useState<RecordFormState>(emptyForm)
  const [createForm, setCreateForm] = useState<RecordFormState>(emptyForm)
  const [createPage, setCreatePage] = useState(1)
  const importInputRef = useRef<HTMLInputElement | null>(null)
  const directoryListRef = useRef<HTMLDivElement | null>(null)
  const directorySectionRefs = useRef<Partial<Record<DirectoryLetter, HTMLDivElement | null>>>({})
  const deferredQuery = useDeferredValue(query)

  const applySnapshot = (snapshot: GiftBookSnapshot, preferredSelectedId?: string | null) => {
    const preferredRecord = preferredSelectedId
      ? snapshot.records.find((record) => record.id === preferredSelectedId)
      : undefined
    const currentRecord = selectedId
      ? snapshot.records.find((record) => record.id === selectedId)
      : undefined
    const nextSelected = preferredRecord || currentRecord || snapshot.records[0] || null

    setRecords(snapshot.records)
    setPageNumbers(snapshot.pageNumbers)
    setImportedAt(snapshot.importedAt)
    setSelectedId(nextSelected?.id ?? null)
    setEditForm(nextSelected ? recordToForm(nextSelected) : emptyForm())
  }

  const reloadSnapshot = async (
    nextFeedback?: FeedbackMessage,
    preferredSelectedId?: string | null,
  ) => {
    const snapshot = await getGiftBookSnapshot()
    applySnapshot(snapshot, preferredSelectedId)
    setLoading(false)
    if (nextFeedback) {
      setFeedback(nextFeedback)
    }
  }

  useEffect(() => {
    let active = true
    void getGiftBookSnapshot()
      .then((snapshot) => {
        if (!active) {
          return
        }
        const nextSelected = snapshot.records[0] ?? null
        setRecords(snapshot.records)
        setPageNumbers(snapshot.pageNumbers)
        setImportedAt(snapshot.importedAt)
        setSelectedId(nextSelected?.id ?? null)
        setEditForm(nextSelected ? recordToForm(nextSelected) : emptyForm())
      })
      .finally(() => {
        if (active) {
          setLoading(false)
        }
      })

    return () => {
      active = false
    }
  }, [])

  const pendingCount = records.filter((record) => record.reviewPending).length
  const totalAmount = summarizeTotalAmount(records)
  const hasSearchQuery = deferredQuery.trim().length > 0
  const showSearchResults = hasSearchQuery || onlyPending
  const searchResults = showSearchResults ? searchGiftRecords(records, deferredQuery, onlyPending) : []
  const directorySections = buildDirectorySections(records, onlyPending)
  const directoryLettersAvailable = new Set(directorySections.map((section) => section.letter))
  const managementResults = manageFilter
    ? searchGiftRecords(records, manageFilter, false).map((hit) => hit.record)
    : records
  const selectedRecord = selectedId ? records.find((record) => record.id === selectedId) ?? null : null
  const pageOptions = pageNumbers.length ? pageNumbers : [1]
  const effectiveCreatePage = pageOptions.includes(createPage) ? createPage : (pageOptions[0] ?? 1)
  const emptyState = !loading && records.length === 0

  const handleImportClick = () => {
    importInputRef.current?.click()
  }

  const handleImportFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) {
      return
    }
    if (records.length > 0 && !window.confirm('重新导入会清空当前设备里的礼簿数据，是否继续？')) {
      return
    }

    try {
      const rawText = await file.text()
      const parsed = JSON.parse(rawText) as LegacyPagedGiftBook
      const snapshot = await replaceGiftBookFromLegacy(parsed)
      applySnapshot(snapshot)
      setLoading(false)
      setManageOpen(false)
      setQuery('')
      setOnlyPending(false)
      setCreatePage(snapshot.pageNumbers[0] ?? 1)
      setCreateForm(emptyForm())
      setFeedback({
        tone: 'success',
        text: `已导入 ${snapshot.records.length} 条记录，现在可以查询和浏览名单。`,
      })
      setActiveView('search')
    } catch (error) {
      const message = error instanceof Error ? error.message : '导入失败'
      setFeedback({
        tone: 'error',
        text: `导入失败：${message}`,
      })
    }
  }

  const handleExport = async () => {
    if (records.length === 0) {
      setFeedback({
        tone: 'error',
        text: '当前没有可导出的数据，请先导入礼簿。',
      })
      return
    }
    const exported = await exportGiftBook(__APP_VERSION__)
    downloadJsonFile(buildExportFilename(), exported)
    setFeedback({
      tone: 'success',
      text: '已导出最终礼簿 JSON，可直接备份或再次导入空库验证。',
    })
  }

  const handleCreateRecord = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    try {
      const name = createForm.name.trim()
      if (!name) {
        throw new Error('姓名不能为空')
      }
      const created = await createGiftRecord(effectiveCreatePage, {
        name,
        amount: normalizeAmountInput(createForm.amount),
        note: createForm.note,
        reviewPending: createForm.reviewPending,
      })
      await reloadSnapshot(
        {
          tone: 'success',
          text: `已在第 ${effectiveCreatePage} 页末尾新增记录。`,
        },
        created.id,
      )
      setCreateForm(emptyForm())
      setCreatePage(effectiveCreatePage)
    } catch (error) {
      const message = error instanceof Error ? error.message : '新增失败'
      setFeedback({
        tone: 'error',
        text: `新增失败：${message}`,
      })
    }
  }

  const handleSaveRecord = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!selectedRecord) {
      return
    }
    try {
      const name = editForm.name.trim()
      if (!name) {
        throw new Error('姓名不能为空')
      }
      await updateGiftRecord(selectedRecord.id, {
        name,
        amount: normalizeAmountInput(editForm.amount),
        note: editForm.note,
        reviewPending: editForm.reviewPending,
      })
      await reloadSnapshot(
        {
          tone: 'success',
          text: `已保存“${name}”的修改。`,
        },
        selectedRecord.id,
      )
    } catch (error) {
      const message = error instanceof Error ? error.message : '保存失败'
      setFeedback({
        tone: 'error',
        text: `保存失败：${message}`,
      })
    }
  }

  const handleDeleteRecord = async () => {
    if (!selectedRecord) {
      return
    }
    const confirmed = window.confirm(
      `确定删除“${selectedRecord.name}（第 ${selectedRecord.sourcePage} 页，第 ${selectedRecord.sourceIndex} 条）”吗？删除后刷新也不会恢复。`,
    )
    if (!confirmed) {
      return
    }
    await deleteGiftRecord(selectedRecord.id)
    await reloadSnapshot({
      tone: 'success',
      text: `已删除“${selectedRecord.name}”。`,
    })
  }

  const openManagerForRecord = (record: GiftRecord) => {
    setSelectedId(record.id)
    setEditForm(recordToForm(record))
    setManageOpen(true)
  }

  const scrollToDirectoryLetter = (letter: DirectoryLetter) => {
    const container = directoryListRef.current
    const section = directorySectionRefs.current[letter]
    if (!container || !section) {
      return
    }

    const top =
      container.scrollTop + section.getBoundingClientRect().top - container.getBoundingClientRect().top

    container.scrollTo({
      top,
      behavior: 'smooth',
    })
  }

  return (
    <div className="app-shell">
      <input
        ref={importInputRef}
        className="sr-only"
        type="file"
        accept=".json,application/json"
        onChange={handleImportFile}
      />

      {feedback ? <p className={`feedback feedback--${feedback.tone}`}>{feedback.text}</p> : null}

      <main className="main-stack">
        {activeView === 'search' ? (
          <section
            id="panel-search"
            className="panel"
            role="tabpanel"
            aria-labelledby="tab-search"
          >
            <div className="search-tools">
              <label className="field field--search">
                <span className="sr-only">搜索礼簿</span>
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="输入姓名、拼音、备注"
                />
              </label>

              <label className="toggle">
                <input
                  type="checkbox"
                  checked={onlyPending}
                  onChange={(event) => setOnlyPending(event.target.checked)}
                />
                <span>只看待核实</span>
              </label>
            </div>

            {loading ? <div className="placeholder-card">正在读取本机礼簿…</div> : null}

            {emptyState ? (
              <div className="empty-card">
                <h3>还没导入礼簿</h3>
                <p>请先打开“管理”页导入 JSON，导入后这里就只负责查询。</p>
                <button type="button" className="button" onClick={() => setActiveView('manage')}>
                  去管理页
                </button>
              </div>
            ) : null}

            {!loading && !emptyState && !showSearchResults ? (
              <div className="empty-card empty-card--compact">
                <h3>开始查询</h3>
                <p>输入姓名、拼音或备注开始查找；要按字母浏览完整名单，请切到“名单”。</p>
              </div>
            ) : null}

            {!loading && !emptyState && showSearchResults ? (
              <>
                <div className="result-meta">
                  <span>当前命中 {searchResults.length} 条</span>
                  <span>{onlyPending ? '当前只显示待核实记录' : '按查询结果显示'}</span>
                </div>

                {searchResults.length === 0 ? (
                  <div className="empty-card empty-card--compact">
                    <h3>没有找到匹配项</h3>
                    <p>可以试试全拼、拼音首字母，或者先去管理页把别名补进备注。</p>
                  </div>
                ) : (
                  <div className="result-list">
                    {searchResults.map(({ record, reason }) => (
                      <article key={record.id} className="result-card">
                        <div className="result-card__top">
                          <div>
                            <h3>{record.name}</h3>
                            <p>{formatAmount(record.amount)}</p>
                          </div>
                          <div className="result-card__badges">
                            {reason !== 'browse' ? (
                              <span className="mini-pill">{getMatchReasonLabel(reason)}</span>
                            ) : null}
                            {record.reviewPending ? (
                              <span className="mini-pill mini-pill--warning">待核实</span>
                            ) : null}
                          </div>
                        </div>
                        <p className="result-card__note">{record.note || '暂无备注'}</p>
                        <div className="result-card__meta">
                          <span>第 {record.sourcePage} 页，第 {record.sourceIndex} 条</span>
                          <button
                            type="button"
                            className="text-button"
                            onClick={() => openManagerForRecord(record)}
                          >
                            去管理里修改
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </>
            ) : null}
          </section>
        ) : null}

        {activeView === 'directory' ? (
          <section
            id="panel-directory"
            className="panel"
            role="tabpanel"
            aria-labelledby="tab-directory"
          >
            <div className="panel__header">
              <div>
                <h2>名单</h2>
                <p>按姓名拼音首字母排序，右侧字母可以直接跳转。</p>
              </div>
            </div>

            {!emptyState ? (
              <div className="list-toolbar">
                <label className="toggle">
                  <input
                    type="checkbox"
                    checked={onlyPending}
                    onChange={(event) => setOnlyPending(event.target.checked)}
                  />
                  <span>只看待核实</span>
                </label>
              </div>
            ) : null}

            {loading ? <div className="placeholder-card">正在整理名单…</div> : null}

            {emptyState ? (
              <div className="empty-card">
                <h3>名单还没生成</h3>
                <p>先去“管理”页导入 JSON，导入后这里会按字母展示全部名单。</p>
                <button type="button" className="button" onClick={() => setActiveView('manage')}>
                  去管理页
                </button>
              </div>
            ) : null}

            {!loading && !emptyState && directorySections.length === 0 ? (
              <div className="empty-card empty-card--compact">
                <h3>当前没有待核实记录</h3>
                <p>把“只看待核实”关掉，就能继续按字母浏览全部名单。</p>
              </div>
            ) : null}

            {!loading && !emptyState && directorySections.length > 0 ? (
              <div className="directory-shell">
                <div ref={directoryListRef} className="directory-list">
                  {directorySections.map((section) => (
                    <div
                      key={section.letter}
                      ref={(node) => {
                        directorySectionRefs.current[section.letter] = node
                      }}
                      className="directory-section"
                    >
                      <h3 className="directory-section__title">{section.letter}</h3>
                      <div className="directory-section__items">
                        {section.records.map((record) => (
                          <button
                            key={record.id}
                            type="button"
                            className="directory-item"
                            onClick={() => openManagerForRecord(record)}
                          >
                            <div className="directory-item__main">
                              <strong>{record.name}</strong>
                              <span>{record.note || '暂无备注'}</span>
                            </div>
                            <div className="directory-item__side">
                              <span>{formatAmount(record.amount)}</span>
                              <small>
                                第 {record.sourcePage} 页，第 {record.sourceIndex} 条
                              </small>
                              {record.reviewPending ? <em>待核实</em> : null}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="directory-index" aria-label="字母索引">
                  {directoryLetters.map((letter) => (
                    <button
                      key={letter}
                      type="button"
                      className="directory-index__letter"
                      disabled={!directoryLettersAvailable.has(letter)}
                      onClick={() => scrollToDirectoryLetter(letter)}
                    >
                      {letter}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </section>
        ) : null}

        {activeView === 'manage' ? (
          <section
            id="panel-manage"
            className="panel"
            role="tabpanel"
            aria-labelledby="tab-manage"
          >
            <div className="panel__header">
              <div>
                <h2>管理</h2>
                <p>导入 JSON、修正待核实姓名、导出最终礼簿，都放在这里。</p>
              </div>
            </div>

            {loading ? <div className="placeholder-card">正在读取本机数据…</div> : null}

            {!loading ? (
              <div className="tool-grid">
                <article className="tool-card tool-card--primary">
                  <h3>{records.length > 0 ? '重新导入礼簿' : '导入礼簿'}</h3>
                  <p>
                    {records.length > 0
                      ? '重新导入会覆盖当前设备已有数据，请确认手里的 JSON 已经是最新版本。'
                      : '首次使用先导入礼金簿 JSON，导入后就可以在首页直接查询。'}
                  </p>
                  <button type="button" className="button button--primary" onClick={handleImportClick}>
                    {records.length > 0 ? '重新导入' : '现在导入'}
                  </button>
                </article>

                <article className="tool-card">
                  <h3>数据管理</h3>
                  <p>新增、修改、删除、批量检查待核实条目，以及导出最终 JSON，都在管理面板。</p>
                  <button type="button" className="button" onClick={() => setManageOpen(true)}>
                    打开数据管理
                  </button>
                </article>

                <article className="tool-card tool-card--stats">
                  <h3>当前数据</h3>
                  <div className="tool-stats">
                    <div>
                      <strong>{records.length}</strong>
                      <span>记录</span>
                    </div>
                    <div>
                      <strong>{pendingCount}</strong>
                      <span>待核实</span>
                    </div>
                    <div>
                      <strong>{pageNumbers.length}</strong>
                      <span>页数</span>
                    </div>
                    <div>
                      <strong>{formatAmount(totalAmount)}</strong>
                      <span>金额合计</span>
                    </div>
                  </div>
                  <p className="tool-card__foot">最近导入：{formatDateTime(importedAt)}</p>
                </article>
              </div>
            ) : null}
          </section>
        ) : null}
      </main>

      <nav className="view-tabs view-tabs--bottom" role="tablist" aria-label="礼簿功能">
        <button
          id="tab-search"
          type="button"
          role="tab"
          aria-selected={activeView === 'search'}
          aria-controls="panel-search"
          className={`view-tab ${activeView === 'search' ? 'view-tab--active' : ''}`}
          onClick={() => setActiveView('search')}
        >
          查询
        </button>
        <button
          id="tab-directory"
          type="button"
          role="tab"
          aria-selected={activeView === 'directory'}
          aria-controls="panel-directory"
          className={`view-tab ${activeView === 'directory' ? 'view-tab--active' : ''}`}
          onClick={() => setActiveView('directory')}
        >
          名单
        </button>
        <button
          id="tab-manage"
          type="button"
          role="tab"
          aria-selected={activeView === 'manage'}
          aria-controls="panel-manage"
          className={`view-tab ${activeView === 'manage' ? 'view-tab--active' : ''}`}
          onClick={() => setActiveView('manage')}
        >
          管理
        </button>
      </nav>

      {manageOpen ? (
        <div className="modal-backdrop" role="presentation" onClick={() => setManageOpen(false)}>
          <section
            className="manager-modal"
            role="dialog"
            aria-modal="true"
            aria-label="数据管理"
            onClick={(event) => event.stopPropagation()}
          >
            <header className="manager-modal__header">
              <div>
                <h2>数据管理</h2>
                <p>新增、编辑、删除和导出都在这里进行。</p>
              </div>
              <button type="button" className="button" onClick={() => setManageOpen(false)}>
                关闭
              </button>
            </header>

            <div className="manager-actions">
              <button type="button" className="button button--primary" onClick={handleImportClick}>
                重新导入并覆盖
              </button>
              <button type="button" className="button" onClick={handleExport}>
                导出最终礼簿
              </button>
            </div>

            <div className="manager-grid">
              <div className="manager-column">
                <section className="editor-card">
                  <div className="editor-card__header">
                    <div>
                      <h3>新增记录</h3>
                      <p>会自动追加到所选页的末尾。</p>
                    </div>
                  </div>
                  <form className="record-form" onSubmit={handleCreateRecord}>
                    <label className="field">
                      <span>插入页码</span>
                      <select
                        value={effectiveCreatePage}
                        onChange={(event) => setCreatePage(Number(event.target.value))}
                      >
                        {pageOptions.map((page) => (
                          <option key={page} value={page}>
                            第 {page} 页
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="field">
                      <span>姓名</span>
                      <input
                        type="text"
                        value={createForm.name}
                        onChange={(event) =>
                          setCreateForm((current) => ({ ...current, name: event.target.value }))
                        }
                        placeholder="例如：王虎蓉"
                      />
                    </label>
                    <label className="field">
                      <span>金额</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={createForm.amount}
                        onChange={(event) =>
                          setCreateForm((current) => ({ ...current, amount: event.target.value }))
                        }
                        placeholder="留空表示待补记"
                      />
                    </label>
                    <label className="field">
                      <span>备注</span>
                      <textarea
                        rows={3}
                        value={createForm.note}
                        onChange={(event) =>
                          setCreateForm((current) => ({ ...current, note: event.target.value }))
                        }
                        placeholder="别名、关系、村名都写在这里"
                      />
                    </label>
                    <label className="toggle toggle--boxed">
                      <input
                        type="checkbox"
                        checked={createForm.reviewPending}
                        onChange={(event) =>
                          setCreateForm((current) => ({ ...current, reviewPending: event.target.checked }))
                        }
                      />
                      <span>标记为待核实</span>
                    </label>
                    <button type="submit" className="button button--primary">
                      新增记录
                    </button>
                  </form>
                </section>

                <section className="editor-card editor-card--list">
                  <div className="editor-card__header">
                    <div>
                      <h3>记录列表</h3>
                      <p>点击任意条目即可在右侧编辑。</p>
                    </div>
                    <label className="field field--compact">
                      <span className="sr-only">筛选记录</span>
                      <input
                        type="search"
                        value={manageFilter}
                        onChange={(event) => setManageFilter(event.target.value)}
                        placeholder="筛选姓名、拼音、备注"
                      />
                    </label>
                  </div>
                  <div className="manage-list">
                    {managementResults.map((record) => (
                      <button
                        key={record.id}
                        type="button"
                        className={`manage-item ${selectedId === record.id ? 'manage-item--active' : ''}`}
                        onClick={() => {
                          setSelectedId(record.id)
                          setEditForm(recordToForm(record))
                        }}
                      >
                        <div>
                          <strong>{record.name}</strong>
                          <span>
                            第 {record.sourcePage} 页，第 {record.sourceIndex} 条
                          </span>
                        </div>
                        <div>
                          <span>{formatAmount(record.amount)}</span>
                          {record.reviewPending ? <small>待核实</small> : null}
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              </div>

              <div className="manager-column">
                <section className="editor-card">
                  <div className="editor-card__header">
                    <div>
                      <h3>编辑记录</h3>
                      <p>这里只能修改姓名、金额、备注和待核实状态。</p>
                    </div>
                  </div>

                  {selectedRecord ? (
                    <form className="record-form" onSubmit={handleSaveRecord}>
                      <p className="position-note">
                        当前位置：第 {selectedRecord.sourcePage} 页，第 {selectedRecord.sourceIndex} 条
                      </p>
                      <label className="field">
                        <span>姓名</span>
                        <input
                          type="text"
                          value={editForm.name}
                          onChange={(event) =>
                            setEditForm((current) => ({ ...current, name: event.target.value }))
                          }
                        />
                      </label>
                      <label className="field">
                        <span>金额</span>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={editForm.amount}
                          onChange={(event) =>
                            setEditForm((current) => ({ ...current, amount: event.target.value }))
                          }
                          placeholder="留空表示待补记"
                        />
                      </label>
                      <label className="field">
                        <span>备注</span>
                        <textarea
                          rows={5}
                          value={editForm.note}
                          onChange={(event) =>
                            setEditForm((current) => ({ ...current, note: event.target.value }))
                          }
                        />
                      </label>
                      <label className="toggle toggle--boxed">
                        <input
                          type="checkbox"
                          checked={editForm.reviewPending}
                          onChange={(event) =>
                            setEditForm((current) => ({ ...current, reviewPending: event.target.checked }))
                          }
                        />
                        <span>标记为待核实</span>
                      </label>
                      <div className="editor-actions">
                        <button type="submit" className="button button--primary">
                          保存修改
                        </button>
                        <button type="button" className="button button--danger" onClick={handleDeleteRecord}>
                          删除记录
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="placeholder-card">左侧还没有可编辑的记录。</div>
                  )}
                </section>
              </div>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  )
}

export default App
