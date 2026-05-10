import { useDeferredValue, useEffect, useRef, useState } from 'react'

import './App.css'
import { downloadJsonFile } from './lib/download'
import { buildDirectorySections, directoryLetters, type DirectoryLetter } from './lib/directory'
import {
  exportGiftBook,
  getGiftBookSnapshot,
  replaceGiftBookFromLegacy,
  updateGiftRecord,
  type GiftBookSnapshot,
} from './lib/gift-book-db'
import { getMatchReasonLabel, searchGiftRecords } from './lib/search'
import type { LegacyPagedGiftBook, GiftRecord } from './types'

type FeedbackTone = 'neutral' | 'success' | 'error'
type ViewMode = 'search' | 'manage'
type ManagePageMode = 'landing' | 'detail'

interface FeedbackMessage {
  tone: FeedbackTone
  text: string
}

interface RecordFormState {
  name: string
  amount: string
  note: string
}

const emptyForm = (): RecordFormState => ({
  name: '',
  amount: '',
  note: '',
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
  const [managePageMode, setManagePageMode] = useState<ManagePageMode>('landing')
  const [managePageFilter, setManagePageFilter] = useState<'all' | number>('all')
  const [query, setQuery] = useState('')
  const [onlyPending, setOnlyPending] = useState(false)
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null)
  const [searchEditId, setSearchEditId] = useState<string | null>(null)
  const [searchEditForm, setSearchEditForm] = useState<RecordFormState>(emptyForm)
  const [manageEditId, setManageEditId] = useState<string | null>(null)
  const [manageEditForm, setManageEditForm] = useState<RecordFormState>(emptyForm)
  const importInputRef = useRef<HTMLInputElement | null>(null)
  const directoryListRef = useRef<HTMLDivElement | null>(null)
  const directorySectionRefs = useRef<Partial<Record<DirectoryLetter, HTMLDivElement | null>>>({})
  const deferredQuery = useDeferredValue(query)

  const applySnapshot = (snapshot: GiftBookSnapshot) => {
    setRecords(snapshot.records)
    setPageNumbers(snapshot.pageNumbers)
    setImportedAt(snapshot.importedAt)
  }

  const reloadSnapshot = async (nextFeedback?: FeedbackMessage) => {
    const snapshot = await getGiftBookSnapshot()
    applySnapshot(snapshot)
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
        applySnapshot(snapshot)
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
  const hasPendingRecords = pendingCount > 0
  const totalAmount = summarizeTotalAmount(records)
  const emptyState = !loading && records.length === 0
  const showPendingToggle = hasPendingRecords && !emptyState
  const showSearchResults = deferredQuery.trim().length > 0 || onlyPending
  const effectiveOnlyPending = showPendingToggle && onlyPending
  const searchResults = showSearchResults ? searchGiftRecords(records, deferredQuery, effectiveOnlyPending) : []
  const directorySections = buildDirectorySections(records, effectiveOnlyPending)
  const directoryLettersAvailable = new Set(directorySections.map((section) => section.letter))
  const manageVisibleRecords = records.filter((record) => {
    if (managePageFilter === 'all') {
      return true
    }
    return record.sourcePage === managePageFilter
  })
  const managePageFilterValue = managePageFilter === 'all' ? 'all' : String(managePageFilter)
  const searchEditingRecord = searchEditId ? records.find((record) => record.id === searchEditId) ?? null : null
  const manageEditingRecord = manageEditId ? records.find((record) => record.id === manageEditId) ?? null : null

  const clearInlineEditors = () => {
    setSearchEditId(null)
    setSearchEditForm(emptyForm())
    setManageEditId(null)
    setManageEditForm(emptyForm())
  }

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
      clearInlineEditors()
      setManagePageMode('landing')
      setManagePageFilter('all')
      setQuery('')
      setOnlyPending(false)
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

  const persistRecord = async (
    record: GiftRecord,
    form: RecordFormState,
    reviewPending: boolean,
    successText: string,
  ) => {
    const name = form.name.trim()
    if (!name) {
      throw new Error('姓名不能为空')
    }

    await updateGiftRecord(record.id, {
      name,
      amount: normalizeAmountInput(form.amount),
      note: form.note,
      reviewPending,
    })
    await reloadSnapshot({
      tone: 'success',
      text: successText,
    })
  }

  const handleSearchConfirm = async (record: GiftRecord) => {
    try {
      await persistRecord(record, recordToForm(record), false, `已确认“${record.name}”。`)
      if (searchEditId === record.id) {
        setSearchEditId(null)
        setSearchEditForm(emptyForm())
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : '确认失败'
      setFeedback({
        tone: 'error',
        text: `确认失败：${message}`,
      })
    }
  }

  const handleSearchEditStart = (record: GiftRecord) => {
    setSearchEditId(record.id)
    setSearchEditForm(recordToForm(record))
  }

  const handleSearchEditSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!searchEditingRecord) {
      return
    }
    try {
      const nextName = searchEditForm.name.trim()
      await persistRecord(searchEditingRecord, searchEditForm, false, `已确认并保存“${nextName}”。`)
      setSearchEditId(null)
      setSearchEditForm(emptyForm())
    } catch (error) {
      const message = error instanceof Error ? error.message : '保存失败'
      setFeedback({
        tone: 'error',
        text: `保存失败：${message}`,
      })
    }
  }

  const handleManageOpenDetail = (pageFilter: 'all' | number = 'all') => {
    setManagePageMode('detail')
    setManagePageFilter(pageFilter)
    setManageEditId(null)
    setManageEditForm(emptyForm())
  }

  const handleManageBack = () => {
    setManagePageMode('landing')
    setManagePageFilter('all')
    setManageEditId(null)
    setManageEditForm(emptyForm())
  }

  const handleManageMarkPending = async (record: GiftRecord) => {
    try {
      await persistRecord(record, recordToForm(record), true, `已把“${record.name}”标记为待核实。`)
    } catch (error) {
      const message = error instanceof Error ? error.message : '保存失败'
      setFeedback({
        tone: 'error',
        text: `保存失败：${message}`,
      })
    }
  }

  const handleManageConfirm = async (record: GiftRecord) => {
    try {
      await persistRecord(record, recordToForm(record), false, `已确认“${record.name}”。`)
      if (manageEditId === record.id) {
        setManageEditId(null)
        setManageEditForm(emptyForm())
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : '确认失败'
      setFeedback({
        tone: 'error',
        text: `确认失败：${message}`,
      })
    }
  }

  const handleManageEditStart = (record: GiftRecord) => {
    setManageEditId(record.id)
    setManageEditForm(recordToForm(record))
  }

  const handleManageEditSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!manageEditingRecord) {
      return
    }
    try {
      const nextName = manageEditForm.name.trim()
      const nextPending = false
      const successText = manageEditingRecord.reviewPending
        ? `已确认并保存“${nextName}”。`
        : `已保存“${nextName}”的修改。`
      await persistRecord(manageEditingRecord, manageEditForm, nextPending, successText)
      setManageEditId(null)
      setManageEditForm(emptyForm())
    } catch (error) {
      const message = error instanceof Error ? error.message : '保存失败'
      setFeedback({
        tone: 'error',
        text: `保存失败：${message}`,
      })
    }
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

              {showPendingToggle ? (
                <label className="toggle">
                  <input
                    type="checkbox"
                    checked={onlyPending}
                    onChange={(event) => setOnlyPending(event.target.checked)}
                  />
                  <span>只看待核实</span>
                </label>
              ) : null}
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

            {!loading && !emptyState && deferredQuery.trim().length > 0 ? (
              <>
                <div className="result-meta">
                  <span>当前命中 {searchResults.length} 条</span>
                  <span>{effectiveOnlyPending ? '当前只显示待核实记录' : '按查询结果显示'}</span>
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

                        {record.reviewPending && searchEditId === record.id ? (
                          <form className="inline-editor" onSubmit={handleSearchEditSubmit}>
                            <label className="field">
                              <span>姓名</span>
                              <input
                                type="text"
                                value={searchEditForm.name}
                                onChange={(event) =>
                                  setSearchEditForm((current) => ({ ...current, name: event.target.value }))
                                }
                              />
                            </label>
                            <label className="field">
                              <span>金额</span>
                              <input
                                type="text"
                                inputMode="decimal"
                                value={searchEditForm.amount}
                                onChange={(event) =>
                                  setSearchEditForm((current) => ({ ...current, amount: event.target.value }))
                                }
                                placeholder="留空表示待补记"
                              />
                            </label>
                            <label className="field">
                              <span>备注</span>
                              <textarea
                                rows={3}
                                value={searchEditForm.note}
                                onChange={(event) =>
                                  setSearchEditForm((current) => ({ ...current, note: event.target.value }))
                                }
                              />
                            </label>
                            <div className="record-actions">
                              <button type="submit" className="button button--primary">
                                确认保存
                              </button>
                              <button
                                type="button"
                                className="button"
                                onClick={() => {
                                  setSearchEditId(null)
                                  setSearchEditForm(emptyForm())
                                }}
                              >
                                取消
                              </button>
                            </div>
                          </form>
                        ) : (
                          <>
                            <p className="result-card__note">{record.note || '暂无备注'}</p>
                            <div className="result-card__meta">
                              <span>第 {record.sourcePage} 页，第 {record.sourceIndex} 条</span>
                            </div>
                            {record.reviewPending ? (
                              <div className="record-actions">
                                <button
                                  type="button"
                                  className="button"
                                  onClick={() => handleSearchEditStart(record)}
                                >
                                  编辑
                                </button>
                                <button
                                  type="button"
                                  className="button button--primary"
                                  onClick={() => void handleSearchConfirm(record)}
                                >
                                  确认
                                </button>
                              </div>
                            ) : null}
                          </>
                        )}
                      </article>
                    ))}
                  </div>
                )}
              </>
            ) : null}

            {!loading && !emptyState && deferredQuery.trim().length === 0 ? (
              directorySections.length === 0 ? (
                <div className="empty-card empty-card--compact">
                  <h3>当前没有待核实记录</h3>
                  <p>待核实都处理完了，现在会直接恢复完整名单。</p>
                </div>
              ) : (
                <>
                  {effectiveOnlyPending ? (
                    <div className="result-meta">
                      <span>当前显示 {pendingCount} 条待核实记录</span>
                    </div>
                  ) : null}

                  <div className="directory-shell directory-shell--merged">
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
                              <article key={record.id} className="directory-item">
                                <div className="directory-item__top">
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
                                </div>

                                {effectiveOnlyPending && record.reviewPending && searchEditId === record.id ? (
                                  <form className="inline-editor" onSubmit={handleSearchEditSubmit}>
                                    <label className="field">
                                      <span>姓名</span>
                                      <input
                                        type="text"
                                        value={searchEditForm.name}
                                        onChange={(event) =>
                                          setSearchEditForm((current) => ({
                                            ...current,
                                            name: event.target.value,
                                          }))
                                        }
                                      />
                                    </label>
                                    <label className="field">
                                      <span>金额</span>
                                      <input
                                        type="text"
                                        inputMode="decimal"
                                        value={searchEditForm.amount}
                                        onChange={(event) =>
                                          setSearchEditForm((current) => ({
                                            ...current,
                                            amount: event.target.value,
                                          }))
                                        }
                                        placeholder="留空表示待补记"
                                      />
                                    </label>
                                    <label className="field">
                                      <span>备注</span>
                                      <textarea
                                        rows={3}
                                        value={searchEditForm.note}
                                        onChange={(event) =>
                                          setSearchEditForm((current) => ({
                                            ...current,
                                            note: event.target.value,
                                          }))
                                        }
                                      />
                                    </label>
                                    <div className="record-actions">
                                      <button type="submit" className="button button--primary">
                                        确认保存
                                      </button>
                                      <button
                                        type="button"
                                        className="button"
                                        onClick={() => {
                                          setSearchEditId(null)
                                          setSearchEditForm(emptyForm())
                                        }}
                                      >
                                        取消
                                      </button>
                                    </div>
                                  </form>
                                ) : effectiveOnlyPending && record.reviewPending ? (
                                  <div className="record-actions">
                                    <button
                                      type="button"
                                      className="button"
                                      onClick={() => handleSearchEditStart(record)}
                                    >
                                      编辑
                                    </button>
                                    <button
                                      type="button"
                                      className="button button--primary"
                                      onClick={() => void handleSearchConfirm(record)}
                                    >
                                      确认
                                    </button>
                                  </div>
                                ) : null}
                              </article>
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
                </>
              )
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
            {managePageMode === 'landing' ? (
              <>
                <div className="panel__header">
                  <div>
                    <h2>管理</h2>
                    <p>重新导入 JSON，或者进入数据管理逐页检查与导出。</p>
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

                    {!emptyState ? (
                      <article className="tool-card">
                        <h3>数据管理</h3>
                        <p>逐页检查记录，直接编辑姓名、金额、备注，并标记待核实或确认。</p>
                        <button
                          type="button"
                          className="button"
                          onClick={() => handleManageOpenDetail()}
                        >
                          进入数据管理
                        </button>
                      </article>
                    ) : null}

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
              </>
            ) : (
              <div className="manage-detail">
                <div className="manage-detail__topbar">
                  <button type="button" className="button" onClick={handleManageBack}>
                    返回
                  </button>
                  <label className="manage-toolbar__filter">
                    <span className="sr-only">按页筛选</span>
                    <select
                      value={managePageFilterValue}
                      onChange={(event) => {
                        setManagePageFilter(event.target.value === 'all' ? 'all' : Number(event.target.value))
                        setManageEditId(null)
                        setManageEditForm(emptyForm())
                      }}
                    >
                      <option value="all">全部页</option>
                      {pageNumbers.map((page) => (
                        <option key={page} value={page}>
                          第 {page} 页
                        </option>
                      ))}
                    </select>
                  </label>
                  <button type="button" className="button" onClick={handleExport}>
                    导出
                  </button>
                </div>

                <div className="result-meta">
                  <span>当前显示 {manageVisibleRecords.length} 条</span>
                  <span>{managePageFilter === 'all' ? '按原始页码和条目顺序排序' : `当前筛选第 ${managePageFilter} 页`}</span>
                </div>

                {manageVisibleRecords.length === 0 ? (
                  <div className="empty-card empty-card--compact">
                    <h3>这一页还没有记录</h3>
                    <p>可以换一页看看，或者先重新导入最新 JSON。</p>
                  </div>
                ) : (
                  <div className="manage-record-list">
                    {manageVisibleRecords.map((record) => (
                      <article key={record.id} className="result-card">
                        <div className="result-card__top">
                          <div>
                            <h3>{record.name}</h3>
                            <p>{formatAmount(record.amount)}</p>
                          </div>
                          {record.reviewPending ? (
                            <div className="result-card__badges">
                              <span className="mini-pill mini-pill--warning">待核实</span>
                            </div>
                          ) : null}
                        </div>

                        {manageEditId === record.id ? (
                          <form className="inline-editor" onSubmit={handleManageEditSubmit}>
                            <label className="field">
                              <span>姓名</span>
                              <input
                                type="text"
                                value={manageEditForm.name}
                                onChange={(event) =>
                                  setManageEditForm((current) => ({ ...current, name: event.target.value }))
                                }
                              />
                            </label>
                            <label className="field">
                              <span>金额</span>
                              <input
                                type="text"
                                inputMode="decimal"
                                value={manageEditForm.amount}
                                onChange={(event) =>
                                  setManageEditForm((current) => ({ ...current, amount: event.target.value }))
                                }
                                placeholder="留空表示待补记"
                              />
                            </label>
                            <label className="field">
                              <span>备注</span>
                              <textarea
                                rows={3}
                                value={manageEditForm.note}
                                onChange={(event) =>
                                  setManageEditForm((current) => ({ ...current, note: event.target.value }))
                                }
                              />
                            </label>
                            <div className="result-card__meta">
                              <span>第 {record.sourcePage} 页，第 {record.sourceIndex} 条</span>
                            </div>
                            <div className="record-actions">
                              <button type="submit" className="button button--primary">
                                {record.reviewPending ? '确认保存' : '保存修改'}
                              </button>
                              <button
                                type="button"
                                className="button"
                                onClick={() => {
                                  setManageEditId(null)
                                  setManageEditForm(emptyForm())
                                }}
                              >
                                取消
                              </button>
                            </div>
                          </form>
                        ) : (
                          <>
                            <p className="result-card__note">{record.note || '暂无备注'}</p>
                            <div className="result-card__meta">
                              <span>第 {record.sourcePage} 页，第 {record.sourceIndex} 条</span>
                            </div>
                            <div className="record-actions">
                              <button
                                type="button"
                                className="button"
                                onClick={() => handleManageEditStart(record)}
                              >
                                编辑
                              </button>
                              {record.reviewPending ? (
                                <button
                                  type="button"
                                  className="button button--primary"
                                  onClick={() => void handleManageConfirm(record)}
                                >
                                  确认
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  className="button"
                                  onClick={() => void handleManageMarkPending(record)}
                                >
                                  标记待核实
                                </button>
                              )}
                            </div>
                          </>
                        )}
                      </article>
                    ))}
                  </div>
                )}
              </div>
            )}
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
    </div>
  )
}

export default App
