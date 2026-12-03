import { useState } from 'react'
import { X, KeyRound, CheckCircle2, AlertTriangle, Loader2, PlugZap } from 'lucide-react'
import type { LlmConfig, TestLlmResponse } from '../types/game'
import { loadLlmConfig, saveLlmConfig, testLlmApi } from '../api/client'

interface SettingsModalProps {
  open: boolean
  onClose: () => void
  onSaved: (cfg: LlmConfig) => void
}

const PRESETS = [
  { label: 'DeepSeek', url: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  { label: '硅基流动', url: 'https://api.siliconflow.cn/v1', model: 'Qwen/Qwen2.5-7B-Instruct' },
  { label: '通义千问', url: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus' },
  { label: '本地 Ollama', url: 'http://127.0.0.1:11434/v1', model: 'qwen2.5:7b' },
]

export function SettingsModal(props: SettingsModalProps) {
  const [cfg, setCfg] = useState<LlmConfig>(() => loadLlmConfig())
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<TestLlmResponse | null>(null)

  if (!props.open) return null

  const updateCfg = (next: LlmConfig) => {
    setCfg(next)
    setTestResult(null)
  }

  const handleTest = async () => {
    if (testing) return
    setTesting(true)
    setTestResult(null)
    try {
      const res = await testLlmApi(cfg)
      setTestResult(res)
    } catch {
      setTestResult({ ok: false, latency_ms: 0, model: cfg.model, message: '请求后端测试接口失败' })
    } finally {
      setTesting(false)
    }
  }

  const handleSave = () => {
    saveLlmConfig(cfg)
    props.onSaved(cfg)
    props.onClose()
  }

  const handleClear = () => {
    const empty = { base_url: '', api_key: '', model: '' }
    setCfg(empty)
    setTestResult(null)
    saveLlmConfig(empty)
    props.onSaved(empty)
    props.onClose()
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
      <div className="w-full max-w-md pixel-panel rounded-lg p-4 space-y-3 border border-amber-500/40">
        <div className="flex items-center justify-between pb-2 border-b border-slate-800">
          <span className="text-sm font-mono font-bold text-amber-300 flex items-center gap-1.5">
            <KeyRound className="w-4 h-4" />
            AIGC 引擎配置
          </span>
          <button type="button" onClick={props.onClose} className="text-slate-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => updateCfg({ ...cfg, base_url: p.url, model: p.model })}
              className="px-2 py-1 rounded text-[11px] font-mono bg-slate-800 border border-slate-700 hover:border-amber-400 text-slate-200 cursor-pointer"
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="space-y-2 text-xs font-mono">
          <div>
            <label className="text-slate-400 block mb-1">Base URL (留空则使用离线引擎)</label>
            <input
              type="text"
              value={cfg.base_url}
              onChange={(e) => updateCfg({ ...cfg, base_url: e.target.value })}
              placeholder="https://api.deepseek.com/v1"
              className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-slate-100 focus:outline-none focus:border-amber-400"
            />
          </div>
          <div>
            <label className="text-slate-400 block mb-1">API Key (仅存本地浏览器)</label>
            <input
              type="password"
              value={cfg.api_key}
              onChange={(e) => updateCfg({ ...cfg, api_key: e.target.value })}
              placeholder="sk-..."
              className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-slate-100 focus:outline-none focus:border-amber-400"
            />
          </div>
          <div>
            <label className="text-slate-400 block mb-1">Model</label>
            <input
              type="text"
              value={cfg.model}
              onChange={(e) => updateCfg({ ...cfg, model: e.target.value })}
              placeholder="deepseek-chat"
              className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-slate-100 focus:outline-none focus:border-amber-400"
            />
          </div>
        </div>

        {testResult && (
          <div
            className={`px-2.5 py-2 rounded text-[11px] font-mono border flex items-start gap-1.5 ${
              testResult.ok
                ? 'bg-emerald-950/60 border-emerald-500/50 text-emerald-200'
                : 'bg-rose-950/60 border-rose-500/50 text-rose-200'
            }`}
          >
            {testResult.ok ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
            )}
            <div className="min-w-0 break-all">
              {testResult.ok
                ? `${testResult.message} · ${testResult.latency_ms}ms (${testResult.model})`
                : testResult.message}
            </div>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-2">
          <button
            type="button"
            onClick={handleClear}
            className="px-2.5 py-1.5 rounded text-xs font-mono border border-slate-700 text-slate-300 hover:text-white cursor-pointer"
          >
            切回离线
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={testing || !cfg.base_url.trim() || !cfg.api_key.trim()}
              onClick={handleTest}
              className="px-3 py-1.5 rounded text-xs font-mono border border-sky-500/50 bg-sky-950/50 text-sky-200 hover:bg-sky-900/50 disabled:opacity-40 flex items-center gap-1 cursor-pointer"
            >
              {testing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <PlugZap className="w-3.5 h-3.5" />
              )}
              {testing ? '检测中...' : '测试连接'}
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="px-4 py-1.5 rounded text-xs font-mono font-bold bg-amber-500 text-slate-950 hover:bg-amber-400 cursor-pointer"
            >
              保存配置
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
