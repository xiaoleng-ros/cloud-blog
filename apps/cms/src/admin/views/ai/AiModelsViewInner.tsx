'use client'

/**
 * AI 模型管理主页：各区块卡片包裹；平台配置走弹窗拉取模型；已选模型可切换当前使用模型。
 */
import { useCallback, useEffect, useRef, useState } from 'react'

import { useToast, Toast } from '../../components/Toast'
import { ShellIcon } from '../../shell/icons'
import { apiJson, apiErrorMessage } from '../lib/api'
import { AiPlatformDialog, PlatformIcon, type AiDialogValue, type AiPresetOption } from './AiPlatformDialog'

type Preset = AiPresetOption & { keyUrl: string; docs: string; models: unknown[]; defaultModel: string }
type Provider = {
  index: number
  platformId: string
  platformName: string
  short: string
  color: string
  baseURL: string
  keyUrl: string
  docs: string
  apiKeyMasked: string
  /** 管理员接口返回的明文 Key（仅后台可见），用于编辑弹窗展示 */
  apiKey?: string
  modelIds: string[]
  currentModelId: string
  enabled: boolean
  allowFrontend: boolean
}
type TestResult = { content: string; model: string; usage?: unknown; latencyMs?: number } | null

import { AI_CSS, EmptyIllustration, StatIcon } from './AiParts'
export function AiModelsViewInner() {
  const { toast, show } = useToast()
  const [presets, setPresets] = useState<Preset[]>([])
  const [providers, setProviders] = useState<Provider[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [_savedAt, setSavedAt] = useState<number | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<number | null>(null)
  const [testPlatform, setTestPlatform] = useState('')
  const [testModel, setTestModel] = useState('')
  const [testPrompt, setTestPrompt] = useState('你好，请简单介绍一下你自己。')
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<TestResult>(null)
  const [testError, setTestError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const data = await apiJson<{ providers: Provider[]; presets: Preset[] }>('GET', '/api/admin/ai-models')
      setPresets(data.presets)
      setProviders(data.providers)
      setTestPlatform(data.providers[0]?.platformId || '')
    } catch (e) {
      show('error', '加载失败：' + apiErrorMessage(e, '请求失败'))
    } finally {
      setLoading(false)
    }
  }, [show])
  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    const p = providers.find((x) => x.platformId === testPlatform)
    setTestModel(p?.currentModelId || p?.modelIds?.[0] || '')
  }, [testPlatform, providers])

  const openAdd = () => {
    setEditing(null)
    setDialogOpen(true)
  }
  const openEdit = (i: number) => {
    setEditing(i)
    setDialogOpen(true)
  }

  const dialogInitial = (): AiDialogValue | null => {
    if (editing == null) return null
    const p = providers[editing]
    if (!p) return null
    return {
      platformId: p.platformId,
      apiKey: p.apiKey || '',
      modelIds: p.modelIds,
      hasSavedKey: Boolean(p.apiKey || p.apiKeyMasked),
    }
  }

  // 自动保存：任何配置变更都立即把最新数组写入后端，成功后回填脱敏 Key / 规范化模型。
  // saveSeq 用于丢弃过期响应（快速连续操作时只以最后一次为准）。
  const saveSeq = useRef(0)
  const autoSave = async (next: Provider[]) => {
    const seq = ++saveSeq.current
    setSaving(true)
    try {
      // 后端 PUT 认 apiKey 字段：把本地保存的 apiKeyMasked 映射过去。
      // 若它是脱敏值（含 •），后端会沿用数据库里已有的 Key。
      const payload = next.map((p) => ({
        platformId: p.platformId,
        apiKey: p.apiKeyMasked,
        modelIds: p.modelIds,
        currentModelId: p.currentModelId,
        enabled: p.enabled,
        allowFrontend: p.allowFrontend,
      }))
      const data = await apiJson<{ providers: Provider[] }>('PUT', '/api/admin/ai-models', { providers: payload })
      if (seq !== saveSeq.current) return
      setProviders(data.providers)
      setTestPlatform((prev) =>
        data.providers.some((p) => p.platformId === prev) ? prev : data.providers[0]?.platformId || '',
      )
      setSavedAt(Date.now())
    } catch (e) {
      if (seq !== saveSeq.current) return
      show('error', '自动保存失败：' + apiErrorMessage(e, '请求失败'))
      // 保存失败回滚到服务端最新状态，避免本地与后端不一致
      try {
        const fresh = await apiJson<{ providers: Provider[] }>('GET', '/api/admin/ai-models')
        setProviders(fresh.providers)
      } catch {
        /* 回滚拉取失败时保留当前视图，下次变更会再次尝试保存 */
      }
    } finally {
      if (seq === saveSeq.current) setSaving(false)
    }
  }

  const onDialogConfirm = (value: AiDialogValue) => {
    const preset = presets.find((p) => p.id === value.platformId)
    const base = {
      platformId: value.platformId,
      platformName: preset?.name ?? value.platformId,
      short: preset?.short ?? value.platformId.slice(0, 2).toUpperCase(),
      color: preset?.color ?? '#5c6b82',
      baseURL: preset?.baseURL ?? '',
      keyUrl: preset?.keyUrl ?? '',
      docs: preset?.docs ?? '',
      // 编辑时若用户留空 Key，保留原有值（含脱敏占位），不要清掉
      apiKeyMasked: value.apiKey || providers[editing ?? -1]?.apiKeyMasked || '',
      modelIds: value.modelIds,
      currentModelId:
        providers[editing ?? -1]?.currentModelId && value.modelIds.includes(providers[editing!].currentModelId)
          ? providers[editing!].currentModelId
          : value.modelIds[0],
      enabled: editing != null ? providers[editing].enabled : true,
      allowFrontend: editing != null ? providers[editing].allowFrontend : false,
    }
    const next = (() => {
      if (editing == null) return [...providers, { index: providers.length, ...base }]
      return providers.map((p, i) => (i === editing ? { index: i, ...base } : p))
    })()
    setProviders(next)
    setDialogOpen(false)
    setEditing(null)
    void autoSave(next)
  }

  const update = (i: number, patch: Partial<Provider>) => {
    const next = providers.map((p, idx) => (idx === i ? { ...p, ...patch } : p))
    setProviders(next)
    void autoSave(next)
  }
  const remove = (i: number) => {
    const next = providers.filter((_, idx) => idx !== i).map((p, idx) => ({ ...p, index: idx }))
    setProviders(next)
    void autoSave(next)
  }

  const runTest = async () => {
    if (!testPlatform) {
      show('error', '请先配置并保存一个平台')
      return
    }
    setTesting(true)
    setTestResult(null)
    setTestError('')
    try {
      const data = await apiJson<TestResult>('POST', '/api/admin/ai-models', {
        platformId: testPlatform,
        modelId: testModel || undefined,
        prompt: testPrompt,
      })
      setTestResult(data)
    } catch (e) {
      setTestError(apiErrorMessage(e, '请求失败'))
    } finally {
      setTesting(false)
    }
  }

  const configuredCount = providers.filter((p) => p.apiKeyMasked).length
  const totalModels = providers.reduce((n, p) => n + (p.modelIds?.length ?? 0), 0)
  const hasProviders = providers.length > 0

  return (
    <div className="ai-page">
      <style>{AI_CSS}</style>
      <Toast toast={toast} />
      <AiPlatformDialog
        open={dialogOpen}
        presets={presets}
        initial={dialogInitial()}
        onClose={() => {
          setDialogOpen(false)
          setEditing(null)
        }}
        onConfirm={onDialogConfirm}
      />

      <div className="ai-hero ai-card-surface">
        <div className="ai-hero__left">
          <div className="ai-top__icon" aria-hidden="true">
            <ShellIcon name="ai" size={22} />
          </div>
          <div>
            <h1 className="ai-top__title">AI 模型</h1>
            <p className="ai-top__desc">选平台、填 Key、拉取并选用模型（可多选、可切换）。Key 只在服务端保存与调用。</p>
          </div>
        </div>
        <div className="ai-save-state" aria-live="polite">
          {saving ? (
            <>
              <ShellIcon name="loader" size={14} strokeWidth={2.5} />
              保存中…
            </>
          ) : (
            <>
              <ShellIcon name="check" size={14} strokeWidth={2.4} />
              已自动保存
            </>
          )}
        </div>
      </div>

      {hasProviders && (
        <div className="ai-stats">
          <div className="ai-stat ai-card-surface">
            <div className="ai-stat__icon ai-stat__icon--1">
              <StatIcon type="platform" />
            </div>
            <div className="ai-stat__body">
              <span className="ai-stat__num">{configuredCount}</span>
              <span className="ai-stat__label">已配置平台</span>
            </div>
          </div>
          <div className="ai-stat ai-card-surface">
            <div className="ai-stat__icon ai-stat__icon--2">
              <StatIcon type="model" />
            </div>
            <div className="ai-stat__body">
              <span className="ai-stat__num">{totalModels}</span>
              <span className="ai-stat__label">可用模型</span>
            </div>
          </div>
          <div className="ai-stat ai-card-surface">
            <div className="ai-stat__icon ai-stat__icon--3">
              <StatIcon type="active" />
            </div>
            <div className="ai-stat__body">
              <span className="ai-stat__num">{providers.filter((p) => p.enabled).length}</span>
              <span className="ai-stat__label">已启用</span>
            </div>
          </div>
        </div>
      )}

      <div className="ai-layout">
        <section className="ai-card-surface ai-section">
          <div className="ai-card-head">
            <div>
              <h2 className="ai-section-title">已配置平台</h2>
              <p className="ai-section-sub">
                {configuredCount > 0 ? `${configuredCount} 个平台 · ${totalModels} 个模型` : '添加第一个平台开始使用'}
              </p>
            </div>
            <button className="ai-btn ai-btn--primary ai-btn--sm" onClick={openAdd} disabled={!presets.length}>
              <ShellIcon name="plus" size={14} strokeWidth={2.5} />
              添加平台
            </button>
          </div>
          <div className="ai-card-body">
            {loading ? (
              <div className="ai-empty">
                <p className="ai-empty__desc">加载中…</p>
              </div>
            ) : providers.length === 0 ? (
              <div className="ai-empty">
                <div className="ai-empty__illustration">
                  <EmptyIllustration />
                </div>
                <p className="ai-empty__title">还没有配置平台</p>
                <p className="ai-empty__desc">
                  点「添加平台」，选一个平台填入 API Key，系统会自动拉取该账号可用的模型供你选择。
                </p>
                <button className="ai-btn ai-btn--primary" onClick={openAdd}>
                  <ShellIcon name="plus" size={15} strokeWidth={2.5} />
                  添加第一个平台
                </button>
              </div>
            ) : (
              providers.map((p, i) => (
                <div
                  className={`ai-card${p.enabled ? '' : ' ai-card--off'}`}
                  key={i}
                  style={{ ['--brand' as string]: p.color }}
                >
                  <div className="ai-card__glow" aria-hidden="true" />
                  <div className="ai-card__top">
                    <div className="ai-brand">
                      <PlatformIcon id={p.platformId} size={22} />
                    </div>
                    <div className="ai-card__meta">
                      <p className="ai-card__name">
                        {p.platformName}
                        {p.enabled ? (
                          <span className="ai-badge ai-badge--on">已启用</span>
                        ) : (
                          <span className="ai-badge ai-badge--off">已停用</span>
                        )}
                        {p.allowFrontend && <span className="ai-badge ai-badge--front">前台可用</span>}
                      </p>
                      <div className="ai-card__url" title={p.baseURL}>
                        {p.baseURL}
                      </div>
                    </div>
                    <div className="ai-card__ops">
                      <button className="ai-icon" title="编辑" aria-label="编辑平台" onClick={() => openEdit(i)}>
                        <ShellIcon name="edit" size={15} strokeWidth={1.8} />
                      </button>
                      <button
                        className="ai-icon ai-icon--danger"
                        title="删除"
                        aria-label="删除平台"
                        onClick={() => remove(i)}
                      >
                        <ShellIcon name="trash2" size={15} strokeWidth={1.8} />
                      </button>
                    </div>
                  </div>

                  <div className="ai-card__section">
                    <div className="ai-section-label">
                      <span>可用模型（{p.modelIds?.length ?? 0}）</span>
                      <a className="ai-link" href={p.docs} target="_blank" rel="noreferrer">
                        文档 ↗
                      </a>
                    </div>
                    <div className="ai-chips">
                      {(p.modelIds ?? []).map((id) => (
                        <button
                          key={id}
                          className={`ai-chip${id === p.currentModelId ? ' ai-chip--current' : ''}`}
                          title={id === p.currentModelId ? '当前使用模型' : '点击切换为当前模型'}
                          onClick={() => update(i, { currentModelId: id })}
                        >
                          <span className="ai-chip__dot" /> {id}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="ai-card__foot">
                    <label className="ai-switch">
                      <input
                        type="checkbox"
                        checked={p.enabled}
                        onChange={(e) => update(i, { enabled: e.target.checked })}
                      />
                      <span className="ai-track" aria-hidden="true" />
                      <span className="ai-switch__label">启用此平台</span>
                    </label>
                    <label className="ai-current">
                      <span className="ai-current__label">当前模型</span>
                      <select
                        className="ai-select"
                        value={p.currentModelId}
                        onChange={(e) => update(i, { currentModelId: e.target.value })}
                      >
                        {(p.modelIds ?? []).map((id) => (
                          <option value={id} key={id}>
                            {id}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="ai-switch">
                      <input
                        type="checkbox"
                        checked={p.allowFrontend}
                        onChange={(e) => update(i, { allowFrontend: e.target.checked })}
                      />
                      <span className="ai-track" aria-hidden="true" />
                      <span className="ai-switch__label">允许前台调用</span>
                    </label>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="ai-card-surface ai-section ai-section--test">
          <div className="ai-card-head">
            <div>
              <h2 className="ai-section-title">在线测试</h2>
              <p className="ai-section-sub">配置已自动保存，可在此验证模型调用</p>
            </div>
          </div>
          <div className="ai-card-body">
            {!hasProviders ? (
              <div className="ai-test-empty">
                <div className="ai-test-empty__icon">
                  <ShellIcon name="plus" size={24} strokeWidth={1.6} />
                </div>
                <p className="ai-test-empty__title">暂无可测试的平台</p>
                <p className="ai-test-empty__desc">先在左侧添加并保存一个平台配置，即可在此发送测试请求。</p>
              </div>
            ) : (
              <div className="ai-test__flow">
                <div className="ai-tip">
                  <ShellIcon name="info" size={14} strokeWidth={2} />
                  <span>选好平台与模型，输入提示词后发送，可快速验证配置是否生效。</span>
                </div>
                <div className="ai-field">
                  <label className="ai-label">平台</label>
                  <select
                    className="ai-test-select"
                    value={testPlatform}
                    onChange={(e) => setTestPlatform(e.target.value)}
                  >
                    {providers.map((p, i) => (
                      <option value={p.platformId} key={i}>
                        {p.platformName}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="ai-field">
                  <label className="ai-label">模型（可切换）</label>
                  <select
                    className="ai-test-select"
                    value={testModel}
                    onChange={(e) => setTestModel(e.target.value)}
                    disabled={!testModel}
                  >
                    {(providers.find((p) => p.platformId === testPlatform)?.modelIds ?? []).map((id) => (
                      <option value={id} key={id}>
                        {id}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="ai-field">
                  <label className="ai-label" htmlFor="ai-prompt">
                    提示词
                  </label>
                  <textarea
                    id="ai-prompt"
                    className="ai-input"
                    rows={4}
                    value={testPrompt}
                    onChange={(e) => setTestPrompt(e.target.value)}
                    placeholder="输入要发送给模型的提示词…"
                  />
                </div>
                <button
                  className="ai-btn ai-btn--primary ai-btn--block"
                  onClick={() => void runTest()}
                  disabled={testing || !testPlatform}
                >
                  {testing ? (
                    <>
                      <ShellIcon name="loader" size={14} strokeWidth={2.5} />
                      调用中…
                    </>
                  ) : (
                    <>
                      <ShellIcon name="send" size={14} strokeWidth={2} />
                      发送测试
                    </>
                  )}
                </button>
                {testError && (
                  <div className="ai-result ai-result--err">
                    <div className="ai-result__head">
                      <ShellIcon name="close" size={13} /> 调用失败
                    </div>
                    <pre className="ai-result__body">{testError}</pre>
                  </div>
                )}
                {testResult && (
                  <div className="ai-result">
                    <div className="ai-result__head">
                      <ShellIcon name="ai" size={13} /> {testResult.model}
                      {testResult.latencyMs != null ? (
                        <span className="ai-result__latency">· {(testResult.latencyMs / 1000).toFixed(1)}s</span>
                      ) : null}
                    </div>
                    <pre className="ai-result__body">{testResult.content || '（空回复）'}</pre>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  )
}
