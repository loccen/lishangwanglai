import { useDeferredValue, useEffect, useRef, useState } from 'react'

import './App.css'
import { downloadJsonFile } from './lib/download'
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

const installTips = [
  'iPhone Safari：点底部分享，再点“添加到主屏幕”。',
  '安卓 Chrome：点右上角菜单，再点“安装应用”或“添加到主屏幕”。',
  '首次打开成功后，断网刷新也能继续查本机已导入的数据。',
]

function App() {
  const [records, setRecords] = useState<GiftRecord[]>([])
  const [pageNumbers, setPageNumbers] = useState<number[]>([])
  const [importedAt, setImportedAt] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [onlyPending, setOnlyPending] = useState(false)
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null)
  const [manageOpen, setManageOpen] = useState(false)
  const [manageFilter, setManageFilter] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [editForm, setEditForm] = useState<RecordFormState>(emptyForm)
  const [createForm, setCreateForm] = useState<RecordFormState>(emptyForm)
  const [createPage, setCreatePage] = useState(1)
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true)
  const importInputRef = useRef<HTMLInputElement | null>(null)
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

  useEffect(() => {
    const handleOnline = () => setIsOnline(true)
    const handleOffline = () => setIsOnline(false)
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [])

  const pendingCount = records.filter((record) => record.reviewPending).length
  const totalAmount = summarizeTotalAmount(records)
  const searchResults = searchGiftRecords(records, deferredQuery, onlyPending)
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
        text: `已导入 ${snapshot.records.length} 条记录，现在可以离线查询和核实。`,
      })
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

  return (
    <div className="app-shell">
      <input
        ref={importInputRef}
        className="sr-only"
        type="file"
        accept=".json,application/json"
        onChange={handleImportFile}
      />

      <header className="hero-card">
        <div className="hero-card__heading">
          <div>
            <span className="brand-pill">礼簿</span>
            <h1>礼尚往来</h1>
            <p className="hero-card__summary">
              装到手机后，离线也能查礼簿、补备注、核实待确认条目，再导出最终版 JSON。
            </p>
          </div>
          <div className="hero-card__actions">
            <button type="button" className="button button--primary" onClick={handleImportClick}>
              导入礼簿
            </button>
            <button type="button" className="button" onClick={() => setManageOpen(true)}>
              数据管理
            </button>
          </div>
        </div>

        <div className="hero-card__stats">
          <article>
            <strong>{records.length}</strong>
            <span>当前记录</span>
          </article>
          <article>
            <strong>{pendingCount}</strong>
            <span>待核实</span>
          </article>
          <article>
            <strong>{pageNumbers.length}</strong>
            <span>已识别页</span>
          </article>
          <article>
            <strong>{formatAmount(totalAmount)}</strong>
            <span>已录金额合计</span>
          </article>
        </div>

        <div className="status-row">
          <span className={`status-pill status-pill--${isOnline ? 'success' : 'warning'}`}>
            {isOnline ? '当前联网' : '当前离线'}
          </span>
          <span className="status-pill">最近导入：{formatDateTime(importedAt)}</span>
          <span className="status-pill">版本：{__APP_VERSION__}</span>
        </div>

        {feedback ? <p className={`feedback feedback--${feedback.tone}`}>{feedback.text}</p> : null}
      </header>

      <main className="main-layout">
        <section className="panel search-panel">
          <div className="panel__header">
            <div>
              <h2>查询礼簿</h2>
              <p>输入姓名、拼音、备注，结果会显示“第几页、第几条”。</p>
            </div>
          </div>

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
              <h3>先导入礼簿</h3>
              <p>
                应用默认空库运行。首次安装后，请手动导入仓库根目录的
                <code> 礼金簿.json </code>
                ，之后数据只保存在当前设备。
              </p>
              <button type="button" className="button button--primary" onClick={handleImportClick}>
                现在导入
              </button>
            </div>
          ) : null}

          {!loading && !emptyState ? (
            <>
              <div className="result-meta">
                <span>当前命中 {searchResults.length} 条</span>
                <span>{onlyPending ? '已启用待核实筛选' : '显示全部状态'}</span>
              </div>

              {searchResults.length === 0 ? (
                <div className="empty-card empty-card--compact">
                  <h3>没有找到匹配项</h3>
                  <p>可以换成全拼、拼音首字母，或者把关系信息补写进备注再搜索。</p>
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
                          {record.reviewPending ? <span className="mini-pill mini-pill--warning">待核实</span> : null}
                        </div>
                      </div>
                      <p className="result-card__note">{record.note || '暂无备注'}</p>
                      <div className="result-card__meta">
                        <span>第 {record.sourcePage} 页，第 {record.sourceIndex} 条</span>
                        <button
                          type="button"
                          className="text-button"
                          onClick={() => {
                            setManageOpen(true)
                            setSelectedId(record.id)
                            setEditForm(recordToForm(record))
                          }}
                        >
                          去数据管理修改
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </>
          ) : null}
        </section>

        <aside className="panel support-panel">
          <div className="panel__header">
            <div>
              <h2>安装与使用</h2>
              <p>首页只做查询，新增、编辑、删除和导出都放在数据管理里。</p>
            </div>
          </div>

          <div className="support-block">
            <h3>手机安装</h3>
            <ul>
              {installTips.map((tip) => (
                <li key={tip}>{tip}</li>
              ))}
            </ul>
          </div>

          <div className="support-block">
            <h3>核对方式</h3>
            <ul>
              <li>姓名支持中文模糊查找。</li>
              <li>拼音支持全拼和首字母，例如输入 `wanghurong` 或 `whr`。</li>
              <li>关系、别名等补充信息统一写到备注，再通过备注搜索。</li>
            </ul>
          </div>

          <div className="support-block support-block--warm">
            <h3>数据提醒</h3>
            <p>重新导入会清空当前设备已有礼簿。导出后的 JSON 可以再次导入空库，检查页码和顺序是否一致。</p>
          </div>
        </aside>
      </main>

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
