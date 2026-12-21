import React, { useState, useEffect, useRef, useCallback } from 'react'
import LandingPage from './components/LandingPage'

const PROVIDERS = [
  {
    id: 'gemini',
    name: 'Google Gemini',
    defaultModel: 'gemini-3.8-flash',
    requiresKey: true,
    requiresBaseUrl: false,
    models: [
      'gemini-3.8-flash',
      'gemini-3.5-flash-lite',
      'gemini-4-neon',
      'gemini-4-hydrogen'
    ]
  },
  {
    id: 'openai',
    name: 'OpenAI',
    defaultModel: 'gpt-4.1-mini',
    requiresKey: true,
    requiresBaseUrl: false,
    models: [
      'gpt-4.1-mini',
      'gpt-4o'
    ]
  },
  {
    id: 'anthropic',
    name: 'Anthropic',
    defaultModel: 'claude-sonnet-4-20250514',
    requiresKey: true,
    requiresBaseUrl: false,
    models: [
      'claude-sonnet-4-20250514',
      'claude-3-5-haiku-20241022'
    ]
  },
  {
    id: 'openrouter',
    name: 'OpenRouter (Free & Pro)',
    defaultModel: 'anthropic/claude-sonnet-4',
    requiresKey: true,
    requiresBaseUrl: false,
    models: [
      'anthropic/claude-sonnet-4',
      'openai/gpt-4o',
      'meta-llama/llama-4-maverick:free'
    ]
  },
  {
    id: 'groq',
    name: 'Groq',
    defaultModel: 'meta-llama/llama-4-scout-17b-16e-instruct',
    requiresKey: true,
    requiresBaseUrl: false,
    models: [
      'meta-llama/llama-4-scout-17b-16e-instruct'
    ]
  },
  {
    id: 'cloudflare',
    name: 'Cloudflare Workers AI',
    defaultModel: '@cf/meta/llama-4-scout-17b-16e-instruct',
    requiresKey: true,
    requiresBaseUrl: false,
    models: [
      '@cf/meta/llama-4-scout-17b-16e-instruct'
    ]
  },
  {
    id: 'ollama',
    name: 'Ollama (Local)',
    defaultModel: 'qwen2.5-vl',
    requiresKey: false,
    requiresBaseUrl: false,
    models: [
      'qwen2.5-vl'
    ]
  },
  {
    id: 'custom',
    name: 'Custom (OpenAI-Compatible)',
    defaultModel: '',
    requiresKey: false,
    requiresBaseUrl: true,
    models: []
  }
]

const ACTION_BADGE_MAP = {
  open_url: 'action-badge-browser',
  click: 'action-badge-browser',
  click_element: 'action-badge-browser',
  type_element: 'action-badge-browser',
  click_and_type: 'action-badge-browser',
  double_click: 'action-badge-browser',
  scroll: 'action-badge-browser',
  hotkey: 'action-badge-browser',
  type: 'action-badge-browser',
  key: 'action-badge-browser',
  bash: 'action-badge-code',
  write_file: 'action-badge-code',
  parallel_subtasks: 'action-badge-code',
  mcp_tool: 'action-badge-code',
  wait: 'action-badge-control',
  ask_human: 'action-badge-control',
  done: 'action-badge-done'
}

const STATUS_STYLES = {
  idle: {
    label: 'Idle · Ready',
    pill: 'bg-[#FAF9F6] text-[#4A4843] border-[#DCD9D2]',
    dot: 'bg-[#16A34A]',
    ping: false
  },
  planning: {
    label: 'Planning',
    pill: 'bg-[#D95D39]/10 text-[#D95D39] border-[#D95D39]/30',
    dot: 'bg-[#D95D39]',
    ping: true
  },
  running: {
    label: 'Running',
    pill: 'bg-emerald-500/10 text-emerald-800 border-emerald-600/20',
    dot: 'bg-[#16A34A]',
    ping: true
  },
  awaiting_approval: {
    label: 'Awaiting Approval',
    pill: 'bg-amber-500/10 text-amber-800 border-amber-600/20',
    dot: 'bg-amber-600',
    ping: false
  },
  paused: {
    label: 'Paused',
    pill: 'bg-amber-500/10 text-amber-800 border-amber-600/20',
    dot: 'bg-amber-600',
    ping: false
  },
  human_control: {
    label: 'Human Control',
    pill: 'bg-[#D95D39]/10 text-[#D95D39] border-[#D95D39]/40',
    dot: 'bg-[#D95D39]',
    ping: false
  },
  stuck: {
    label: 'Stuck',
    pill: 'bg-amber-500/10 text-amber-900 border-amber-600/30',
    dot: 'bg-amber-600',
    ping: false
  },
  done: {
    label: 'Done',
    pill: 'bg-emerald-500/10 text-emerald-800 border-emerald-600/20',
    dot: 'bg-[#16A34A]',
    ping: false
  },
  completed: {
    label: 'Done',
    pill: 'bg-emerald-500/10 text-emerald-800 border-emerald-600/20',
    dot: 'bg-[#16A34A]',
    ping: false
  },
  stopped: {
    label: 'Stopped',
    pill: 'bg-[#EBE9E3] text-[#4A4843] border-[#DCD9D2]',
    dot: 'bg-[#6E6B64]',
    ping: false
  },
  failed: {
    label: 'Failed',
    pill: 'bg-red-500/10 text-red-800 border-red-600/20',
    dot: 'bg-red-600',
    ping: false
  },
  error: {
    label: 'Failed',
    pill: 'bg-red-500/10 text-red-800 border-red-600/20',
    dot: 'bg-red-600',
    ping: false
  }
}

function parseCsvRows(text) {
  return String(text || '')
    .trim()
    .split(/\r?\n/)
    .slice(0, 100)
    .map((line) => {
      const cells = []
      let cur = ''
      let inQuotes = false
      for (let i = 0; i < line.length; i++) {
        const ch = line[i]
        if (ch === '"') inQuotes = !inQuotes
        else if (ch === ',' && !inQuotes) {
          cells.push(cur.trim())
          cur = ''
        } else cur += ch
      }
      cells.push(cur.trim())
      return cells
    })
}

function renderInlineMarkdown(text) {
  const parts = String(text || '').split(/(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)\s]+\))/g)
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={idx} className="font-semibold text-[#1A1917]">{part.slice(2, -2)}</strong>
    }
    if (part.startsWith('*') && part.endsWith('*') && !part.startsWith('**') && part.length > 2) {
      return <em key={idx} className="italic text-[#2C2B28]">{part.slice(1, -1)}</em>
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return <code key={idx} className="px-1.5 py-0.5 rounded bg-[#EBE9E3] font-mono text-[11px] text-[#1A1917]">{part.slice(1, -1)}</code>
    }
    const linkMatch = part.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/)
    if (linkMatch) {
      return (
        <a
          key={idx}
          href={linkMatch[2]}
          target="_blank"
          rel="noreferrer"
          className="text-[#D95D39] underline hover:text-[#b84a29]"
        >
          {linkMatch[1]}
        </a>
      )
    }
    return part
  })
}

function MarkdownContent({ content }) {
  const lines = String(content || '').split(/\r?\n/)
  const blocks = []
  let i = 0

  const isTableSep = (s) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(s)
  const isTableRow = (s) => s.includes('|') && s.trim().length > 1
  const splitRow = (s) => s.trim().replace(/^\|+|\|+$/g, '').split('|').map(c => c.trim())

  while (i < lines.length) {
    const line = lines[i]
    const trimmed = line.trim()

    if (!trimmed) {
      i++
      continue
    }

    if (trimmed.startsWith('```')) {
      const lang = trimmed.slice(3).trim()
      i++
      const codeLines = []
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i])
        i++
      }
      if (i < lines.length && lines[i].trim().startsWith('```')) i++
      blocks.push({ type: 'code', lang, code: codeLines.join('\n') })
      continue
    }

    if (isTableRow(trimmed) && i + 1 < lines.length && isTableSep(lines[i + 1])) {
      const header = splitRow(trimmed)
      i += 2
      const rows = []
      while (i < lines.length && lines[i].trim() && isTableRow(lines[i].trim()) && !isTableSep(lines[i])) {
        rows.push(splitRow(lines[i]))
        i++
      }
      blocks.push({ type: 'table', header, rows })
      continue
    }

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: 'hr' })
      i++
      continue
    }

    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/)
    if (headingMatch) {
      blocks.push({ type: 'heading', level: headingMatch[1].length, text: headingMatch[2] })
      i++
      continue
    }

    if (trimmed.startsWith('>')) {
      const quoteLines = []
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''))
        i++
      }
      blocks.push({ type: 'quote', text: quoteLines.join('\n') })
      continue
    }

    if (/^[-*+]\s+/.test(trimmed)) {
      const items = []
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*+]\s+/, ''))
        i++
      }
      blocks.push({ type: 'ul', items })
      continue
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items = []
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s+/, ''))
        i++
      }
      blocks.push({ type: 'ol', items })
      continue
    }

    const textLines = []
    while (i < lines.length) {
      const cur = lines[i]
      const ct = cur.trim()
      if (
        !ct ||
        ct.startsWith('```') ||
        ct.startsWith('>') ||
        /^(#{1,4})\s+/.test(ct) ||
        /^(-{3,}|\*{3,}|_{3,})$/.test(ct) ||
        /^[-*+]\s+/.test(ct) ||
        /^\d+\.\s+/.test(ct) ||
        (isTableRow(ct) && i + 1 < lines.length && isTableSep(lines[i + 1]))
      ) {
        break
      }
      textLines.push(cur)
      i++
    }
    if (textLines.length > 0) {
      blocks.push({ type: 'text', text: textLines.join('\n') })
    }
  }

  return (
    <div className="space-y-2.5 text-[13px] leading-relaxed text-[#1A1917]">
      {blocks.map((b, bIdx) => {
        if (b.type === 'table') {
          return (
            <div key={bIdx} className="overflow-x-auto rounded-lg border border-[#E4E2DD] bg-white">
              <table className="w-full text-left border-collapse text-[11px]">
                <thead>
                  <tr className="bg-[#FAF9F6] border-b border-[#E4E2DD]">
                    {b.header.map((h, hIdx) => (
                      <th key={hIdx} className="px-2.5 py-1.5 font-semibold text-[#1A1917] whitespace-nowrap">
                        {renderInlineMarkdown(h)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {b.rows.map((row, rIdx) => (
                    <tr key={rIdx} className="border-b border-[#F5F4F0] last:border-0">
                      {b.header.map((_, cIdx) => (
                        <td key={cIdx} className="px-2.5 py-1.5 text-[#2C2B28] align-top">
                          {renderInlineMarkdown(row[cIdx] ?? '')}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        }
        if (b.type === 'code') {
          return (
            <pre key={bIdx} className="rounded-lg bg-[#181A1F] text-slate-100 p-3 overflow-x-auto font-mono text-[11px] leading-relaxed">
              <code>{b.code}</code>
            </pre>
          )
        }
        if (b.type === 'heading') {
          const cls =
            b.level === 1
              ? 'text-sm font-semibold text-[#1A1917] pt-1'
              : b.level === 2
              ? 'text-[13px] font-semibold text-[#1A1917] pt-1'
              : 'text-xs font-semibold text-[#2C2B28] pt-0.5'
          return (
            <div key={bIdx} className={cls}>
              {renderInlineMarkdown(b.text)}
            </div>
          )
        }
        if (b.type === 'hr') {
          return <hr key={bIdx} className="border-0 border-t border-[#E4E2DD] my-2" />
        }
        if (b.type === 'quote') {
          return (
            <blockquote key={bIdx} className="border-l-2 border-[#DCD9D2] pl-3 text-[#4A4843] whitespace-pre-wrap break-words">
              {renderInlineMarkdown(b.text)}
            </blockquote>
          )
        }
        if (b.type === 'ul') {
          return (
            <ul key={bIdx} className="list-disc pl-5 space-y-1 text-[#1A1917]">
              {b.items.map((item, idx) => (
                <li key={idx} className="break-words">{renderInlineMarkdown(item)}</li>
              ))}
            </ul>
          )
        }
        if (b.type === 'ol') {
          return (
            <ol key={bIdx} className="list-decimal pl-5 space-y-1 text-[#1A1917]">
              {b.items.map((item, idx) => (
                <li key={idx} className="break-words">{renderInlineMarkdown(item)}</li>
              ))}
            </ol>
          )
        }
        return (
          <div key={bIdx} className="whitespace-pre-wrap break-words">
            {renderInlineMarkdown(b.text)}
          </div>
        )
      })}
    </div>
  )
}

function FilePreviewBody({ file }) {
  const name = (file?.name || '').toLowerCase()
  const content = file?.content || ''
  if (name.endsWith('.csv')) {
    const rows = parseCsvRows(content)
    if (rows.length > 0) {
      return (
        <div className="overflow-x-auto max-h-64 overflow-y-auto bg-white">
          <table className="w-full text-left border-collapse font-mono text-[11px]">
            <thead>
              <tr className="bg-[#FAF9F6] border-b border-[#E4E2DD] sticky top-0">
                {rows[0].map((col, i) => (
                  <th key={i} className="px-2.5 py-1.5 font-semibold text-[#1A1917] whitespace-nowrap">{col}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.slice(1).map((r, rIdx) => (
                <tr key={rIdx} className="border-b border-[#F5F4F0] last:border-0">
                  {r.map((cell, cIdx) => (
                    <td key={cIdx} className="px-2.5 py-1 text-[#2C2B28]">{cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
    }
  }
  if (name.endsWith('.html') || name.endsWith('.htm')) {
    return (
      <iframe
        title={file.name}
        srcDoc={content}
        sandbox=""
        className="w-full h-64 bg-white border-0 block"
      />
    )
  }
  if (name.endsWith('.md')) {
    return (
      <div className="p-3 bg-white max-h-64 overflow-y-auto">
        <MarkdownContent content={content} />
      </div>
    )
  }
  if (name.endsWith('.json')) {
    let pretty = content
    try {
      pretty = JSON.stringify(JSON.parse(content), null, 2)
    } catch {
      // keep raw
    }
    return (
      <pre className="p-3 text-xs font-mono bg-[#181A1F] text-slate-100 overflow-x-auto max-h-64 overflow-y-auto m-0 whitespace-pre-wrap break-words">
        {pretty}
      </pre>
    )
  }
  if (/\.(png|jpe?g|gif|webp|svg)$/i.test(name) && content.startsWith('data:image/')) {
    return (
      <div className="p-3 bg-[#FAF9F6] flex justify-center max-h-64 overflow-y-auto">
        <img src={content} alt={file.name} className="max-h-56 rounded border border-[#E4E2DD]" />
      </div>
    )
  }
  return (
    <pre className="p-3 text-xs font-mono bg-[#181A1F] text-slate-100 overflow-x-auto max-h-64 overflow-y-auto m-0 whitespace-pre-wrap break-words">
      {content}
    </pre>
  )
}

const HISTORY_STORAGE_KEY = 'ai_vd_run_history_v2'

function formatActionableError(rawError, providerName, modelName) {
  const raw = String(rawError || 'Unknown error').trim()
  const lower = raw.toLowerCase()
  let summary = 'The agent run encountered an unexpected error from your AI provider.'
  let action = 'Click In Terminal to inspect the raw error, or switch models in Settings (⚙) and send a new message to retry.'

  if (lower.includes('401') || lower.includes('invalid api key') || lower.includes('unauthorized') || lower.includes('api_key_invalid') || lower.includes('api key required')) {
    summary = 'Authentication failed: the API key is missing, expired, or invalid for this provider.'
    action = 'Open Settings (⚙), paste a valid API key for the selected provider, or switch to a provider configured in .env.'
  } else if (
    lower.includes('429') ||
    lower.includes('rate_limit') ||
    lower.includes('rate limit') ||
    lower.includes('quota') ||
    lower.includes('too many requests') ||
    lower.includes('resource_exhausted')
  ) {
    summary = 'Your AI provider is temporarily rate-limiting requests on this model. Wait a minute or switch to another model in Settings.'
    action = ''
  } else if (
    lower.includes('502') ||
    lower.includes('503') ||
    lower.includes('504') ||
    lower.includes('overloaded') ||
    lower.includes('capacity') ||
    lower.includes('high demand') ||
    lower.includes('unavailable')
  ) {
    summary = 'Your selected AI model is experiencing high demand right now. Try again in a moment or switch to another provider.'
    action = ''
  } else if (
    lower.includes('context_length') ||
    lower.includes('max_tokens') ||
    lower.includes('maximum context') ||
    lower.includes('too large') ||
    lower.includes('token limit')
  ) {
    summary = "This session got too long for the model's memory limit. Start a new run or switch to a model with a larger context window."
    action = ''
  } else if (lower.includes('404') || lower.includes('not found') || lower.includes('does not exist')) {
    summary = 'The selected model was not found or is not available on this provider.'
    action = 'Open Settings (⚙) and choose a valid model from the dropdown or verify the Custom model ID.'
  } else if (lower.includes('content must be a string') || lower.includes('does not support image') || lower.includes('400') || lower.includes('bad request') || lower.includes('invalid_request')) {
    summary = 'This model rejected the request because it may not support images or one of the active settings.'
    action = 'Switch to a vision-capable model in Settings (⚙) or retry with a compatible model.'
  } else if (lower.includes('timeout') || lower.includes('stalled')) {
    summary = 'The model took too long to respond and timed out.'
    action = 'Retry the request, increase Stall Timeout in Settings (⚙), or try a faster model.'
  } else if (lower.includes('screenshot failed') || lower.includes('sandbox')) {
    summary = 'Could not capture a frame from the sandbox desktop.'
    action = 'Click Reset to heal the :99 desktop session, then send your task again.'
  }

  return {
    summary,
    action,
    provider: providerName || 'Unknown',
    model: modelName || 'Unknown',
    raw
  }
}

function ActionableErrorCard({ error, providerName, modelName, onOpenSettings, onShowInTerminal, compact = false }) {
  const info = formatActionableError(error, providerName, modelName)
  return (
    <div className="rounded-xl border border-red-200 bg-red-50/90 p-3 text-xs text-red-950 space-y-2">
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-0.5 min-w-0">
          <div className="font-semibold text-red-900 leading-snug">{info.summary}</div>
          <div className="text-[11px] font-mono text-red-800/80">
            {info.provider} · {info.model}
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {onShowInTerminal && (
            <button
              type="button"
              onClick={() => onShowInTerminal(info.raw, info.provider, info.model)}
              className="px-2.5 py-1 rounded-lg bg-white hover:bg-red-100 border border-red-200 text-[11px] font-mono text-red-900 transition-colors whitespace-nowrap"
              title="Inspect raw error details in the Workbench Terminal"
            >
              In Terminal
            </button>
          )}
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="px-2.5 py-1 rounded-lg bg-white hover:bg-red-100 border border-red-200 text-[11px] font-medium text-red-900 transition-colors whitespace-nowrap"
            >
              Open Settings ⚙
            </button>
          )}
        </div>
      </div>
      {!compact && info.action && (
        <p className="text-[11px] text-red-900 leading-relaxed m-0">{info.action}</p>
      )}
    </div>
  )
}

function formatDuration(seconds) {
  const total = Math.max(0, Math.floor(seconds || 0))
  const mins = String(Math.floor(total / 60)).padStart(2, '0')
  const secs = String(total % 60).padStart(2, '0')
  return `${mins}:${secs}`
}

function formatBytes(bytes) {
  if (bytes == null) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function formatTime(ts) {
  if (!ts) return ''
  const ms = ts > 1e12 ? ts : ts * 1000
  return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

function MilestonePlan({ plan, isRunning = false }) {
  if (!plan || plan.length === 0) return null
  const doneCount = plan.filter(m => m.status === 'done').length
  const pct = Math.round((doneCount / plan.length) * 100)

  return (
    <div className="rounded-xl border border-[#E4E2DD] bg-white p-3 shadow-[0_1px_2px_rgba(26,25,23,0.05)] space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6E6B64]">
          Milestone Plan
        </span>
        <span className="text-[11px] font-mono tabular-nums text-[#6E6B64]">
          <strong className="text-[#1A1917]">{doneCount}</strong>/{plan.length}
        </span>
      </div>

      <div className="h-1.5 w-full rounded-full bg-[#F5F4F0] overflow-hidden">
        <div
          className="h-full rounded-full bg-emerald-600 transition-all duration-500"
          style={{ width: `${pct}%` }}
        />
      </div>

      <div className="space-y-1.5 pt-0.5">
        {plan.map((item, idx) => (
          <div key={`${idx}-${item.title}`} className="flex items-start gap-2 text-xs">
            {item.status === 'done' ? (
              <svg className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
            ) : item.status === 'active' ? (
              <span className="mt-1.5 ml-1 mr-0.5 relative flex h-2 w-2 shrink-0">
                {isRunning && (
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-500 opacity-75" />
                )}
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-600" />
              </span>
            ) : (
              <span className="mt-1.5 ml-1 mr-0.5 h-2 w-2 shrink-0 rounded-full bg-[#DCD9D2]" />
            )}
            <span
              className={`leading-snug ${
                item.status === 'done'
                  ? 'text-[#8C887F] line-through'
                  : item.status === 'active'
                  ? 'text-[#1A1917] font-medium'
                  : 'text-[#6E6B64]'
              }`}
            >
              {item.title}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

function ScratchpadBadge({ scratchpad }) {
  const [open, setOpen] = useState(false)
  if (!scratchpad || Object.keys(scratchpad).length === 0) return null
  const count = Object.keys(scratchpad).length

  return (
    <div className="rounded-xl border border-[#E4E2DD] bg-[#F5F4F0] overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className="w-full px-3 py-2 flex items-center justify-between text-xs hover:bg-[#EBE9E3] transition-colors"
      >
        <div className="flex items-center gap-2">
          <span className="rounded-md bg-white border border-[#E4E2DD] px-2 py-0.5 text-[10px] font-mono font-semibold text-[#2C2B28]">
            SCRATCHPAD
          </span>
          <span className="text-[#2C2B28] text-[11px] font-medium">
            {count} saved {count === 1 ? 'note' : 'notes'}
          </span>
        </div>
        <span className="text-[11px] font-mono text-[#6E6B64]">{open ? 'Hide' : 'Inspect'}</span>
      </button>
      {open && (
        <pre className="border-t border-[#E4E2DD] bg-white p-3 text-[11px] font-mono text-[#1A1917] overflow-x-auto max-h-44 overflow-y-auto m-0 whitespace-pre-wrap break-words">
          {JSON.stringify(scratchpad, null, 2)}
        </pre>
      )}
    </div>
  )
}

function StepCard({ step, primaryModel, onInspectImage, isLast, hasCheckpoint, canRewind, rewindingStep, onRewind }) {
  const isErrorExit = step.exit_code !== null && step.exit_code !== undefined && step.exit_code !== 0
  const hasTerminal =
    step.action === 'bash' ||
    (step.exit_code !== null && step.exit_code !== undefined) ||
    Boolean(step.stdout) ||
    Boolean(step.stderr)

  const [terminalOpen, setTerminalOpen] = useState(isErrorExit)
  const [thumbExpanded, setThumbExpanded] = useState(false)
  const [copiedCmd, setCopiedCmd] = useState(false)

  useEffect(() => {
    if (isErrorExit) setTerminalOpen(true)
  }, [isErrorExit])

  const copyCommand = async () => {
    if (!step.text) return
    try {
      await navigator.clipboard.writeText(step.text)
      setCopiedCmd(true)
      setTimeout(() => setCopiedCmd(false), 1500)
    } catch {
      // ignore
    }
  }

  const badgeClass = ACTION_BADGE_MAP[step.action] || 'action-badge-control'
  const isFallback = Boolean(
    step.model_used &&
      primaryModel &&
      step.model_used !== primaryModel &&
      step.model_used !== 'skill-replay'
  )

  let metaChip = null
  if (step.action === 'click_element' && step.element_id) {
    metaChip = step.element_id
  } else if (step.action === 'write_file' && step.path) {
    metaChip = step.path
  } else if (step.action === 'open_url' && (step.url || step.text)) {
    metaChip = step.url || step.text
  } else if (step.action === 'parallel_subtasks' && Array.isArray(step.subtasks)) {
    metaChip = `${step.subtasks.length} sub-agents`
  } else if (step.action === 'mcp_tool' && step.mcp_tool) {
    metaChip = `${step.mcp_server ? `${step.mcp_server}.` : ''}${step.mcp_tool}`
  } else if (step.action === 'click_and_type' && step.x != null && step.y != null) {
    metaChip = `(${step.x}, ${step.y}) → "${step.text?.slice(0, 20) || ''}"`
  } else if ((step.action === 'click' || step.action === 'double_click') && step.x != null && step.y != null) {
    metaChip = `(${step.x}, ${step.y})`
  } else if (step.action === 'hotkey' && (step.keys || step.key)) {
    metaChip = step.keys || step.key
  } else if (step.action === 'key' && step.key) {
    metaChip = step.key
  } else if (step.action === 'type' && step.text) {
    metaChip = step.text.length > 30 ? `${step.text.slice(0, 30)}…` : step.text
  } else if (step.action === 'scroll') {
    metaChip = `${step.direction || step.text || 'down'} ×${step.amount ?? 3}`
  }

  return (
    <div className="relative pl-4">
      {!isLast && (
        <span className="absolute left-[5px] top-4 bottom-[-10px] w-px bg-[#E4E2DD]" />
      )}
      <span
        className={`absolute left-[2.5px] top-3.5 h-1.5 w-1.5 rounded-full ${
          isErrorExit
            ? 'bg-red-500'
            : step.action === 'done'
            ? 'bg-emerald-600'
            : 'bg-[#8C887F]'
        }`}
      />

      <div
        className={`rounded-xl border bg-[#FAF9F6] p-3 transition-colors ${
          isErrorExit ? 'border-red-300' : 'border-[#EAE8E2] hover:border-[#DCD9D2]'
        }`}
      >
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-[11px] font-mono tabular-nums font-semibold text-[#8C887F]">
              #{step.step}
            </span>
            <span className={`action-badge ${badgeClass}`}>{step.action}</span>
            {metaChip && (
              <span
                title={metaChip}
                className="truncate rounded-md bg-white px-1.5 py-0.5 text-[11px] font-mono text-[#2C2B28] border border-[#E4E2DD]"
              >
                {metaChip}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {(hasCheckpoint || step.has_checkpoint) && onRewind && (
              <button
                type="button"
                disabled={!canRewind || rewindingStep === step.step}
                onClick={() => onRewind(step.step)}
                title={`Rewind /workspace to Step #${step.step}`}
                className="rounded-md px-1.5 py-0.5 text-[10px] font-mono bg-white hover:bg-[#F5F4F0] text-[#1A1917] border border-[#DCD9D2] disabled:opacity-40 transition-colors"
              >
                {rewindingStep === step.step ? 'Rewinding…' : '↺ Rewind'}
              </button>
            )}
            {isFallback && (
              <span className="rounded-md px-1.5 py-0.5 text-[10px] font-mono bg-amber-50 text-amber-800 border border-amber-200">
                {step.model_used}
              </span>
            )}
            {step.exit_code !== null && step.exit_code !== undefined && (
              <span
                className={`rounded-md px-1.5 py-0.5 text-[10px] font-mono font-semibold border ${
                  isErrorExit
                    ? 'bg-red-50 text-red-700 border-red-200'
                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                }`}
              >
                exit {step.exit_code}
              </span>
            )}
          </div>
        </div>

        {step.thought && (
          <p className="text-xs leading-relaxed text-[#2C2B28]">{step.thought}</p>
        )}

        {step.action === 'bash' && step.text && (
          <div className="mt-2 relative rounded-lg bg-[#181A1F] px-2.5 py-1.5 pr-14 font-mono text-xs text-slate-100 overflow-x-auto whitespace-pre-wrap break-all">
            <span>$ {step.text}</span>
            <button
              type="button"
              onClick={copyCommand}
              className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[10px] font-sans text-slate-200 transition-colors"
            >
              {copiedCmd ? 'Copied' : 'Copy'}
            </button>
          </div>
        )}

        {hasTerminal && (step.stdout || step.stderr) && (
          <div className="mt-2 rounded-lg bg-[#181A1F] text-slate-100 overflow-hidden">
            <button
              type="button"
              onClick={() => setTerminalOpen(o => !o)}
              className="w-full flex items-center justify-between px-2.5 py-1.5 text-[11px] text-slate-300 hover:text-white bg-white/5"
            >
              <span>Terminal Output</span>
              <span className="font-mono text-[10px]">{terminalOpen ? 'Hide' : 'Show'}</span>
            </button>
            {terminalOpen && (
              <div className="border-t border-white/10 px-2.5 py-2 font-mono text-xs space-y-1 max-h-44 overflow-y-auto tabular-nums">
                {step.stdout && (
                  <pre className="whitespace-pre-wrap break-words text-slate-100 m-0">{step.stdout}</pre>
                )}
                {step.stderr && (
                  <pre className="whitespace-pre-wrap break-words text-red-300 m-0">{step.stderr}</pre>
                )}
              </div>
            )}
          </div>
        )}

        <div className="mt-2 flex items-center justify-between">
          {step.screenshot_thumb ? (
            <button
              type="button"
              onClick={() => setThumbExpanded(e => !e)}
              className="text-[11px] font-medium text-[#6E6B64] hover:text-[#1A1917] transition-colors"
            >
              {thumbExpanded ? '▾ Hide Screenshot' : '▸ Step Screenshot'}
            </button>
          ) : (
            <span />
          )}
          {step.timestamp && (
            <span className="text-[10px] font-mono tabular-nums text-[#8C887F]">
              {formatTime(step.timestamp)}
            </span>
          )}
        </div>

        {thumbExpanded && step.screenshot_thumb && (
          <img
            src={`data:image/jpeg;base64,${step.screenshot_thumb}`}
            alt={`Step ${step.step} screenshot`}
            onClick={() => onInspectImage(`data:image/jpeg;base64,${step.screenshot_thumb}`, step.step)}
            className="mt-2 w-full rounded-lg border border-[#E4E2DD] cursor-zoom-in hover:border-[#1A1917] transition-colors"
          />
        )}
      </div>
    </div>
  )
}

function parseWorkspaceHash(hashStr) {
  const h = typeof hashStr === 'string' ? hashStr : ''
  const isWs = h === '#/workspace' || h.startsWith('#/workspace?')
  let prompt = ''
  if (isWs && h.includes('?')) {
    try {
      const qs = h.slice(h.indexOf('?') + 1)
      prompt = new URLSearchParams(qs).get('prompt') || ''
    } catch {
      prompt = ''
    }
  }
  return { isWs, prompt }
}

function App() {
  const [view, setView] = useState(() => {
    if (typeof window !== 'undefined') {
      const { isWs } = parseWorkspaceHash(window.location.hash)
      if (isWs) return 'workspace'
    }
    return 'landing'
  })
  const [isAgentPanelOpen, setIsAgentPanelOpen] = useState(true)
  const [providerCatalog, setProviderCatalog] = useState(PROVIDERS)
  const [provider, setProvider] = useState(() => {
    try {
      const saved = localStorage.getItem('ai_vd_active_provider') || localStorage.getItem('ai_vd_provider')
      if (saved && PROVIDERS.some(p => p.id === saved)) return saved
    } catch {
      // ignore
    }
    return 'gemini'
  })
  const [model, setModel] = useState(() => {
    try {
      const savedProv = localStorage.getItem('ai_vd_active_provider') || localStorage.getItem('ai_vd_provider') || 'gemini'
      const p = PROVIDERS.find(item => item.id === savedProv) || PROVIDERS[0]
      const savedMod = localStorage.getItem(`ai_vd_model_${p.id}`) || localStorage.getItem('ai_vd_active_model')
      return savedMod || p.defaultModel
    } catch {
      return 'gemini-3.8-flash'
    }
  })
  const [customModelMode, setCustomModelMode] = useState(false)
  const [customBaseUrl, setCustomBaseUrl] = useState(() => {
    try {
      return localStorage.getItem('ai_vd_custom_base_url') || ''
    } catch {
      return ''
    }
  })
  const [cloudflareAccountId, setCloudflareAccountId] = useState(() => {
    try {
      return localStorage.getItem('ai_vd_cloudflare_account_id') || ''
    } catch {
      return ''
    }
  })
  const [activeModel, setActiveModel] = useState(() => {
    try {
      const savedProv = localStorage.getItem('ai_vd_active_provider') || localStorage.getItem('ai_vd_provider') || 'gemini'
      const p = PROVIDERS.find(item => item.id === savedProv) || PROVIDERS[0]
      return localStorage.getItem(`ai_vd_model_${p.id}`) || localStorage.getItem('ai_vd_active_model') || p.defaultModel
    } catch {
      return 'gemini-3.8-flash'
    }
  })
  const [apiKey, setApiKey] = useState('')
  const [chatInput, setChatInput] = useState(() => {
    if (typeof window !== 'undefined') {
      return parseWorkspaceHash(window.location.hash).prompt || ''
    }
    return ''
  })
  const [chatMessages, setChatMessages] = useState([])
  const [sendingChat, setSendingChat] = useState(false)
  const [status, setStatus] = useState('idle')
  const [steps, setSteps] = useState([])
  const [stepsExpanded, setStepsExpanded] = useState(true)
  const [plan, setPlan] = useState([])
  const [scratchpad, setScratchpad] = useState({})
  const [humanRequest, setHumanRequest] = useState(null)
  const [finalSummary, setFinalSummary] = useState(null)
  const [lastError, setLastError] = useState(null)
  const [elapsedSeconds, setElapsedSeconds] = useState(0)
  const [showApiKey, setShowApiKey] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsTab, setSettingsTab] = useState('models')
  const [mcpAddOpen, setMcpAddOpen] = useState(false)
  const [splitPct, setSplitPct] = useState(() => {
    try {
      const saved = parseFloat(localStorage.getItem('ai_vd_split_pct') || '65')
      return Number.isFinite(saved) ? Math.min(78, Math.max(42, saved)) : 65
    } catch {
      return 65
    }
  })
  const [isResizingSplit, setIsResizingSplit] = useState(false)
  const splitContainerRef = useRef(null)
  const [activeTab, setActiveTab] = useState('studio')
  const [copiedSummary, setCopiedSummary] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [vncKey, setVncKey] = useState(0)
  const [vncError, setVncError] = useState(false)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [lightbox, setLightbox] = useState(null)
  const [ripple, setRipple] = useState(null)

  const [files, setFiles] = useState([])
  const [filesLoading, setFilesLoading] = useState(false)
  const [previewFile, setPreviewFile] = useState(null)
  const [fileBadges, setFileBadges] = useState({})
  const [skills, setSkills] = useState([])
  const [skillNameInput, setSkillNameInput] = useState('')
  const [savingSkill, setSavingSkill] = useState(false)
  const [skillDoc, setSkillDoc] = useState(null)
  const [savingSkillDoc, setSavingSkillDoc] = useState(false)
  const [savingMd, setSavingMd] = useState(false)
  const [savedMdPath, setSavedMdPath] = useState('')
  const [browserContext, setBrowserContext] = useState(null)
  const [browserCtxOpen, setBrowserCtxOpen] = useState(false)
  const [envKeyStatus, setEnvKeyStatus] = useState({})
  const [liveModelsByProvider, setLiveModelsByProvider] = useState({})
  const [modelsLiveStatus, setModelsLiveStatus] = useState({})
  const [modelsLoading, setModelsLoading] = useState(false)
  const providerRef = useRef(provider)
  const modelFetchSeqRef = useRef(0)
  const intentionalWsCloseRef = useRef(false)
  const activeSessionIdRef = useRef('')
  useEffect(() => {
    providerRef.current = provider
  }, [provider])
  const [llmTimeout, setLlmTimeout] = useState(() => localStorage.getItem('ai_vd_llm_timeout') || '60')
  const [backendHealth, setBackendHealth] = useState('checking')
  const [copiedQuickstart, setCopiedQuickstart] = useState(false)
  const [persistedStepCount, setPersistedStepCount] = useState(0)
  const [handoffNote, setHandoffNote] = useState('')
  const [restartingBidi, setRestartingBidi] = useState(false)
  const [showJumpLatest, setShowJumpLatest] = useState(false)
  const [uploadedChips, setUploadedChips] = useState([])
  const [uploadingFiles, setUploadingFiles] = useState(false)
  const [composerDragOver, setComposerDragOver] = useState(false)
  const [filesDragOver, setFilesDragOver] = useState(false)
  const [workbenchOpen, setWorkbenchOpen] = useState(false)
  const [workbenchTab, setWorkbenchTab] = useState('terminal')
  const [termInput, setTermInput] = useState('')
  const [termRunning, setTermRunning] = useState(false)
  const [termLogs, setTermLogs] = useState([])
  const [termHistory, setTermHistory] = useState([])
  const [termHistIdx, setTermHistIdx] = useState(-1)
  const [editorFile, setEditorFile] = useState(null)
  const [editorLoading, setEditorLoading] = useState(false)
  const [editorSaving, setEditorSaving] = useState(false)
  const [editorStatusMsg, setEditorStatusMsg] = useState('')
  const [checkpointSteps, setCheckpointSteps] = useState(() => new Set())
  const [rewindingStep, setRewindingStep] = useState(null)
  const [rewindBanner, setRewindBanner] = useState('')
  const [schedules, setSchedules] = useState([])
  const [scheduleRuns, setScheduleRuns] = useState([])
  const [scheduleIntervals, setScheduleIntervals] = useState({})
  const [copiedWebhookId, setCopiedWebhookId] = useState('')
  const [mcpServers, setMcpServers] = useState([])
  const [mcpTestingId, setMcpTestingId] = useState('')
  const [mcpSaving, setMcpSaving] = useState(false)
  const [mcpForm, setMcpForm] = useState({ name: '', transport: 'http', url: '', command: '', args: '', auth_header: '', env_text: '' })
  const [archivedRunsBySummaryId, setArchivedRunsBySummaryId] = useState({})

  useEffect(() => {
    if (!isResizingSplit) return
    const prevCursor = document.body.style.cursor
    const prevSelect = document.body.style.userSelect
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'

    const onPointerMove = (e) => {
      const el = splitContainerRef.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      if (!rect.width) return
      const rawPct = ((e.clientX - rect.left) / rect.width) * 100
      const clamped = Math.min(78, Math.max(42, rawPct))
      setSplitPct(clamped)
    }
    const onPointerUp = () => {
      setIsResizingSplit(false)
      setSplitPct((cur) => {
        try {
          localStorage.setItem('ai_vd_split_pct', String(Math.round(cur * 10) / 10))
        } catch {
          // ignore
        }
        return cur
      })
    }
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    return () => {
      document.body.style.cursor = prevCursor
      document.body.style.userSelect = prevSelect
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
    }
  }, [isResizingSplit])
  const stepsRef = useRef(steps)
  useEffect(() => {
    stepsRef.current = steps
  }, [steps])
  const fileUploadInputRef = useRef(null)
  const termEndRef = useRef(null)

  const [runHistory, setRunHistory] = useState(() => {
    try {
      const raw = localStorage.getItem(HISTORY_STORAGE_KEY)
      return raw ? JSON.parse(raw) : []
    } catch {
      return []
    }
  })

  const wsRef = useRef(null)
  const reconnectTimeoutRef = useRef(null)
  const studioScrollRef = useRef(null)
  const studioEndRef = useRef(null)
  const isNearBottomRef = useRef(true)
  const forceScrollRef = useRef(false)
  const desktopContainerRef = useRef(null)
  const chatTextareaRef = useRef(null)
  const composerInputRef = chatTextareaRef
  const rippleTimerRef = useRef(null)
  const fileBaselineRef = useRef(null)
  const filePreviewRef = useRef(null)
  const lastSyncedClipboardRef = useRef('')
  const vncHoveredRef = useRef(false)
  const runMetaRef = useRef({ goal: '', model: 'gemini-3.5-flash-lite', elapsed: 0, steps: 0 })

  const triggerRipple = useCallback((stepData) => {
    if (!['click', 'double_click', 'click_element', 'click_and_type'].includes(stepData.action)) return
    if (stepData.x == null || stepData.y == null) return
    if (rippleTimerRef.current) clearTimeout(rippleTimerRef.current)
    const label =
      stepData.action === 'click_element' && stepData.element_id
        ? `${stepData.action} · ${stepData.element_id}`
        : stepData.action
    setRipple({
      x: Math.max(0, Math.min(1000, stepData.x)),
      y: Math.max(0, Math.min(1000, stepData.y)),
      label,
      id: Date.now()
    })
    rippleTimerRef.current = setTimeout(() => setRipple(null), 1200)
  }, [])

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        if (view === 'workspace') {
          e.preventDefault()
          setActiveTab('studio')
          setTimeout(() => chatTextareaRef.current?.focus(), 0)
        }
      } else if (e.key === 'Escape') {
        if (lightbox) setLightbox(null)
        else if (settingsOpen) setSettingsOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [view, lightbox, settingsOpen])

  useEffect(() => {
    const lastUserMsg = [...chatMessages].reverse().find(m => m.role === 'user')?.content || ''
    runMetaRef.current = {
      goal: lastUserMsg,
      model: activeModel || model,
      elapsed: elapsedSeconds,
      steps: steps.length
    }
  }, [chatMessages, model, activeModel, elapsedSeconds, steps.length])

  const isRealUiKey = (val) => {
    const s = (val || '').trim()
    return s.length >= 8 && !s.includes('•') && !s.includes('****')
  }

  const [modelTesting, setModelTesting] = useState(false)
  const [modelTestResult, setModelTestResult] = useState(null)

  const handleTestModel = async () => {
    if (modelTesting) return
    setModelTesting(true)
    setModelTestResult(null)
    try {
      const res = await fetch('/api/models/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider,
          model: model,
          api_key: apiKey || '',
          base_url: provider === 'custom' ? customBaseUrl.trim() : '',
          account_id: provider === 'cloudflare' ? cloudflareAccountId.trim() : ''
        })
      })
      const data = await res.json()
      setModelTestResult(data)
    } catch (err) {
      setModelTestResult({ ok: false, error: err?.message || 'Test request failed' })
    } finally {
      setModelTesting(false)
    }
  }

  const fetchLiveModelsForProvider = useCallback(async (prov, keyOverride, baseUrlOverride = '', accountIdOverride = '') => {
    const seq = ++modelFetchSeqRef.current
    setModelsLoading(true)
    try {
      const res = await fetch('/api/providers/models', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: prov,
          api_key: keyOverride || '',
          base_url: prov === 'custom' ? (baseUrlOverride || '').trim() : '',
          account_id: prov === 'cloudflare' ? (accountIdOverride || '').trim() : ''
        })
      })
      if (!res.ok || seq !== modelFetchSeqRef.current) return
      const data = await res.json()
      if (seq !== modelFetchSeqRef.current) return
      const list = Array.isArray(data.models) ? data.models : []
      if (list.length > 0) {
        setLiveModelsByProvider(prev => ({ ...prev, [prov]: list }))
      }
      setModelsLiveStatus(prev => ({
        ...prev,
        [prov]: { live: Boolean(data.live), keySource: data.key_source, error: data.error }
      }))

      // Never overwrite user-entered custom endpoint IDs
      if (data.live && list.length > 0 && providerRef.current === prov && prov !== 'custom') {
        const curSaved = localStorage.getItem(`ai_vd_model_${prov}`) || ''
        const p = providerCatalog.find(item => item.id === prov)
        const curEffective = curSaved || p?.defaultModel || list[0]
        if (!list.includes(curEffective) && !curEffective.includes(':free')) {
          const fallback = p?.defaultModel && list.includes(p.defaultModel) ? p.defaultModel : list[0]
          localStorage.setItem(`ai_vd_model_${prov}`, fallback)
          setModel(fallback)
          setActiveModel(fallback)
          setCustomModelMode(false)
        }
      }
    } catch {
    } finally {
      if (seq === modelFetchSeqRef.current) {
        setModelsLoading(false)
      }
    }
  }, [providerCatalog])

  useEffect(() => {
    setModelTestResult(null)
  }, [provider, model, apiKey, customBaseUrl, cloudflareAccountId])

  const isLocalHost =
    typeof window !== 'undefined' &&
    ['localhost', '127.0.0.1'].includes(window.location.hostname)
  const novncBaseUrl = (
    import.meta.env.VITE_NOVNC_URL ||
    `http://${typeof window !== 'undefined' ? window.location.hostname : 'localhost'}:6080`
  ).replace(/\/+$/, '')

  useEffect(() => {
    if (!isLocalHost || view !== 'workspace') return
    fetch('/api/providers')
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        if (!Array.isArray(data?.providers) || data.providers.length === 0) return
        const mapped = data.providers.map(p => ({
          id: p.id,
          name: p.name,
          badge: p.badge || '',
          requiresKey: p.requires_key !== false,
          requiresBaseUrl: Boolean(p.requires_base_url),
          defaultModel: p.default_model || '',
          models: Array.isArray(p.models) ? p.models : []
        }))
        setProviderCatalog(mapped)
      })
      .catch(() => {})
  }, [isLocalHost, view])

  useEffect(() => {
    const savedKey = localStorage.getItem(`ai_vd_api_key_${provider}`) || ''
    setApiKey(savedKey)

    const p = providerCatalog.find(item => item.id === provider)
    const savedModel = localStorage.getItem(`ai_vd_model_${provider}`)
    const nextModel = savedModel || p?.defaultModel || (provider === 'custom' ? '' : 'gemini-3.8-flash')
    setModel(nextModel)
    setActiveModel(nextModel)
    localStorage.setItem('ai_vd_active_model', nextModel)
    const knownList = liveModelsByProvider[provider]?.length ? liveModelsByProvider[provider] : (p?.models || [])
    if (provider === 'custom') {
      setCustomModelMode(knownList.length === 0 || !knownList.includes(nextModel))
    } else {
      setCustomModelMode(Boolean(knownList.length && !knownList.includes(nextModel)))
    }

    if (isLocalHost && view === 'workspace') {
      fetchLiveModelsForProvider(provider, savedKey, customBaseUrl, cloudflareAccountId)
    }
  }, [provider, providerCatalog, fetchLiveModelsForProvider, isLocalHost, view])

  useEffect(() => {
    if (!isLocalHost || view !== 'workspace') return
    const trimmed = apiKey.trim()
    if (trimmed !== '' && !isRealUiKey(trimmed)) return
    const t = setTimeout(() => {
      fetchLiveModelsForProvider(provider, apiKey, customBaseUrl, cloudflareAccountId)
    }, 550)
    return () => clearTimeout(t)
  }, [apiKey, customBaseUrl, cloudflareAccountId, provider, fetchLiveModelsForProvider, isLocalHost, view])

  const handleApiKeyChange = (value) => {
    setApiKey(value)
    localStorage.setItem(`ai_vd_api_key_${provider}`, value)
  }

  const handleCustomBaseUrlChange = (value) => {
    setCustomBaseUrl(value)
    localStorage.setItem('ai_vd_custom_base_url', value)
  }

  const handleCloudflareAccountIdChange = (value) => {
    setCloudflareAccountId(value)
    localStorage.setItem('ai_vd_cloudflare_account_id', value)
  }

  const handleProviderChange = (nextProvider) => {
    setProvider(nextProvider)
    try {
      localStorage.setItem('ai_vd_active_provider', nextProvider)
      localStorage.setItem('ai_vd_provider', nextProvider)
      const p = providerCatalog.find(item => item.id === nextProvider)
      const nextMod = localStorage.getItem(`ai_vd_model_${nextProvider}`) || p?.defaultModel || ''
      fetch('/api/preferences', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: nextProvider, model: nextMod })
      }).catch(() => {})
    } catch {
      // ignore
    }
  }

  const handleModelChange = (value) => {
    setModel(value)
    setActiveModel(value)
    localStorage.setItem(`ai_vd_model_${provider}`, value)
    localStorage.setItem('ai_vd_active_model', value)
    fetch('/api/preferences', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider, model: value })
    }).catch(() => {})
  }

  const fetchSchedules = useCallback(async () => {
    try {
      const res = await fetch('/api/schedules')
      if (res.ok) {
        const data = await res.json()
        setSchedules(Array.isArray(data?.schedules) ? data.schedules : [])
        setScheduleRuns(Array.isArray(data?.runs) ? data.runs : [])
      }
    } catch {
      // ignore
    }
  }, [])

  const fetchMcpServers = useCallback(async () => {
    try {
      const res = await fetch('/api/mcp/servers')
      if (res.ok) {
        const data = await res.json()
        setMcpServers(Array.isArray(data?.servers) ? data.servers : [])
      }
    } catch {
      // ignore
    }
  }, [])

  const fetchHistory = useCallback(async () => {
    try {
      const res = await fetch('/api/history')
      if (!res.ok) return
      const data = await res.json()
      if (Array.isArray(data?.sessions)) {
        setRunHistory(prev => {
          const backendIds = new Set(data.sessions.map(s => s.sessionId))
          const legacyLocal = prev.filter(item => !item.sessionId && !backendIds.has(item.id))
          const merged = [...data.sessions, ...legacyLocal].slice(0, 30)
          try {
            localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(merged))
          } catch {
            // ignore
          }
          return merged
        })
      }
    } catch {
      // ignore
    }
  }, [])

  const appendRunHistory = useCallback((entry) => {
    setRunHistory(prev => {
      let next
      if (entry.sessionId) {
        const existing = prev.find(item => item.sessionId === entry.sessionId)
        if (existing) {
          const updated = {
            ...existing,
            ...entry,
            id: existing.id || entry.sessionId,
            goal: existing.goal || entry.goal,
          }
          next = [updated, ...prev.filter(item => item.sessionId !== entry.sessionId)].slice(0, 30)
        } else {
          next = [entry, ...prev].slice(0, 30)
        }
      } else {
        next = [entry, ...prev].slice(0, 30)
      }
      try {
        localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next))
      } catch {
        // ignore
      }
      return next
    })
  }, [])

  const fetchFiles = useCallback(async () => {
    setFilesLoading(true)
    try {
      const res = await fetch('/api/files')
      if (res.ok) {
        const data = await res.json()
        const list = data.files || []
        if (fileBaselineRef.current === null) {
          const base = {}
          list.forEach(f => {
            base[f.path] = { size: f.size_bytes, mtime: f.modified_ts }
          })
          fileBaselineRef.current = base
        } else {
          const nextBadges = {}
          list.forEach(f => {
            const prev = fileBaselineRef.current[f.path]
            if (!prev) nextBadges[f.path] = 'NEW'
            else if (prev.size !== f.size_bytes || prev.mtime !== f.modified_ts) nextBadges[f.path] = 'MODIFIED'
          })
          setFileBadges(nextBadges)
        }
        setFiles(list)
      }
    } catch {
      // ignore
    } finally {
      setFilesLoading(false)
    }
  }, [])

  const fetchBrowserContext = useCallback(async () => {
    try {
      const res = await fetch('/api/browser-context')
      if (res.ok) {
        const data = await res.json()
        setBrowserContext(data)
      }
    } catch {
      // ignore
    }
  }, [])

  const fetchSkills = useCallback(async () => {
    try {
      const res = await fetch('/api/skills')
      if (res.ok) {
        const data = await res.json()
        setSkills(data.skills || [])
      }
    } catch {
      // ignore
    }
  }, [])

  const handleWebSocketMessage = useCallback((data) => {
    switch (data.type) {
      case 'chat':
        if (data.message) {
          if (data.message.role === 'run_summary' && stepsRef.current.length > 0) {
            const snapshotSteps = stepsRef.current
            setArchivedRunsBySummaryId(prev => ({
              ...prev,
              [data.message.id]: { steps: snapshotSteps, expanded: false }
            }))
          }
          setChatMessages(prev => {
            if (prev.some(m => m.id === data.message.id)) return prev
            return [...prev, data.message]
          })
        }
        break
      case 'model_switched':
        if (data.to_model) {
          setActiveModel(data.to_model)
          setModel(data.to_model)
          localStorage.setItem(`ai_vd_model_${providerRef.current}`, data.to_model)
          localStorage.setItem('ai_vd_active_model', data.to_model)
        }
        break
      case 'steer':
        break
      case 'step':
        if (data.model_used) setActiveModel(data.model_used)
        if (Array.isArray(data.plan)) setPlan(data.plan)
        if (data.scratchpad && typeof data.scratchpad === 'object') {
          setScratchpad(prev => ({ ...prev, ...data.scratchpad }))
        }
        if (data.has_checkpoint && data.step) {
          setCheckpointSteps(prev => {
            const next = new Set(prev)
            next.add(data.step)
            return next
          })
        }
        triggerRipple(data)
        setSteps(prev => {
          const nextStep = {
            step: data.step,
            thought: data.thought,
            action: data.action,
            x: data.x,
            y: data.y,
            element_id: data.element_id,
            text: data.text,
            key: data.key,
            keys: data.keys,
            direction: data.direction,
            amount: data.amount,
            path: data.path,
            url: data.url,
            summary: data.summary,
            exit_code: data.exit_code,
            stdout: data.stdout,
            stderr: data.stderr,
            model_used: data.model_used,
            screenshot_thumb: data.screenshot_thumb,
            requires_human_reason: data.requires_human_reason,
            timestamp: data.timestamp || Date.now()
          }
          const idx = prev.findIndex(s => s.step === data.step)
          if (idx !== -1) {
            const updated = [...prev]
            updated[idx] = nextStep
            return updated
          }
          return [...prev, nextStep]
        })
        if (data.action === 'done' || data.action === 'complete') {
          const stepAnswer = (data.summary || data.text || data.thought || '').trim()
          if (stepAnswer) setFinalSummary(stepAnswer)
        }
        if (['open_url', 'click', 'click_element', 'click_and_type', 'close_tab', 'switch_tab'].includes(data.action)) {
          fetchBrowserContext()
        }
        break
      case 'plan':
        if (Array.isArray(data.plan)) setPlan(data.plan)
        break
      case 'human_request':
        setHumanRequest({ reason: data.reason, thought: data.thought })
        setStatus('paused')
        break
      case 'status':
        setStatus(data.status)
        if (['running', 'idle', 'done', 'completed', 'stopped', 'failed', 'error'].includes(data.status)) {
          setHumanRequest(null)
        }
        if (['done', 'completed', 'stopped', 'failed', 'error'].includes(data.status)) {
          setStepsExpanded(false)
          setHandoffNote('')
        }
        break
      case 'checkpoint_restored':
        if (data.step) {
          setRewindBanner(`Rewound /workspace to Step #${data.step}`)
          setTimeout(() => setRewindBanner(''), 4000)
          fetchFiles()
        }
        break
      case 'schedule_run':
        fetchSchedules()
        break
      case 'new_chat':
        if (data.session_id) activeSessionIdRef.current = data.session_id
        setCheckpointSteps(new Set())
        setRewindBanner('')
        setChatMessages([])
        setSteps([])
        setPersistedStepCount(0)
        setPlan([])
        setScratchpad({})
        setFinalSummary(null)
        setLastError(null)
        setHumanRequest(null)
        setHandoffNote('')
        setElapsedSeconds(0)
        setSavedMdPath('')
        setStatus('idle')
        break
      case 'reset':
        if (data.session_id) activeSessionIdRef.current = data.session_id
        setCheckpointSteps(new Set())
        setRewindBanner('')
        setSteps([])
        setPersistedStepCount(0)
        setPlan([])
        setScratchpad({})
        setFinalSummary(null)
        setLastError(null)
        setHumanRequest(null)
        setHandoffNote('')
        setElapsedSeconds(0)
        setSavedMdPath('')
        setStatus('idle')
        break
      case 'complete':
      case 'task_complete': {
        const res = data.result || data || {}
        const nextStatus =
          res.status === 'completed' || res.status === 'done' || data.type === 'task_complete'
            ? 'done'
            : res.status === 'stopped'
            ? 'stopped'
            : 'failed'
        setStatus(nextStatus)
        setHumanRequest(null)
        setHandoffNote('')
        setStepsExpanded(false)
        if (typeof res.steps === 'number') setPersistedStepCount(res.steps)
        const finalText = (res.summary || data.summary || '').trim()
        if (finalText) setFinalSummary(finalText)
        if (res.error) setLastError(res.error)

        const meta = runMetaRef.current
        const sid = data.session_id || res.session_id || activeSessionIdRef.current || ''
        if (sid) activeSessionIdRef.current = sid
        appendRunHistory({
          id: sid || Date.now(),
          sessionId: sid,
          goal: meta.goal,
          model: meta.model,
          status: nextStatus,
          steps: res.steps ?? meta.steps,
          duration: meta.elapsed,
          summary: finalText || res.error || '',
          timestamp: new Date().toISOString()
        })
        fetchFiles()
        fetchSkills()
        fetchHistory()
        break
      }
      default:
        break
    }
  }, [appendRunHistory, fetchFiles, fetchSkills])

  const connectWebSocket = useCallback(() => {
    const state = wsRef.current?.readyState
    if (state === WebSocket.OPEN || state === WebSocket.CONNECTING) return
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current)
      reconnectTimeoutRef.current = null
    }
    intentionalWsCloseRef.current = false
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    const wsUrl = `${protocol}//${window.location.host}/ws/logs`
    const ws = new WebSocket(wsUrl)
    wsRef.current = ws

    ws.onmessage = (event) => {
      try {
        handleWebSocketMessage(JSON.parse(event.data))
      } catch (e) {
        console.error('Failed to parse WS message:', e)
      }
    }

    ws.onclose = () => {
      if (intentionalWsCloseRef.current) return
      if (reconnectTimeoutRef.current) clearTimeout(reconnectTimeoutRef.current)
      reconnectTimeoutRef.current = setTimeout(connectWebSocket, 3000)
    }

    ws.onerror = (err) => {
      if (!intentionalWsCloseRef.current) {
        console.error('WebSocket error:', err)
      }
    }
  }, [handleWebSocketMessage])

  useEffect(() => {
    if (view !== 'workspace' || !isLocalHost) return
    connectWebSocket()
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
      if (tz) {
        fetch('/api/timezone', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ timezone: tz })
        }).catch(() => {})
      }
    } catch {
      // ignore
    }
    return () => {
      intentionalWsCloseRef.current = true
      if (reconnectTimeoutRef.current) clearTimeout(reconnectTimeoutRef.current)
      wsRef.current?.close()
    }
  }, [view, connectWebSocket])

  const syncHostToSandbox = useCallback(async () => {
    try {
      if (!navigator.clipboard?.readText) return
      const text = await navigator.clipboard.readText()
      if (!text || text === lastSyncedClipboardRef.current) return
      lastSyncedClipboardRef.current = text
      await fetch('/api/clipboard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text })
      })
    } catch {
      // ignore permission errors silently
    }
  }, [])

  const syncSandboxToHost = useCallback(async () => {
    try {
      const res = await fetch('/api/clipboard')
      if (!res.ok) return
      const data = await res.json()
      const text = data?.text || ''
      if (!text || text === lastSyncedClipboardRef.current) return
      lastSyncedClipboardRef.current = text
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text)
      }
    } catch {
      // ignore focus/permission errors silently
    }
  }, [])

  useEffect(() => {
    if (view !== 'workspace' || !isLocalHost) return
    const onWindowFocus = () => {
      syncHostToSandbox()
      syncSandboxToHost()
    }
    const onWindowBlur = () => {
      syncSandboxToHost()
    }
    window.addEventListener('focus', onWindowFocus)
    window.addEventListener('blur', onWindowBlur)
    const interval = setInterval(() => {
      if (vncHoveredRef.current) {
        syncSandboxToHost()
      }
    }, 1500)
    return () => {
      window.removeEventListener('focus', onWindowFocus)
      window.removeEventListener('blur', onWindowBlur)
      clearInterval(interval)
    }
  }, [view, syncHostToSandbox, syncSandboxToHost])

  useEffect(() => {
    if (view !== 'workspace' || activeTab !== 'studio' || !isLocalHost) return
    fetchBrowserContext()
    const timer = setInterval(fetchBrowserContext, 5000)
    return () => clearInterval(timer)
  }, [view, activeTab, fetchBrowserContext])

  useEffect(() => {
    if (view !== 'workspace' || !isLocalHost) return
    fetch('/api/status')
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        if (!data) return
        setStatus(data.status || (data.running ? 'running' : 'idle'))
        setElapsedSeconds(data.elapsed_seconds || 0)
        if (typeof data.steps === 'number') setPersistedStepCount(data.steps)
        const hasStoredPref = Boolean(localStorage.getItem('ai_vd_active_provider'))
        if (!hasStoredPref && data.active_provider && providerCatalog.some(p => p.id === data.active_provider)) {
          setProvider(data.active_provider)
        }
        if ((data.running || !hasStoredPref) && data.active_model) {
          setActiveModel(data.active_model)
        }
        if (data.human_request) setHumanRequest(data.human_request)
        if (Array.isArray(data.plan)) setPlan(data.plan)
        if (data.final_summary) setFinalSummary(data.final_summary)
        if (data.last_error) setLastError(data.last_error)
      })
      .catch(() => {})

    fetch('/api/chat/history')
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        if (data?.session_id) activeSessionIdRef.current = data.session_id
        if (data?.messages) setChatMessages(data.messages)
      })
      .catch(() => {})

    fetch('/api/providers/env-status')
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        if (data) setEnvKeyStatus(data)
      })
      .catch(() => {})

    fetchSkills()
    fetchFiles()
    fetchHistory()
    fetchSchedules()
    fetchMcpServers()
    fetch('/api/checkpoints')
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        if (Array.isArray(data?.checkpoints)) {
          setCheckpointSteps(new Set(data.checkpoints.map(c => c.step)))
        }
      })
      .catch(() => {})
  }, [view, fetchSkills, fetchFiles])

  useEffect(() => {
    if (view !== 'workspace' || !isLocalHost) return
    if (activeTab === 'files') fetchFiles()
    if (activeTab === 'skills') {
      fetchSkills()
      fetchSchedules()
    }
    if (activeTab === 'history') fetchHistory()
  }, [view, isLocalHost, activeTab, fetchFiles, fetchSkills, fetchSchedules, fetchHistory])

  useEffect(() => {
    const el = chatTextareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(130, Math.max(24, el.scrollHeight))}px`
  }, [chatInput])

  useEffect(() => {
    if (!['running', 'planning', 'stuck'].includes(status)) return
    const interval = setInterval(() => {
      setElapsedSeconds(prev => prev + 1)
    }, 1000)
    return () => clearInterval(interval)
  }, [status])

  useEffect(() => {
    if (activeTab !== 'studio') return
    if (forceScrollRef.current || isNearBottomRef.current) {
      forceScrollRef.current = false
      studioEndRef.current?.scrollIntoView({ behavior: 'smooth' })
      setShowJumpLatest(false)
    } else {
      setShowJumpLatest(true)
    }
  }, [chatMessages, steps, lastError, finalSummary, sendingChat, activeTab])

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', onFsChange)
    return () => document.removeEventListener('fullscreenchange', onFsChange)
  }, [])

  const apiCall = async (endpoint, method = 'POST', body = null) => {
    const res = await fetch(`/api${endpoint}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : null
    })
    if (!res.ok) {
      const rawText = await res.text().catch(() => '')
      let detailMsg = ''
      try {
        const parsed = JSON.parse(rawText)
        detailMsg = parsed.detail || parsed.message || ''
      } catch {
        detailMsg = rawText.trim()
      }
      if (!detailMsg) {
        detailMsg = `HTTP ${res.status} ${res.statusText || 'Request failed'}`.trim()
      } else if (!detailMsg.startsWith('HTTP ')) {
        detailMsg = `HTTP ${res.status}: ${detailMsg}`
      }
      throw new Error(detailMsg.slice(0, 320))
    }
    return res.json()
  }

  const hasEffectiveKey = Boolean(apiKey.trim() || envKeyStatus[provider] || provider === 'ollama')

  const handleSendChat = async () => {
    const msg = chatInput.trim()
    if (!msg) return
    if (!hasEffectiveKey) {
      setSettingsOpen(true)
      return
    }

    setSendingChat(true)
    setLastError(null)
    forceScrollRef.current = true
    requestAnimationFrame(() => studioEndRef.current?.scrollIntoView({ behavior: 'smooth' }))
    try {
      setChatInput('')
      const canSteer = ['running', 'paused', 'human_control', 'awaiting_approval', 'stuck'].includes(status)
      if (canSteer) {
        await apiCall('/steer', 'POST', { message: msg })
        setStatus('running')
        setHumanRequest(null)
        return
      }
      setFinalSummary(null)
      setSavedMdPath('')
      setPersistedStepCount(0)
      const res = await apiCall('/chat', 'POST', {
        message: msg,
        provider,
        model,
        api_key: apiKey,
        base_url: provider === 'custom' ? customBaseUrl.trim() : '',
        account_id: provider === 'cloudflare' ? cloudflareAccountId.trim() : '',
        llm_timeout: Number(llmTimeout) || 60
      })
      if (res.session_id) activeSessionIdRef.current = res.session_id
      if (res.mode === 'agent') {
        const effectiveModel = res.resolved_model || model
        setStatus('planning')
        setSteps([])
        setStepsExpanded(true)
        setPlan([])
        setScratchpad({})
        setElapsedSeconds(0)
        setActiveModel(effectiveModel)
        setUploadedChips([])
      } else if (res.mode === 'steer') {
        setStatus('running')
        setHumanRequest(null)
        setUploadedChips([])
      } else {
        setSteps([])
        setPlan([])
        setFinalSummary(null)
        setUploadedChips([])
        fetchHistory()
      }
    } catch (err) {
      setLastError(err.message)
      if (!['running', 'paused', 'human_control', 'awaiting_approval', 'stuck'].includes(status)) {
        setStatus('failed')
      }
    } finally {
      setSendingChat(false)
      requestAnimationFrame(() => {
        const activeEl = document.activeElement
        const tag = activeEl?.tagName
        const isOtherField =
          activeEl &&
          activeEl !== composerInputRef.current &&
          (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT')
        if (!isOtherField) {
          composerInputRef.current?.focus()
        }
      })
    }
  }

  const handlePause = async () => {
    try {
      await apiCall('/pause')
      setStatus('paused')
    } catch (err) {
      setLastError(err.message)
    }
  }

  const handleResume = async () => {
    try {
      const note = handoffNote.trim()
      await apiCall('/resume', 'POST', note ? { note } : undefined)
      setHandoffNote('')
      setStatus('running')
      setHumanRequest(null)
    } catch (err) {
      setLastError(err.message)
    }
  }

  const handleTakeControl = async () => {
    try {
      await apiCall('/take-control', 'POST')
      setStatus('human_control')
    } catch (err) {
      setLastError(err.message)
    }
  }

  const handleRestartBidi = async () => {
    setRestartingBidi(true)
    try {
      const res = await apiCall('/browser/restart-bidi', 'POST')
      setBrowserContext(res)
    } catch (err) {
      setLastError(err.message)
    } finally {
      setRestartingBidi(false)
    }
  }

  const handleStop = async () => {
    try {
      await apiCall('/stop')
      setStatus('stopped')
      setHumanRequest(null)
      setHandoffNote('')
    } catch (err) {
      setLastError(err.message)
    }
  }

  const handleResetDesktop = async () => {
    setResetting(true)
    try {
      let tz = null
      try {
        tz = Intl.DateTimeFormat().resolvedOptions().timeZone || null
      } catch {
        tz = null
      }
      await apiCall('/reset-desktop', 'POST', tz ? { timezone: tz } : undefined)
      setSteps([])
      setPersistedStepCount(0)
      setPlan([])
      setScratchpad({})
      setFinalSummary(null)
      setSavedMdPath('')
      setLastError(null)
      setHumanRequest(null)
      setHandoffNote('')
      setElapsedSeconds(0)
      setPreviewFile(null)
      setStatus('idle')
      setVncKey(k => k + 1)
      fetchFiles()
    } catch (err) {
      setLastError(err.message)
    } finally {
      setResetting(false)
    }
  }

  const handleNewChat = async () => {
    try {
      if (['running', 'planning', 'paused', 'awaiting_approval', 'human_control', 'stuck'].includes(status) || humanRequest) {
        await apiCall('/stop', 'POST').catch(() => {})
      }
      await apiCall('/chat/new', 'POST')
      setChatMessages([])
      setSteps([])
      setPersistedStepCount(0)
      setPlan([])
      setScratchpad({})
      setFinalSummary(null)
      setLastError(null)
      setHumanRequest(null)
      setHandoffNote('')
      setElapsedSeconds(0)
      setSavedMdPath('')
      setStatus('idle')
      setActiveTab('studio')
      setTimeout(() => chatTextareaRef.current?.focus(), 0)
    } catch (err) {
      setLastError(err.message)
    }
  }

  const handleOpenHistoryChat = async (item) => {
    if (isActive) return
    setActiveTab('studio')
    setLastError(null)
    setHumanRequest(null)
    setHandoffNote('')
    setSavedMdPath('')
    if (item.sessionId) {
      try {
        const snap = await apiCall(`/history/${encodeURIComponent(item.sessionId)}/load`, 'POST')
        activeSessionIdRef.current = snap.session_id || item.sessionId
        setChatMessages(Array.isArray(snap.chat_messages) ? snap.chat_messages : [])
        setSteps(Array.isArray(snap.steps) ? snap.steps : [])
        setPersistedStepCount(Array.isArray(snap.steps) ? snap.steps.length : (item.steps || 0))
        setPlan(Array.isArray(snap.plan) ? snap.plan : [])
        setScratchpad(snap.scratchpad && typeof snap.scratchpad === 'object' ? snap.scratchpad : {})
        setFinalSummary(snap.final_summary || null)
        setLastError(snap.last_error || null)
        setElapsedSeconds(snap.elapsed_seconds || item.duration || 0)
        setStatus(snap.status || item.status || 'done')
        return
      } catch {
        // Fall back to local summary hydration if backend snapshot not present
      }
    }
    const fallbackMsgs = []
    if (item.goal) {
      fallbackMsgs.push({ id: `hist-u-${item.id}`, role: 'user', content: item.goal, timestamp: item.timestamp || Date.now() })
    }
    if (item.summary) {
      fallbackMsgs.push({ id: `hist-a-${item.id}`, role: 'run_summary', content: item.summary, status: item.status, steps: item.steps || 0, timestamp: item.timestamp || Date.now() })
    }
    setChatMessages(fallbackMsgs)
    setSteps([])
    setPersistedStepCount(item.steps || 0)
    setPlan([])
    setScratchpad({})
    setFinalSummary(item.summary || null)
    setElapsedSeconds(item.duration || 0)
    setStatus(item.status || 'done')
  }

  const handleDeleteHistoryItem = (itemOrId) => {
    const targetId = typeof itemOrId === 'object' ? itemOrId.id : itemOrId
    const targetSessionId = typeof itemOrId === 'object' ? itemOrId.sessionId : null
    if (targetSessionId) {
      fetch(`/api/history/${encodeURIComponent(targetSessionId)}`, { method: 'DELETE' }).catch(() => {})
    }
    setRunHistory(prev => {
      const next = prev.filter(item => item.id !== targetId)
      try {
        localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next))
      } catch {
        // ignore
      }
      return next
    })
  }

  const handleSaveSchedule = async (skillName) => {
    const mins = Number(scheduleIntervals[skillName] || 60)
    try {
      await apiCall('/schedules', 'POST', {
        skill_name: skillName,
        interval_minutes: mins,
        enabled: true,
        provider,
        model
      })
      fetchSchedules()
    } catch (err) {
      setLastError(err.message)
    }
  }

  const handleToggleSchedule = async (sched) => {
    try {
      await apiCall(`/schedules/${encodeURIComponent(sched.id)}`, 'PATCH', {
        enabled: !sched.enabled
      })
      fetchSchedules()
    } catch (err) {
      setLastError(err.message)
    }
  }

  const handleDeleteSchedule = async (schedId) => {
    try {
      await apiCall(`/schedules/${encodeURIComponent(schedId)}`, 'DELETE')
      fetchSchedules()
    } catch (err) {
      setLastError(err.message)
    }
  }

  const handleTriggerSchedule = async (schedId) => {
    try {
      await apiCall(`/schedules/${encodeURIComponent(schedId)}/trigger`, 'POST')
      setTimeout(fetchSchedules, 1200)
    } catch (err) {
      setLastError(err.message)
    }
  }

  const handleCopyWebhook = async (sched) => {
    const url = `${window.location.origin}/api/webhooks/skills/${encodeURIComponent(sched.skill_name)}?token=${encodeURIComponent(sched.webhook_token)}`
    try {
      await navigator.clipboard.writeText(url)
      setCopiedWebhookId(sched.id)
      setTimeout(() => setCopiedWebhookId(''), 1800)
    } catch {
      // ignore
    }
  }

  const handleAddMcpServer = async (e) => {
    e.preventDefault()
    if (!mcpForm.name.trim() || mcpSaving) return
    setMcpSaving(true)
    try {
      const parsedArgs = mcpForm.args.trim()
        ? mcpForm.args.trim().split(/\s+/)
        : []
      const parsedEnv = {}
      if (mcpForm.transport === 'stdio' && mcpForm.env_text.trim()) {
        for (const line of mcpForm.env_text.split(/\r?\n/)) {
          const trimmed = line.trim()
          if (!trimmed || trimmed.startsWith('#')) continue
          const eqIdx = trimmed.indexOf('=')
          if (eqIdx > 0) {
            const k = trimmed.slice(0, eqIdx).trim()
            const v = trimmed.slice(eqIdx + 1).trim()
            if (k) parsedEnv[k] = v
          }
        }
      }
      await apiCall('/mcp/servers', 'POST', {
        name: mcpForm.name.trim(),
        transport: mcpForm.transport,
        url: mcpForm.url.trim(),
        command: mcpForm.command.trim(),
        args: parsedArgs,
        auth_header: mcpForm.transport === 'http' ? mcpForm.auth_header.trim() : '',
        env_vars: parsedEnv,
        enabled: true
      })
      setMcpForm({ name: '', transport: 'http', url: '', command: '', args: '', auth_header: '', env_text: '' })
      setMcpAddOpen(false)
      fetchMcpServers()
    } catch (err) {
      setLastError(err.message)
    } finally {
      setMcpSaving(false)
    }
  }

  const handleToggleMcpServer = async (srv) => {
    try {
      await apiCall(`/mcp/servers/${encodeURIComponent(srv.id)}`, 'PATCH', {
        enabled: !srv.enabled
      })
      fetchMcpServers()
    } catch (err) {
      setLastError(err.message)
    }
  }

  const handleDeleteMcpServer = async (srvId) => {
    try {
      await apiCall(`/mcp/servers/${encodeURIComponent(srvId)}`, 'DELETE')
      fetchMcpServers()
    } catch (err) {
      setLastError(err.message)
    }
  }

  const handleTestMcpServer = async (srvId) => {
    setMcpTestingId(srvId)
    try {
      await apiCall(`/mcp/servers/${encodeURIComponent(srvId)}/test`, 'POST')
      fetchMcpServers()
    } catch (err) {
      setLastError(err.message)
    } finally {
      setMcpTestingId('')
    }
  }

  const handleSaveSkill = async () => {
    const name = skillNameInput.trim() || `skill-${Date.now()}`
    setSavingSkill(true)
    try {
      await apiCall('/skills/save', 'POST', {
        name,
        provider,
        model,
        api_key: apiKey,
        base_url: provider === 'custom' ? customBaseUrl.trim() : '',
        account_id: provider === 'cloudflare' ? cloudflareAccountId.trim() : ''
      })
      setSkillNameInput('')
      await fetchSkills()
      setActiveTab('skills')
    } catch (err) {
      setLastError(err.message)
    } finally {
      setSavingSkill(false)
    }
  }

  const handleSaveMarkdownDeliverable = async () => {
    if (!finalSummary) return
    setSavingMd(true)
    try {
      const slug = (runMetaRef.current.goal || 'deliverable')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 36) || `deliverable-${Date.now()}`
      const res = await apiCall('/files/save-markdown', 'POST', {
        filename: `${slug}.md`,
        content: finalSummary
      })
      setSavedMdPath(res.filename || `${slug}.md`)
      fetchFiles()
    } catch (err) {
      setLastError(err.message)
    } finally {
      setSavingMd(false)
    }
  }

  const openSkillDoc = async (skillName) => {
    try {
      const data = await apiCall(`/skills/${encodeURIComponent(skillName)}/doc`, 'GET')
      setSkillDoc({ name: data.name, content: data.content || '' })
    } catch (err) {
      setLastError(err.message)
    }
  }

  const saveSkillDoc = async () => {
    if (!skillDoc) return
    setSavingSkillDoc(true)
    try {
      await apiCall(`/skills/${encodeURIComponent(skillDoc.name)}/doc`, 'PUT', {
        content: skillDoc.content
      })
      setSkillDoc(null)
      fetchSkills()
    } catch (err) {
      setLastError(err.message)
    } finally {
      setSavingSkillDoc(false)
    }
  }

  const handleDeleteSkill = async (skillName) => {
    try {
      await apiCall(`/skills/${encodeURIComponent(skillName)}`, 'DELETE')
      setSkills(prev => prev.filter(s => s.name !== skillName))
      if (skillDoc?.name === skillName) setSkillDoc(null)
    } catch (err) {
      setLastError(err.message)
    }
  }

  const handleReplaySkill = async (skillName) => {
    if (!hasEffectiveKey) {
      setSettingsOpen(true)
      return
    }
    try {
      setStatus('running')
      setSteps([])
      setPersistedStepCount(0)
      setPlan([])
      setScratchpad({})
      setFinalSummary(null)
      setLastError(null)
      setElapsedSeconds(0)
      setActiveTab('studio')
      await apiCall(`/skills/${encodeURIComponent(skillName)}/run`, 'POST', {
        provider,
        model,
        api_key: apiKey,
        base_url: provider === 'custom' ? customBaseUrl.trim() : '',
        account_id: provider === 'cloudflare' ? cloudflareAccountId.trim() : '',
        llm_timeout: Number(llmTimeout) || 60
      })
    } catch (err) {
      setStatus('error')
      setLastError(err.message)
    }
  }

  const openFilePreview = async (filePath) => {
    try {
      const res = await fetch(`/api/files/content?path=${encodeURIComponent(filePath)}`)
      if (!res.ok) throw new Error('Failed to load file')
      const data = await res.json()
      setPreviewFile(data)
      setTimeout(() => {
        filePreviewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
      }, 40)
    } catch (err) {
      setLastError(err.message)
    }
  }

  const downloadFile = async (filePath, fileName) => {
    try {
      const res = await fetch(`/api/files/content?path=${encodeURIComponent(filePath)}`)
      if (!res.ok) throw new Error('Failed to download file')
      const data = await res.json()
      const blob = new Blob([data.content || ''], { type: 'text/plain;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = fileName.split('/').pop() || 'download.txt'
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
    } catch (err) {
      setLastError(err.message)
    }
  }

  const isTextEditableFile = (name) =>
    /\.(py|js|jsx|ts|tsx|json|csv|md|txt|html|css|sh|yml|yaml|sql|xml|env|log)$/i.test(name || '')

  const handleFileUpload = async (fileList) => {
    const arr = Array.from(fileList || [])
    if (!arr.length) return
    setUploadingFiles(true)
    try {
      const form = new FormData()
      for (const f of arr) form.append('files', f)
      const res = await fetch('/api/files/upload', { method: 'POST', body: form })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.detail || `Upload failed (HTTP ${res.status})`)
      }
      const data = await res.json()
      const uploaded = Array.isArray(data.files) ? data.files : []
      if (uploaded.length) {
        setUploadedChips(prev => {
          const existing = new Set(prev.map(x => x.path))
          return [...prev, ...uploaded.filter(x => !existing.has(x.path))]
        })
        setFileBadges(prev => {
          const next = { ...prev }
          for (const u of uploaded) {
            next[`/tmp/work/${u.name}`] = 'NEW'
          }
          return next
        })
        fetchFiles()
      }
    } catch (err) {
      setLastError(err.message)
    } finally {
      setUploadingFiles(false)
      if (fileUploadInputRef.current) fileUploadInputRef.current.value = ''
    }
  }

  const handleTermExec = async (e) => {
    if (e) e.preventDefault()
    const cmd = termInput.trim()
    if (!cmd || termRunning) return
    setTermRunning(true)
    setTermInput('')
    setTermHistory(prev => [cmd, ...prev.filter(c => c !== cmd)].slice(0, 40))
    setTermHistIdx(-1)
    try {
      const data = await apiCall('/terminal/exec', 'POST', { command: cmd })
      setTermLogs(prev => [
        ...prev.slice(-49),
        {
          id: `${Date.now()}-${Math.random()}`,
          command: cmd,
          exit_code: data.exit_code ?? 0,
          stdout: data.stdout || '',
          stderr: data.stderr || ''
        }
      ])
      fetchFiles()
    } catch (err) {
      setTermLogs(prev => [
        ...prev.slice(-49),
        {
          id: `${Date.now()}-${Math.random()}`,
          command: cmd,
          exit_code: 1,
          stdout: '',
          stderr: err.message
        }
      ])
    } finally {
      setTermRunning(false)
      setTimeout(() => termEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 30)
    }
  }

  const handleShowErrorInTerminal = (rawError, providerName, modelName) => {
    setIsAgentPanelOpen(true)
    setIsFullscreen(false)
    setWorkbenchOpen(true)
    setWorkbenchTab('terminal')
    setTermLogs(prev => [
      ...prev.slice(-49),
      {
        id: `${Date.now()}-${Math.random()}`,
        command: `llm-error --provider "${providerName || 'unknown'}" --model "${modelName || 'unknown'}"`,
        exit_code: 1,
        stdout: '',
        stderr: String(rawError || 'Unknown upstream error')
      }
    ])
    setTimeout(() => termEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 40)
  }

  const openFileInEditor = async (filePath, fileName) => {
    setEditorLoading(true)
    setEditorStatusMsg('')
    setWorkbenchOpen(true)
    setWorkbenchTab('editor')
    try {
      const res = await fetch(`/api/files/content?path=${encodeURIComponent(filePath)}`)
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.detail || 'Failed to load file')
      }
      const data = await res.json()
      setEditorFile({
        path: data.path || filePath,
        name: data.name || fileName,
        content: data.content || '',
        savedContent: data.content || ''
      })
    } catch (err) {
      setEditorStatusMsg(err.message)
    } finally {
      setEditorLoading(false)
    }
  }

  const saveEditorFile = async () => {
    if (!editorFile || editorSaving) return
    setEditorSaving(true)
    setEditorStatusMsg('')
    try {
      await apiCall('/files/content', 'PUT', {
        path: editorFile.path,
        content: editorFile.content
      })
      setEditorFile(prev => (prev ? { ...prev, savedContent: prev.content } : prev))
      setEditorStatusMsg('Saved')
      fetchFiles()
      setTimeout(() => setEditorStatusMsg(''), 2500)
    } catch (err) {
      setEditorStatusMsg(err.message)
    } finally {
      setEditorSaving(false)
    }
  }

  const handleRewindCheckpoint = async (stepNum) => {
    if (isActive || rewindingStep !== null) return
    setRewindingStep(stepNum)
    try {
      await apiCall(`/checkpoints/${stepNum}/restore`, 'POST')
      setRewindBanner(`Rewound /workspace to Step #${stepNum}`)
      setTimeout(() => setRewindBanner(''), 4000)
      fetchFiles()
    } catch (err) {
      setLastError(err.message)
    } finally {
      setRewindingStep(null)
    }
  }

  const askAgentToReviewEditorFile = () => {
    if (!editorFile) return
    const displayPath = editorFile.path.replace(/^\/tmp\/work\//, '/workspace/')
    setChatInput(`Please review ${displayPath} and suggest or apply improvements.`)
    setActiveTab('studio')
    setIsAgentPanelOpen(true)
    setTimeout(() => chatTextareaRef.current?.focus(), 0)
  }

  const toggleFullscreen = () => {
    if (!desktopContainerRef.current) return
    if (!document.fullscreenElement) {
      desktopContainerRef.current.requestFullscreen?.()
    } else {
      document.exitFullscreen?.()
    }
  }

  const copySummary = async () => {
    if (!finalSummary) return
    try {
      await navigator.clipboard.writeText(finalSummary)
      setCopiedSummary(true)
      setTimeout(() => setCopiedSummary(false), 1800)
    } catch {
      // ignore
    }
  }

  const isActive = ['planning', 'running', 'paused', 'awaiting_approval', 'human_control', 'stuck'].includes(status)
  const displayStepCount = steps.length > 0 ? steps.length : persistedStepCount
  const currentProvider = providerCatalog.find(p => p.id === provider)
  const isWaitingHuman = Boolean(humanRequest) || status === 'awaiting_approval'
  const statusMeta = isWaitingHuman
    ? STATUS_STYLES.awaiting_approval
    : STATUS_STYLES[status] || STATUS_STYLES.idle

  useEffect(() => {
    if (view !== 'workspace' || !isActive || !isLocalHost) return
    const timer = setInterval(fetchFiles, 4000)
    return () => clearInterval(timer)
  }, [view, isActive, isLocalHost, fetchFiles])

  const isFallbackActive = Boolean(activeModel && activeModel !== model && activeModel !== 'skill-replay')
  const isEmptyStudio = chatMessages.length === 0 && steps.length === 0 && !finalSummary && !lastError && !sendingChat

  useEffect(() => {
    const onHashChange = () => {
      const { isWs, prompt } = parseWorkspaceHash(window.location.hash)
      if (isWs) {
        sessionStorage.setItem('avd_active_view', 'workspace')
        if (prompt) {
          setChatInput(prompt)
          setActiveTab('studio')
          setIsAgentPanelOpen(true)
        }
        setView('workspace')
      } else if (window.location.hash === '#/' || window.location.hash === '') {
        sessionStorage.setItem('avd_active_view', 'landing')
        setView('landing')
      }
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  const checkBackendHealth = useCallback(async () => {
    if (!isLocalHost) {
      setBackendHealth('offline')
      return
    }
    setBackendHealth('checking')
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 2500)
    try {
      const res = await fetch('/api/health', { signal: controller.signal })
      const ct = res.headers.get('content-type') || ''
      const data = res.ok && ct.includes('application/json') ? await res.json().catch(() => null) : null
      setBackendHealth(data?.status === 'ok' ? 'online' : 'offline')
    } catch {
      setBackendHealth('offline')
    } finally {
      clearTimeout(timer)
    }
  }, [isLocalHost])

  useEffect(() => {
    if (view === 'workspace') {
      checkBackendHealth()
    }
  }, [view, checkBackendHealth])

  const handleLaunchWorkspace = (initialPrompt = '') => {
    try {
      const storedProvider = localStorage.getItem('ai_vd_active_provider') || localStorage.getItem('ai_vd_provider')
      if (storedProvider && providerCatalog.some(p => p.id === storedProvider)) {
        setProvider(storedProvider)
        const storedMod = localStorage.getItem(`ai_vd_model_${storedProvider}`)
        if (storedMod) {
          setModel(storedMod)
          setActiveModel(storedMod)
        }
      }
    } catch {
      // ignore
    }
    if (initialPrompt) {
      setChatInput(initialPrompt)
      setActiveTab('studio')
      setIsAgentPanelOpen(true)
    }
    if (typeof window !== 'undefined') {
      window.location.hash = initialPrompt
        ? `#/workspace?prompt=${encodeURIComponent(initialPrompt)}`
        : '#/workspace'
      sessionStorage.setItem('avd_active_view', 'workspace')
    }
    setView('workspace')
  }

  const handleReturnHome = () => {
    if (typeof window !== 'undefined') {
      window.location.hash = '#/'
      sessionStorage.setItem('avd_active_view', 'landing')
    }
    setView('landing')
  }

  if (view === 'landing') {
    return (
      <div className="h-screen w-screen overflow-y-auto bg-[#F5F4F0] text-[#1A1917] scroll-smooth">
        <LandingPage onLaunchWorkspace={handleLaunchWorkspace} />
      </div>
    )
  }

  if (backendHealth === 'checking') {
    return (
      <div className="h-screen w-screen bg-[#F5F4F0] text-[#1A1917] flex items-center justify-center p-6">
        <div className="flex items-center gap-2.5 text-xs font-mono text-[#6E6B64]">
          <span className="h-2 w-2 rounded-full bg-[#D95D39] animate-pulse" />
          <span>Connecting to local sandbox runtime…</span>
        </div>
      </div>
    )
  }

  if (backendHealth === 'offline') {
    const quickstartCmds = isLocalHost
      ? [
          'git clone https://github.com/tirthharshi-debug/Esper.git && cd Esper',
          'cp .env.example .env',
          'docker compose up -d'
        ].join('\n')
      : [
          'git clone https://github.com/tirthharshi-debug/Esper.git && cd Esper',
          'docker compose up -d'
        ].join('\n')
    return (
      <div className="min-h-screen w-full overflow-y-auto bg-[#F5F4F0] text-[#1A1917] flex flex-col">
        <div className="w-full max-w-2xl mx-auto px-4 pt-6 flex items-center justify-between">
          <button
            type="button"
            onClick={handleReturnHome}
            className="text-xs font-medium text-[#6E6B64] hover:text-[#1A1917] transition-colors"
          >
            ← Back to Esper
          </button>
          <div className="inline-flex items-center gap-2 text-xs font-semibold tracking-tight text-[#1A1917]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#D95D39]" />
            Esper
          </div>
        </div>

        <div className="flex-1 flex items-center justify-center py-8 px-4">
          <div className="max-w-2xl w-full rounded-3xl bg-white border border-[#E4E2DD] shadow-[0_12px_40px_rgba(26,25,23,0.06)] p-7 space-y-5">
            <div className="space-y-1.5">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F5F4F0] border border-[#E4E2DD] px-2.5 py-0.5 text-[11px] font-mono font-medium text-[#5C5953]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#D95D39]" />
                {isLocalHost ? 'Self-Hosted Runtime Required' : 'Local Docker Setup'}
              </span>
              <h1 className="text-2xl font-bold tracking-tight text-[#1A1917] pt-0.5">
                {isLocalHost ? 'Local Docker Desktop Sandbox Not Detected' : 'Run Esper Locally'}
              </h1>
              <p className="text-[13px] text-[#5C5953] leading-relaxed">
                {isLocalHost
                  ? 'The live Ubuntu Xfce + Firefox virtual desktop runs inside a local Docker container on your machine rather than on a static public host. Start the stack locally to unlock the interactive workspace.'
                  : 'This site is the hosted overview for Esper. To launch the live Linux desktop sandbox, run it locally in Docker on your machine.'}
              </p>
              {!isLocalHost && (
                <p className="text-[11px] font-mono text-[#78746C] pt-1 m-0">
                  Requires: Docker Desktop (or Docker Engine + Compose) · Git
                </p>
              )}
            </div>

            {isLocalHost ? (
              <div className="rounded-2xl bg-[#181A1F] border border-[#2C2E36] overflow-hidden">
                <div className="flex items-center justify-between px-3.5 py-2 border-b border-white/10">
                  <span className="text-[11px] font-mono text-slate-400">bash · 3-step quickstart</span>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(quickstartCmds)
                        setCopiedQuickstart(true)
                        setTimeout(() => setCopiedQuickstart(false), 1800)
                      } catch {
                        // ignore
                      }
                    }}
                    className="px-2.5 py-0.5 rounded-md bg-white/10 hover:bg-[#D95D39] text-[11px] font-medium text-white transition-colors"
                  >
                    {copiedQuickstart ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <pre className="m-0 px-3.5 py-3 font-mono text-xs text-slate-200 leading-snug whitespace-pre-wrap break-all">
                  {quickstartCmds}
                </pre>
              </div>
            ) : (
              <div className="relative space-y-4 pl-8 before:content-[''] before:absolute before:left-[11px] before:top-2 before:bottom-2 before:w-px before:bg-[#E4E2DD]">
                <div className="relative space-y-2">
                  <span className="absolute -left-8 top-0 h-6 w-6 rounded-full bg-[#F5F4F0] border border-[#DCD9D2] text-[11px] font-mono font-semibold text-[#1A1917] flex items-center justify-center">
                    1
                  </span>
                  <div className="text-[13px] leading-snug pt-0.5">
                    <span className="font-semibold text-[#1A1917]">Clone &amp; start</span>
                    <span className="text-[#6E6B64]"> — pull the repository and bring up the Docker stack.</span>
                  </div>
                  <div className="rounded-2xl bg-[#181A1F] border border-[#2C2E36] overflow-hidden">
                    <div className="flex items-center justify-between px-3.5 py-1.5 border-b border-white/10">
                      <span className="text-[11px] font-mono text-slate-400">bash</span>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(quickstartCmds)
                            setCopiedQuickstart(true)
                            setTimeout(() => setCopiedQuickstart(false), 1800)
                          } catch {
                            // ignore
                          }
                        }}
                        className="px-2.5 py-0.5 rounded-md bg-white/10 hover:bg-[#D95D39] text-[11px] font-medium text-white transition-colors"
                      >
                        {copiedQuickstart ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                    <pre className="m-0 px-3.5 py-2.5 font-mono text-xs text-slate-200 leading-relaxed whitespace-pre-wrap break-all">
                      {quickstartCmds}
                    </pre>
                  </div>
                </div>

                <div className="relative">
                  <span className="absolute -left-8 top-0 h-6 w-6 rounded-full bg-[#F5F4F0] border border-[#DCD9D2] text-[11px] font-mono font-semibold text-[#1A1917] flex items-center justify-center">
                    2
                  </span>
                  <p className="m-0 text-[13px] leading-snug pt-0.5">
                    <span className="font-semibold text-[#1A1917]">Wait ~30s</span>
                    <span className="text-[#6E6B64]"> — sandbox, backend, and frontend containers spin up.</span>
                  </p>
                </div>

                <div className="relative">
                  <span className="absolute -left-8 top-0 h-6 w-6 rounded-full bg-[#F5F4F0] border border-[#DCD9D2] text-[11px] font-mono font-semibold text-[#1A1917] flex items-center justify-center">
                    3
                  </span>
                  <p className="m-0 text-[13px] leading-snug pt-0.5">
                    <span className="font-semibold text-[#1A1917]">Launch &amp; configure</span>
                    <span className="text-[#6E6B64]"> — open </span>
                    <code className="font-mono text-[11.5px] bg-[#F5F4F0] border border-[#E4E2DD] rounded px-1.5 py-0.5 text-[#1A1917]">localhost:5173/#/workspace</code>
                    <span className="text-[#6E6B64]"> and add any supported API key in Settings.</span>
                  </p>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              {isLocalHost ? (
                <button
                  type="button"
                  onClick={checkBackendHealth}
                  className="px-4 py-2.5 rounded-xl bg-[#D95D39] hover:bg-[#C24E2C] text-white text-xs font-semibold transition-colors shadow-sm whitespace-nowrap"
                >
                  Retry Connection
                </button>
              ) : (
                <>
                  <a
                    href="https://github.com/tirthharshi-debug/Esper"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-4 py-2.5 rounded-xl bg-[#1A1917] hover:bg-[#D95D39] text-white text-xs font-semibold transition-colors shadow-sm whitespace-nowrap"
                  >
                    View on GitHub
                  </a>
                  <a
                    href="http://localhost:5173/#/workspace"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-4 py-2.5 rounded-xl bg-white hover:bg-[#FAF9F6] border border-[#DCD9D2] text-[#1A1917] text-xs font-medium transition-colors whitespace-nowrap"
                  >
                    Open Local Workspace (localhost:5173)
                  </a>
                </>
              )}
            </div>

            {!isLocalHost && (
              <p className="text-[11px] text-[#6E6B64] leading-snug pt-3 border-t border-[#EAE8E2] m-0">
                <code className="font-mono text-[#4A4843]">.env</code> setup is optional — API keys can also be pasted directly in Settings. See the{' '}
                <a
                  href="https://github.com/tirthharshi-debug/Esper#readme"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline decoration-[#D95D39]/50 hover:text-[#1A1917] transition-colors"
                >
                  README
                </a>{' '}
                for full configuration details.
              </p>
            )}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="h-screen w-screen flex flex-col bg-[#F5F4F0] text-[#1A1917] overflow-hidden">
      <header className="h-12 shrink-0 px-4 bg-[#F5F4F0] border-b border-[#E4E2DD] flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={handleReturnHome}
            className="px-2.5 py-1 rounded-lg text-xs font-medium text-[#6E6B64] hover:text-[#1A1917] hover:bg-[#EBE9E3]/80 transition-colors whitespace-nowrap"
          >
            ← Home
          </button>
          <span className="h-3.5 w-px bg-[#E4E2DD]" />
          <div className="flex items-center gap-2">
            <div className="h-6 w-6 rounded-lg bg-[#1A1917] text-[#F5F4F0] flex items-center justify-center shadow-xs">
              <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
              </svg>
            </div>
            <span className="font-semibold text-[13px] tracking-tight text-[#1A1917] whitespace-nowrap">
              Esper
            </span>
          </div>

          <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${statusMeta.pill}`}>
            <span className="relative flex h-1.5 w-1.5">
              {statusMeta.ping && (status === 'running' || status === 'planning') && (
                <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${statusMeta.dot}`} />
              )}
              <span className={`relative inline-flex rounded-full h-1.5 w-1.5 ${statusMeta.dot}`} />
            </span>
            <span className="whitespace-nowrap">{statusMeta.label}</span>
          </span>
        </div>

        <div
          title={`${provider} · ${activeModel || model}${displayStepCount > 0 && elapsedSeconds > 0 ? ` · ${(elapsedSeconds / displayStepCount).toFixed(1)}s/step` : ''}`}
          className="flex items-center gap-2 bg-[#EAE7E0]/70 border border-[#E4E2DD] text-[#4A4843] font-mono tabular-nums text-[11px] px-3 h-8 rounded-full whitespace-nowrap"
        >
          <span className="truncate max-w-[180px] font-medium text-[#1A1917]">
            {activeModel || model}
          </span>
          {isFallbackActive && (
            <span className="rounded bg-amber-100 text-amber-800 px-1.5 text-[10px] font-semibold">
              FALLBACK
            </span>
          )}
          <span className="text-[#C8C4BA]">·</span>
          <span>
            {displayStepCount === 0 && status === 'idle' ? (
              <strong className="text-[#1A1917] font-medium">Ready</strong>
            ) : (
              <>
                <strong className="text-[#1A1917] font-medium">{displayStepCount}</strong> steps
              </>
            )}
          </span>
          <span className="text-[#C8C4BA]">·</span>
          <span className="text-[#1A1917]">{formatDuration(elapsedSeconds)}</span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {status === 'running' && (
            <button
              type="button"
              onClick={handlePause}
              className="h-8 px-3 inline-flex items-center rounded-lg text-xs font-medium bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 transition-colors whitespace-nowrap"
            >
              Pause
            </button>
          )}
          {(status === 'paused' || status === 'human_control' || status === 'awaiting_approval') && (
            <button
              type="button"
              onClick={handleResume}
              className="h-8 px-3 inline-flex items-center rounded-lg text-xs font-medium bg-emerald-600 hover:bg-emerald-700 text-white transition-colors whitespace-nowrap"
            >
              Resume Agent
            </button>
          )}
          {isActive && (
            <button
              type="button"
              onClick={handleStop}
              className="h-8 px-3 inline-flex items-center rounded-lg text-xs font-medium bg-red-50 hover:bg-red-100 border border-red-200 text-red-800 transition-colors whitespace-nowrap"
            >
              Stop
            </button>
          )}
          <button
            type="button"
            onClick={handleResetDesktop}
            disabled={isActive || resetting}
            className="h-8 px-3 inline-flex items-center rounded-lg text-xs font-medium bg-white hover:bg-[#FAF9F6] border border-[#E4E2DD] text-[#2C2B28] disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
          >
            {resetting ? 'Resetting…' : 'Reset'}
          </button>
          <button
            type="button"
            onClick={() => setIsAgentPanelOpen(o => !o)}
            className={`h-8 inline-flex items-center gap-1.5 px-3 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
              !isAgentPanelOpen
                ? 'bg-[#1A1917] hover:bg-[#2E2D2A] border-[#1A1917] text-white'
                : 'bg-white hover:bg-[#FAF9F6] border-[#E4E2DD] text-[#2C2B28]'
            }`}
          >
            {!isAgentPanelOpen && (isActive || isWaitingHuman) && (
              <span
                className={`h-2 w-2 rounded-full ${
                  isWaitingHuman
                    ? 'bg-amber-400'
                    : (status === 'running' || status === 'planning')
                    ? 'bg-emerald-400 animate-pulse'
                    : 'bg-emerald-400'
                }`}
              />
            )}
            <span>{isAgentPanelOpen ? 'Hide Agent' : 'Show Agent'}</span>
          </button>
          {vncError && (
            <button
              type="button"
              onClick={() => {
                setVncError(false)
                setVncKey(k => k + 1)
              }}
              className="h-8 px-2.5 inline-flex items-center rounded-lg text-xs font-medium bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 transition-colors whitespace-nowrap"
            >
              Reconnect
            </button>
          )}
          <button
            type="button"
            title={provider !== 'ollama' && provider !== 'custom' && !isRealUiKey(apiKey) && !envKeyStatus[provider] ? 'Settings · Missing API Key' : 'Settings'}
            aria-label="Settings"
            onClick={() => setSettingsOpen(o => !o)}
            className={`relative h-8 w-8 rounded-lg border flex items-center justify-center transition-colors shrink-0 ${
              settingsOpen
                ? 'bg-[#1A1917] hover:bg-[#2E2D2A] border-[#1A1917] text-white'
                : 'bg-white hover:bg-[#FAF9F6] border-[#E4E2DD] text-[#2C2B28]'
            }`}
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
            {provider !== 'ollama' && provider !== 'custom' && !isRealUiKey(apiKey) && !envKeyStatus[provider] && (
              <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-[#D95D39] ring-2 ring-[#F5F4F0]" />
            )}
          </button>
        </div>
      </header>

      <main ref={splitContainerRef} className="flex-1 min-h-0 flex flex-row overflow-hidden">
        <section
          ref={desktopContainerRef}
          onPointerEnter={() => {
            vncHoveredRef.current = true
            syncHostToSandbox()
          }}
          onPointerDown={() => syncHostToSandbox()}
          onPointerLeave={() => {
            vncHoveredRef.current = false
            syncSandboxToHost()
          }}
          style={
            !isFullscreen && isAgentPanelOpen
              ? { width: `${splitPct}%` }
              : undefined
          }
          className={
            isFullscreen
              ? 'fixed inset-0 z-50 w-screen h-screen bg-black p-0 m-0 flex flex-col min-w-0'
              : !isAgentPanelOpen
              ? 'w-full h-full p-0 m-0 flex flex-col min-w-0'
              : 'h-full p-2.5 pr-1 flex flex-col min-w-0'
          }
        >
          <div
            className={
              isFullscreen
                ? 'bg-black w-full h-full flex-1 min-h-0 relative overflow-hidden flex flex-col'
                : !isAgentPanelOpen
                ? `bg-[#181A1F] w-full h-full flex-1 min-h-0 relative overflow-hidden flex flex-col transition-colors ${
                    status === 'human_control' ? 'border-2 border-[#D95D39]' : ''
                  }`
                : `bg-[#181A1F] rounded-2xl shadow-sm overflow-hidden flex-1 min-h-0 relative flex flex-col transition-colors ${
                    status === 'human_control'
                      ? 'border-2 border-[#D95D39]'
                      : 'border border-[#DCD9D2]'
                  }`
            }
          >
            <div className="flex-1 min-h-0 bg-[#181A1F] relative overflow-hidden">
              {isResizingSplit && (
                <div className="absolute inset-0 z-30 cursor-col-resize" />
              )}
            <div className="absolute top-3 right-3 z-20 flex items-center gap-2">
              {isFullscreen && (
                <button
                  type="button"
                  onClick={toggleFullscreen}
                  className="px-3 py-1 rounded-full bg-[#1A1917]/90 hover:bg-[#D95D39] border border-white/20 text-[11px] font-medium text-white shadow-lg backdrop-blur-sm transition-colors"
                >
                  Exit Fullscreen
                </button>
              )}
              {isFullscreen && !isAgentPanelOpen && (
                <button
                  type="button"
                  onClick={() => {
                    toggleFullscreen()
                    setIsAgentPanelOpen(true)
                  }}
                  className="px-3 py-1 rounded-full bg-[#1A1917]/90 hover:bg-[#2E2D2A] border border-white/20 text-[11px] font-medium text-white shadow-lg backdrop-blur-sm transition-colors"
                >
                  Show Agent
                </button>
              )}
              {status === 'human_control' ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#D95D39] px-3 py-1 text-[11px] font-mono font-semibold text-white shadow-lg">
                  <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
                  Human Driving
                </span>
              ) : (
                isActive && (
                  <button
                    type="button"
                    onClick={handleTakeControl}
                    className="px-3 py-1 rounded-full bg-[#1A1917]/90 hover:bg-[#D95D39] border border-white/20 text-[11px] font-medium text-white shadow-lg backdrop-blur-sm transition-colors"
                  >
                    Take Control
                  </button>
                )
              )}
            </div>

            {status === 'human_control' && (
              <div className="absolute bottom-3 inset-x-3 z-20 rounded-xl bg-[#1A1917]/95 border border-[#D95D39] p-2.5 flex flex-col gap-2 shadow-xl backdrop-blur-md">
                {humanRequest?.reason && (
                  <p className="text-[11px] leading-snug text-amber-200/95 px-0.5">
                    <span className="font-semibold text-amber-300">Task: </span>
                    {humanRequest.reason}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={handoffNote}
                    onChange={(e) => setHandoffNote(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleResume()
                    }}
                    placeholder="Optional handoff note (e.g. I solved the CAPTCHA / logged in)…"
                    className="flex-1 min-w-[200px] px-2.5 py-1.5 rounded-lg bg-white/10 border border-white/15 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D95D39]"
                  />
                  <button
                    type="button"
                    onClick={handleResume}
                    className="px-3.5 py-1.5 rounded-lg bg-[#D95D39] hover:bg-[#C24E2C] text-white text-xs font-semibold transition-colors whitespace-nowrap"
                  >
                    Resume Agent →
                  </button>
                </div>
              </div>
            )}
            <iframe
              key={vncKey}
              className="novnc-iframe w-full h-full block border-0"
              src={`${novncBaseUrl}/vnc.html?autoconnect=true&resize=scale&view_only=false`}
              title="Virtual Desktop"
              allow="clipboard-read; clipboard-write"
              onLoad={() => setVncError(false)}
              onError={() => setVncError(true)}
            />

            {ripple && (
              <div
                key={ripple.id}
                style={{
                  left: `${(ripple.x / 1000) * 100}%`,
                  top: `${(ripple.y / 1000) * 100}%`
                }}
                className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none z-20 flex flex-col items-center gap-1"
              >
                <span className="relative flex h-8 w-8 items-center justify-center">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-sky-400/60" />
                  <span className="h-5 w-5 rounded-full border-2 border-sky-400 bg-sky-400/20 shadow" />
                </span>
                <span className="rounded-full bg-[#1A1917]/90 border border-white/15 px-2 py-0.5 text-[10px] font-mono text-white shadow">
                  {ripple.label}
                </span>
              </div>
            )}

            {humanRequest && status !== 'human_control' && (
              <div className="absolute inset-0 bg-[#1A1917]/60 flex items-center justify-center z-10 p-4">
                <div className="bg-white rounded-2xl p-5 max-w-md w-full shadow-2xl border border-amber-300 space-y-3">
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-amber-500 animate-pulse" />
                    <h3 className="text-sm font-semibold text-[#1A1917]">Human Action Required</h3>
                  </div>
                  <p className="text-xs text-[#4A4843] leading-relaxed">{humanRequest.thought}</p>
                  <div className="bg-amber-50 border border-amber-200 rounded-xl p-3">
                    <p className="text-xs text-amber-950">
                      <strong>Reason:</strong> {humanRequest.reason}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleTakeControl}
                      className="flex-1 py-2.5 rounded-xl border border-[#E4E2DD] bg-[#FAF9F6] hover:bg-[#F2EFE9] text-[#1A1917] text-xs font-semibold transition-colors"
                    >
                      Take Control
                    </button>
                    <button
                      type="button"
                      onClick={handleResume}
                      className="flex-[1.3] py-2.5 rounded-xl bg-[#1A1917] hover:bg-[#2E2D2A] text-white text-xs font-semibold transition-colors"
                    >
                      I've Completed This — Resume
                    </button>
                  </div>
                </div>
              </div>
            )}
            </div>

            {isAgentPanelOpen && !isFullscreen && (
            <div className="shrink-0 bg-[#ECE9E2] border-t border-[#DCD9D2]">
              <div className="px-3 py-1.5 flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1 bg-[#EFECE6]/80 p-0.5 rounded-lg border border-[#E4E2DD]">
                  <button
                    type="button"
                    onClick={() => {
                      if (workbenchOpen && workbenchTab === 'terminal') {
                        setWorkbenchOpen(false)
                      } else {
                        setWorkbenchOpen(true)
                        setWorkbenchTab('terminal')
                      }
                    }}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-mono font-medium transition-all flex items-center gap-1.5 ${
                      workbenchOpen && workbenchTab === 'terminal'
                        ? 'bg-white text-[#1A1917] shadow-2xs border border-[#DCD9D2]'
                        : 'text-[#4A4843] hover:text-[#1A1917] border border-transparent'
                    }`}
                  >
                    {workbenchOpen && workbenchTab === 'terminal' && (
                      <span className="h-1.5 w-1.5 rounded-full bg-[#D95D39]" />
                    )}
                    <span>&gt;_ Terminal</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (workbenchOpen && workbenchTab === 'editor') {
                        setWorkbenchOpen(false)
                      } else {
                        setWorkbenchOpen(true)
                        setWorkbenchTab('editor')
                      }
                    }}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-mono font-medium transition-all flex items-center gap-1.5 ${
                      workbenchOpen && workbenchTab === 'editor'
                        ? 'bg-white text-[#1A1917] shadow-2xs border border-[#DCD9D2]'
                        : 'text-[#4A4843] hover:text-[#1A1917] border border-transparent'
                    }`}
                  >
                    {workbenchOpen && workbenchTab === 'editor' && (
                      <span className="h-1.5 w-1.5 rounded-full bg-[#D95D39]" />
                    )}
                    <span>Editor</span>
                    {editorFile && editorFile.content !== editorFile.savedContent && (
                      <span className="text-[11px] font-bold text-[#D95D39] leading-none" title="Unsaved changes">*</span>
                    )}
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  {workbenchOpen && workbenchTab === 'terminal' && termLogs.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setTermLogs([])}
                      className="text-[11px] text-[#6E6B64] hover:text-[#1A1917] px-2 py-0.5 rounded hover:bg-[#EBE9E3] transition-colors"
                    >
                      Clear
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setWorkbenchOpen(o => !o)}
                    className="text-[11px] font-mono text-[#6E6B64] hover:text-[#1A1917] px-2 py-0.5 rounded-md hover:bg-[#EBE9E3]/70 transition-colors"
                  >
                    {workbenchOpen ? '▾ Hide' : '▸ Open Workbench'}
                  </button>
                </div>
              </div>

            {workbenchOpen && workbenchTab === 'terminal' && (
              <div className="h-[220px] bg-[#181A1F] text-slate-100 flex flex-col">
                <div className="flex-1 min-h-0 overflow-y-auto p-3 font-mono text-[11px] space-y-2">
                  {termLogs.length === 0 ? (
                    <div className="text-slate-400">
                      Interactive sandbox shell in <span className="text-slate-200">/workspace</span>. Run commands directly without consuming agent steps.
                    </div>
                  ) : (
                    termLogs.map((entry) => (
                      <div key={entry.id} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-emerald-400">
                          <span>/workspace $ {entry.command}</span>
                          <span className={`text-[10px] ${entry.exit_code === 0 ? 'text-slate-400' : 'text-red-400'}`}>
                            exit {entry.exit_code}
                          </span>
                        </div>
                        {entry.stdout && (
                          <pre className="whitespace-pre-wrap break-words text-slate-200 m-0 leading-relaxed">
                            {entry.stdout}
                          </pre>
                        )}
                        {entry.stderr && (
                          <pre className="whitespace-pre-wrap break-words text-red-300 m-0 leading-relaxed">
                            {entry.stderr}
                          </pre>
                        )}
                      </div>
                    ))
                  )}
                  <div ref={termEndRef} />
                </div>
                <form onSubmit={handleTermExec} className="shrink-0 border-t border-white/10 px-3 py-1.5 flex items-center gap-2 bg-[#121418]">
                  <span className="text-[11px] font-mono text-[#D95D39] shrink-0">/workspace $</span>
                  <input
                    id="workbench-term-input"
                    name="terminalCommand"
                    type="text"
                    value={termInput}
                    onChange={(e) => setTermInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'ArrowUp' && termHistory.length > 0) {
                        e.preventDefault()
                        const nextIdx = Math.min(termHistIdx + 1, termHistory.length - 1)
                        setTermHistIdx(nextIdx)
                        setTermInput(termHistory[nextIdx])
                      } else if (e.key === 'ArrowDown') {
                        e.preventDefault()
                        const nextIdx = termHistIdx - 1
                        if (nextIdx < 0) {
                          setTermHistIdx(-1)
                          setTermInput('')
                        } else {
                          setTermHistIdx(nextIdx)
                          setTermInput(termHistory[nextIdx])
                        }
                      }
                    }}
                    disabled={termRunning}
                    placeholder={termRunning ? 'Running…' : 'Enter bash command (↑/↓ for history)…'}
                    className="flex-1 bg-transparent text-xs font-mono text-white placeholder:text-slate-500 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={termRunning || !termInput.trim()}
                    className="px-2.5 py-1 rounded bg-[#D95D39] hover:bg-[#c35130] text-white text-[11px] font-medium disabled:opacity-40"
                  >
                    {termRunning ? 'Running…' : 'Run'}
                  </button>
                </form>
              </div>
            )}

            {workbenchOpen && workbenchTab === 'editor' && (
              <div className="h-[240px] bg-white flex flex-col">
                {editorLoading ? (
                  <div className="flex-1 flex items-center justify-center text-xs text-[#6E6B64]">
                    Loading file…
                  </div>
                ) : !editorFile ? (
                  <div className="flex-1 flex flex-col items-center justify-center text-xs text-[#6E6B64] p-4 text-center">
                    <p className="m-0">Click <strong>Edit</strong> on any code or text file in the <strong>Files</strong> tab to edit it here.</p>
                  </div>
                ) : (
                  <>
                    <div className="px-3 py-1.5 border-b border-[#EAE8E2] bg-[#FAF9F6] flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-[11px] font-mono font-semibold text-[#1A1917] truncate" title={editorFile.path}>
                          {editorFile.path.replace(/^\/tmp\/work\//, '/workspace/')}
                        </span>
                        {editorFile.content !== editorFile.savedContent && (
                          <span className="text-[10px] font-mono text-[#D95D39]">Unsaved</span>
                        )}
                        {editorStatusMsg && (
                          <span className="text-[10px] font-mono text-emerald-700">{editorStatusMsg}</span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={askAgentToReviewEditorFile}
                          className="px-2 py-1 rounded-md border border-[#DCD9D2] bg-white hover:bg-[#F5F4F0] text-[10px] font-medium text-[#1A1917]"
                        >
                          Ask Agent to Review
                        </button>
                        <button
                          type="button"
                          onClick={saveEditorFile}
                          disabled={editorSaving || editorFile.content === editorFile.savedContent}
                          className="px-2.5 py-1 rounded-md bg-[#1A1917] hover:bg-[#2E2D2A] text-white text-[10px] font-medium disabled:opacity-40"
                          title="Save to /workspace (Ctrl+S)"
                        >
                          {editorSaving ? 'Saving…' : 'Save to /workspace'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditorFile(null)
                            setEditorStatusMsg('')
                          }}
                          className="px-2 py-1 rounded-md border border-[#DCD9D2] bg-white hover:bg-[#F5F4F0] text-[10px] font-medium text-[#4A4843] hover:text-[#1A1917]"
                        >
                          Close File
                        </button>
                      </div>
                    </div>
                    <div className="flex-1 min-h-0 flex bg-[#181A1F] text-slate-100 overflow-hidden">
                      <div className="w-10 py-2.5 px-1.5 text-right font-mono text-[11px] leading-5 text-slate-500 bg-[#121418] select-none overflow-hidden">
                        {editorFile.content.split('\n').map((_, idx) => (
                          <div key={idx}>{idx + 1}</div>
                        ))}
                      </div>
                      <textarea
                        id="workbench-code-editor"
                        name="editorContent"
                        value={editorFile.content}
                        onChange={(e) => setEditorFile(prev => (prev ? { ...prev, content: e.target.value } : prev))}
                        onKeyDown={(e) => {
                          if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
                            e.preventDefault()
                            saveEditorFile()
                          }
                        }}
                        spellCheck={false}
                        className="flex-1 h-full p-2.5 bg-transparent font-mono text-[11px] leading-5 text-slate-100 focus:outline-none resize-none overflow-auto"
                      />
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
          )}
          </div>
        </section>

        {isAgentPanelOpen && !isFullscreen && (
          <div
            role="separator"
            aria-orientation="vertical"
            title="Drag to resize · Double-click to reset (65/35)"
            onPointerDown={() => setIsResizingSplit(true)}
            onDoubleClick={() => {
              setSplitPct(65)
              try {
                localStorage.setItem('ai_vd_split_pct', '65')
              } catch {
                // ignore
              }
            }}
            className="w-2.5 shrink-0 h-full flex items-center justify-center cursor-col-resize group select-none relative"
          >
            <div
              className={`w-[1px] h-full transition-colors ${
                isResizingSplit ? 'bg-[#D95D39]/60' : 'bg-transparent group-hover:bg-[#D95D39]/40'
              }`}
            />
            <div
              className={`absolute w-[3px] h-10 rounded-full transition-all ${
                isResizingSplit
                  ? 'bg-[#D95D39] h-14'
                  : 'bg-[#DCD9D2]/80 group-hover:bg-[#D95D39]/80 group-hover:h-12'
              }`}
            />
          </div>
        )}

        {isAgentPanelOpen && (
        <aside
          style={{ width: `${100 - splitPct}%` }}
          className="min-w-[360px] h-full p-2.5 pl-1 flex flex-col min-h-0"
        >
          <div className="bg-white rounded-2xl border border-[#E4E2DD] shadow-sm flex-1 min-h-0 flex flex-col overflow-hidden relative">
            {isAgentPanelOpen && (
              <>
            <div className="shrink-0 px-3 py-2.5 border-b border-[#E4E2DD] bg-[#FAF9F6]/60 flex items-center justify-between gap-2">
              <div className="inline-flex items-center bg-[#F5F4F0] p-1 rounded-xl border border-[#E4E2DD]/80">
                {[
                  { id: 'studio', label: 'Studio', count: 0 },
                  { id: 'files', label: 'Files', count: files.length },
                  { id: 'skills', label: 'Skills', count: skills.length },
                  { id: 'history', label: 'History', count: runHistory.length }
                ].map(tab => {
                  const selected = activeTab === tab.id
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`px-2.5 py-1 rounded-lg text-xs flex items-center gap-1.5 transition-all ${
                        selected
                          ? 'bg-white shadow-sm text-[#1A1917] font-semibold'
                          : 'text-[#6E6B64] hover:text-[#1A1917] font-medium'
                      }`}
                    >
                      {selected && <span className="h-1.5 w-1.5 rounded-full bg-[#D95D39]" />}
                      <span>{tab.label}</span>
                      {tab.count > 0 && (
                        <span className={`text-[10px] font-mono ${selected ? 'text-[#D95D39]' : 'text-[#8C887F]'}`}>
                          {tab.count}
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
              <button
                type="button"
                onClick={() => {
                  const next = !browserCtxOpen
                  setBrowserCtxOpen(next)
                  if (next) fetchBrowserContext()
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#E4E2DD] bg-white text-[10px] font-mono text-[#6E6B64] hover:text-[#1A1917] hover:bg-[#FAF9F6] transition-colors whitespace-nowrap shrink-0"
                title="Inspect active Firefox CDP tab"
              >
                <span className={`h-1.5 w-1.5 rounded-full ${(browserContext?.online ?? browserContext?.available) ? 'bg-[#16A34A]' : 'bg-[#B5B1A8]'}`} />
                <span>BiDi {(browserContext?.online ?? browserContext?.available) ? 'Online' : 'Offline'} {browserCtxOpen ? '▴' : '▾'}</span>
              </button>
            </div>

            {browserCtxOpen && (
              <div className="shrink-0 px-4 py-2.5 bg-[#FAF9F6] border-b border-[#E4E2DD] text-[11px] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-[#1A1917]">
                    WebDriver BiDi (:9222) · {(browserContext?.online ?? browserContext?.available) ? `${browserContext.tab_count} tab${browserContext.tab_count === 1 ? '' : 's'}` : 'Offline'}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={fetchBrowserContext}
                      className="text-[10px] text-[#6E6B64] hover:text-[#1A1917] underline"
                    >
                      Refresh
                    </button>
                    <button
                      type="button"
                      onClick={handleRestartBidi}
                      disabled={restartingBidi || isActive}
                      className="px-2 py-0.5 rounded bg-[#1A1917] hover:bg-[#2E2D2A] text-white text-[10px] font-medium disabled:opacity-40 transition-colors"
                    >
                      {restartingBidi ? 'Restarting…' : 'Restart Firefox BiDi'}
                    </button>
                  </div>
                </div>
                {(browserContext?.online ?? browserContext?.available) ? (
                  <div className="space-y-0.5">
                    <div className="font-medium text-[#1A1917] truncate">{browserContext.title || 'Untitled tab'}</div>
                    <div className="font-mono text-[10px] text-[#6E6B64] truncate">{browserContext.url}</div>
                  </div>
                ) : (
                  <div className="text-[#6E6B64]">
                    Firefox WebDriver BiDi (:9222) is not attached yet. Open a URL or click Restart Firefox BiDi.
                  </div>
                )}
              </div>
            )}

            {activeTab === 'studio' && (
              <>
                <div className="relative flex-1 min-h-0 flex flex-col">
                <div
                  ref={studioScrollRef}
                  onScroll={(e) => {
                    const el = e.currentTarget
                    const dist = el.scrollHeight - el.scrollTop - el.clientHeight
                    const near = dist < 80
                    isNearBottomRef.current = near
                    setShowJumpLatest(!near && !isEmptyStudio)
                  }}
                  className="flex-1 min-h-0 overflow-y-auto px-4 py-3 flex flex-col"
                >
                  {isEmptyStudio ? (
                    <div className="flex-1 flex items-center justify-center px-4">
                      <div className="text-center space-y-1.5">
                        <h2 className="text-[#1A1917] font-semibold text-base tracking-tight">
                          What should we build or automate?
                        </h2>
                        <p className="text-[#6E6B64] text-sm leading-relaxed">
                          Chat directly or dispatch any browser, file, or terminal task.
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3 pb-2">
                      {chatMessages.map((msg) => {
                        if (msg.role === 'run_summary' && finalSummary && msg.content.trim() === finalSummary.trim()) {
                          return null
                        }
                        return msg.role === 'user' ? (
                          <div key={msg.id} className="flex justify-end">
                            <div className="bg-[#1A1917] text-[#F5F4F0] rounded-2xl rounded-br-sm px-3.5 py-2.5 text-[13px] leading-relaxed max-w-[88%] whitespace-pre-wrap">
                              {msg.content}
                            </div>
                          </div>
                        ) : msg.role === 'run_summary' ? (
                          (() => {
                            if (msg.metadata?.status === 'failed' || (lastError && msg.content.trim() === lastError.trim())) {
                              if ((lastError && msg.content.trim() === lastError.trim()) || (status === 'failed' && lastError)) {
                                return null
                              }
                              return (
                                <ActionableErrorCard
                                  key={msg.id}
                                  error={msg.content}
                                  providerName={currentProvider?.name || provider}
                                  modelName={activeModel || model}
                                  onOpenSettings={() => setSettingsOpen(true)}
                                  onShowInTerminal={handleShowErrorInTerminal}
                                  compact
                                />
                              )
                            }
                            const archived = archivedRunsBySummaryId[msg.id]
                            const hasTaskSteps = (archived?.steps?.length || 0) > 0 || (msg.metadata?.steps || 0) > 0 || (!archived && steps.length > 0)
                            if (!hasTaskSteps) {
                              return (
                                <div key={msg.id} className="flex justify-start">
                                  <div className="bg-[#FAF9F6] border border-[#E4E2DD] rounded-2xl rounded-tl-sm px-3.5 py-2.5 text-[13px] leading-relaxed text-[#1A1917] max-w-[92%]">
                                    <MarkdownContent content={msg.content} />
                                  </div>
                                </div>
                              )
                            }
                            return (
                              <div key={msg.id} className="space-y-2.5">
                                {archived?.steps?.length > 0 && (
                                  <div className="space-y-2">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setArchivedRunsBySummaryId(prev => ({
                                          ...prev,
                                          [msg.id]: {
                                            ...prev[msg.id],
                                            expanded: !prev[msg.id]?.expanded
                                          }
                                        }))
                                      }
                                      className="inline-flex items-center gap-2 text-[11px] font-mono text-[#6E6B64] hover:text-[#1A1917] py-0.5 transition-colors"
                                    >
                                      <span>
                                        {archived?.expanded ? '▾ Hide steps' : '▸ Show steps'}
                                      </span>
                                      <span className="px-1.5 py-0.5 rounded-full bg-[#F5F4F0] text-[#4A4843] border border-[#E4E2DD] text-[10px]">
                                        {archived.steps.length}
                                      </span>
                                    </button>
                                    {archived?.expanded && (
                                      <div className="space-y-2.5 pl-2 border-l border-[#E4E2DD]">
                                        {archived.steps.map((step, idx) => (
                                          <StepCard
                                            key={`${msg.id}-${step.step}`}
                                            step={step}
                                            primaryModel={model}
                                            isLast={idx === archived.steps.length - 1}
                                            hasCheckpoint={checkpointSteps.has(step.step)}
                                            canRewind={!isActive}
                                            rewindingStep={rewindingStep}
                                            onRewind={handleRewindCheckpoint}
                                            onInspectImage={(src, stepNum) => setLightbox({ src, stepNum })}
                                          />
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                )}
                                <div className="rounded-2xl border border-[#E4E2DD] bg-white overflow-hidden shadow-2xs">
                                  <div className="bg-[#ECE9E2] border-b border-[#DCD9D2] px-4 py-2 flex items-center gap-1.5">
                                    <span className="h-1.5 w-1.5 rounded-full bg-[#D95D39]" />
                                    <svg className="h-3.5 w-3.5 text-[#D95D39]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                                      <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
                                    </svg>
                                    <span className="text-[10px] font-mono uppercase tracking-wider font-semibold text-[#1A1917]">
                                      Deliverable
                                    </span>
                                  </div>
                                  <div className="px-4 py-3.5 text-[13px] leading-relaxed text-[#1A1917]">
                                    <MarkdownContent content={msg.content} />
                                  </div>
                                </div>
                              </div>
                            )
                          })()
                        ) : (
                          <div key={msg.id} className="flex justify-start">
                            <div className="bg-[#FAF9F6] border border-[#E4E2DD] rounded-2xl rounded-tl-sm px-3.5 py-2.5 text-[13px] leading-relaxed text-[#1A1917] max-w-[92%]">
                              <MarkdownContent content={msg.content} />
                            </div>
                          </div>
                        )
                      })}

                      {sendingChat && (
                        <div className="flex justify-start" aria-label="Waiting for reply">
                          <div className="bg-[#F8F7F4] border border-[#EAE8E2] rounded-2xl rounded-bl-sm px-3.5 py-2.5 inline-flex items-center gap-1.5">
                            <span className="h-1.5 w-1.5 rounded-full bg-[#6E6B64] animate-pulse" />
                            <span className="h-1.5 w-1.5 rounded-full bg-[#6E6B64] animate-pulse [animation-delay:150ms]" />
                            <span className="h-1.5 w-1.5 rounded-full bg-[#6E6B64] animate-pulse [animation-delay:300ms]" />
                          </div>
                        </div>
                      )}

                      <MilestonePlan plan={plan} isRunning={status === 'running' || status === 'planning'} />
                      <ScratchpadBadge scratchpad={scratchpad} />

                      {(humanRequest || status === 'paused') && (
                        <div className={`rounded-xl border p-3.5 space-y-2.5 ${
                          status === 'human_control'
                            ? 'border-[#D95D39]/40 bg-[#D95D39]/5 text-[#1A1917]'
                            : 'border-amber-300 bg-amber-50 text-amber-950'
                        }`}>
                          <div className={`flex items-center gap-2 text-xs font-semibold ${
                            status === 'human_control' ? 'text-[#B34323]' : 'text-amber-900'
                          }`}>
                            <span className={`h-2 w-2 rounded-full animate-pulse ${
                              status === 'human_control' ? 'bg-[#D95D39]' : 'bg-amber-500'
                            }`} />
                            <span>
                              {status === 'human_control'
                                ? 'Human Driving'
                                : humanRequest
                                ? 'Human Action Required'
                                : 'Execution Paused'}
                            </span>
                          </div>
                          {humanRequest?.reason && (
                            <p className={`text-xs leading-relaxed ${
                              status === 'human_control' ? 'text-[#4A4843]' : 'text-amber-900'
                            }`}>{humanRequest.reason}</p>
                          )}
                          <button
                            type="button"
                            onClick={handleResume}
                            className="w-full py-2 rounded-lg bg-[#1A1917] hover:bg-[#2E2D2A] text-white text-xs font-semibold transition-colors"
                          >
                            {status === 'human_control' ? 'Resume Agent →' : "I've Completed This — Resume"}
                          </button>
                        </div>
                      )}

                      {rewindBanner && (
                        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-900">
                          {rewindBanner}
                        </div>
                      )}

                      {steps.length > 0 && (
                        <div className="pt-2 border-t border-[#EAE8E2] space-y-2">
                          <button
                            type="button"
                            onClick={() => setStepsExpanded(e => !e)}
                            className="inline-flex items-center gap-2 text-[11px] font-mono text-[#6E6B64] hover:text-[#1A1917] py-0.5 transition-colors"
                          >
                            <span>
                              {stepsExpanded ? '▾ Hide steps' : '▸ Show steps'}
                            </span>
                            <span className="px-1.5 py-0.5 rounded-full bg-[#F5F4F0] text-[#4A4843] border border-[#E4E2DD] text-[10px]">
                              {steps.length}
                            </span>
                          </button>
                          {stepsExpanded && (
                            <div className="space-y-2.5 pl-2 border-l border-[#E4E2DD]">
                              {steps.map((step, idx) => (
                                <StepCard
                                  key={step.step}
                                  step={step}
                                  primaryModel={model}
                                  isLast={idx === steps.length - 1}
                                  hasCheckpoint={checkpointSteps.has(step.step)}
                                  canRewind={!isActive}
                                  rewindingStep={rewindingStep}
                                  onRewind={handleRewindCheckpoint}
                                  onInspectImage={(src, stepNum) => setLightbox({ src, stepNum })}
                                />
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {finalSummary && status !== 'failed' && (steps.length > 0 || persistedStepCount > 0 ? (
                        <div className="rounded-2xl border border-[#E4E2DD] bg-white overflow-hidden shadow-2xs">
                          <div className="bg-[#ECE9E2] border-b border-[#DCD9D2] px-4 py-2 flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider font-semibold text-[#1A1917]">
                              <span className="h-1.5 w-1.5 rounded-full bg-[#D95D39]" />
                              <svg className="h-3.5 w-3.5 text-[#D95D39]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
                              </svg>
                              Deliverable
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={handleSaveMarkdownDeliverable}
                                disabled={savingMd}
                                className="px-2 py-0.5 rounded-md border border-[#E4E2DD] bg-white text-[11px] font-medium text-[#2C2B28] hover:bg-[#F5F4F0] disabled:opacity-50 transition-colors"
                              >
                                {savingMd ? 'Saving…' : savedMdPath ? 'Saved .md' : 'Save .md'}
                              </button>
                              <button
                                type="button"
                                onClick={copySummary}
                                className="px-2 py-0.5 rounded-md border border-[#E4E2DD] bg-white text-[11px] font-medium text-[#2C2B28] hover:bg-[#F5F4F0] transition-colors"
                              >
                                {copiedSummary ? 'Copied' : 'Copy'}
                              </button>
                            </div>
                          </div>
                          <div className="px-4 py-3.5 text-[13px] leading-relaxed text-[#1A1917] space-y-2">
                            <MarkdownContent content={finalSummary} />
                            {savedMdPath && (
                              <div className="text-[10px] font-mono text-emerald-700 pt-1">
                                Saved to /tmp/work/{savedMdPath}
                              </div>
                            )}
                          </div>
                          {rewindBanner && (
                        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-900">
                          {rewindBanner}
                        </div>
                      )}

                      {steps.length > 0 && (
                            <div className="pt-2 border-t border-[#EAE8E2] flex gap-1.5">
                              <input
                                type="text"
                                value={skillNameInput}
                                onChange={(e) => setSkillNameInput(e.target.value)}
                                placeholder="Skill name…"
                                className="flex-1 px-2.5 py-1 rounded-lg border border-[#DCD9D2] bg-white text-[11px] font-mono text-[#1A1917] placeholder:text-[#8C887F] focus:outline-none focus:border-[#1A1917]"
                              />
                              <button
                                type="button"
                                onClick={handleSaveSkill}
                                disabled={savingSkill}
                                className="px-2.5 py-1 rounded-lg bg-[#1A1917] hover:bg-[#2E2D2A] text-white text-[11px] font-medium disabled:opacity-50 transition-colors"
                              >
                                {savingSkill ? 'Saving…' : 'Save Skill'}
                              </button>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="flex justify-start">
                          <div className="bg-[#FAF9F6] border border-[#E4E2DD] rounded-2xl rounded-tl-sm px-3.5 py-2.5 text-[13px] leading-relaxed text-[#1A1917] max-w-[92%]">
                            <MarkdownContent content={finalSummary} />
                          </div>
                        </div>
                      ))}

                      {lastError && (
                        <ActionableErrorCard
                          error={lastError}
                          providerName={currentProvider?.name || provider}
                          modelName={activeModel || model}
                          onOpenSettings={() => setSettingsOpen(true)}
                          onShowInTerminal={handleShowErrorInTerminal}
                        />
                      )}

                      {status === 'running' && (
                        <div className="flex items-center gap-1.5 px-2 py-2" aria-label="Working">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#6E6B64] animate-pulse" />
                          <span className="h-1.5 w-1.5 rounded-full bg-[#6E6B64] animate-pulse [animation-delay:150ms]" />
                          <span className="h-1.5 w-1.5 rounded-full bg-[#6E6B64] animate-pulse [animation-delay:300ms]" />
                        </div>
                      )}

                      <div ref={studioEndRef} />
                    </div>
                  )}
                </div>
                {showJumpLatest && (
                  <button
                    type="button"
                    onClick={() => {
                      isNearBottomRef.current = true
                      setShowJumpLatest(false)
                      studioEndRef.current?.scrollIntoView({ behavior: 'smooth' })
                    }}
                    className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 px-3 py-1 rounded-full bg-[#1A1917] hover:bg-[#2E2D2A] text-white text-[11px] font-medium shadow-lg border border-white/15 transition-colors"
                  >
                    ↓ Latest
                  </button>
                )}
                </div>

                <div
                  onDragOver={(e) => {
                    e.preventDefault()
                    setComposerDragOver(true)
                  }}
                  onDragLeave={() => setComposerDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault()
                    setComposerDragOver(false)
                    if (e.dataTransfer?.files?.length) {
                      handleFileUpload(e.dataTransfer.files)
                    }
                  }}
                  className={`shrink-0 p-3.5 border-t bg-white transition-colors ${
                    composerDragOver
                      ? 'border-2 border-dashed border-[#D95D39] bg-[#D95D39]/5'
                      : 'border-[#EAE8E2]'
                  }`}
                >
                  <input
                    ref={fileUploadInputRef}
                    type="file"
                    multiple
                    className="hidden"
                    onChange={(e) => handleFileUpload(e.target.files)}
                  />
                  {uploadedChips.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mb-2">
                      {uploadedChips.map((chip) => (
                        <span
                          key={chip.path}
                          className="inline-flex items-center gap-1 rounded-md border border-[#DCD9D2] bg-[#FAF9F6] px-2 py-0.5 text-[10px] font-mono text-[#1A1917]"
                        >
                          <span>{chip.name}</span>
                          <span className="text-[#8C887F]">({formatBytes(chip.size)})</span>
                          <button
                            type="button"
                            onClick={() => setUploadedChips(prev => prev.filter(x => x.path !== chip.path))}
                            className="text-[#8C887F] hover:text-[#D95D39] ml-0.5"
                            title="Dismiss"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="flex items-end gap-1.5 bg-white border border-[#E4E2DD] shadow-sm focus-within:border-[#D95D39]/60 rounded-2xl p-1.5 transition-all">
                    <button
                      type="button"
                      onClick={handleNewChat}
                      title="New Chat"
                      aria-label="New Chat"
                      className="h-8 w-8 shrink-0 rounded-xl border border-transparent hover:border-[#E4E2DD] hover:bg-[#FAF9F6] text-[#4A4843] hover:text-[#1A1917] flex items-center justify-center transition-colors"
                    >
                      <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      onClick={() => fileUploadInputRef.current?.click()}
                      disabled={uploadingFiles}
                      title="Upload files to /workspace"
                      aria-label="Upload files to /workspace"
                      className="h-8 w-8 shrink-0 rounded-xl border border-transparent hover:border-[#E4E2DD] hover:bg-[#FAF9F6] text-[#4A4843] hover:text-[#1A1917] flex items-center justify-center transition-colors disabled:opacity-40"
                    >
                      <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M18.375 12.739l-7.693 7.693a4.5 4.5 0 01-6.364-6.364l10.94-10.94A3 3 0 1119.5 7.372L8.552 18.32m.009-.01l-.01.01m5.699-9.941l-7.81 7.81a1.5 1.5 0 002.112 2.13" />
                      </svg>
                    </button>
                    <textarea
                      ref={composerInputRef}
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault()
                          handleSendChat()
                        }
                      }}
                      rows={1}
                      disabled={sendingChat}
                      placeholder={
                        status === 'paused' || humanRequest
                          ? 'Reply or steer the paused agent…'
                          : isActive
                          ? 'Steer the active run…'
                          : 'Ask or assign a desktop task…'
                      }
                      className="flex-1 px-2.5 py-1.5 text-xs leading-relaxed bg-transparent text-[#1A1917] placeholder:text-[#8C887F] focus:outline-none resize-none"
                    />
                    {(status === 'running' || status === 'planning') && (
                      <button
                        type="button"
                        onClick={handleStop}
                        title="Stop active run"
                        className="h-8 px-3 shrink-0 rounded-xl border border-[#E4E2DD] bg-[#FAF9F6] hover:bg-red-50 hover:border-red-200 hover:text-red-800 text-[#1A1917] text-xs font-medium flex items-center justify-center transition-colors whitespace-nowrap"
                      >
                        Stop
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleSendChat}
                      disabled={sendingChat || !chatInput.trim()}
                      title={['paused', 'awaiting_approval', 'human_control'].includes(status) ? 'Steer & Resume' : isActive ? 'Steer' : 'Send'}
                      className="h-8 px-3.5 shrink-0 rounded-xl bg-[#D95D39] hover:bg-[#c35130] text-white text-xs font-medium flex items-center justify-center disabled:bg-[#E8E5DE] disabled:text-[#8C887F] disabled:hover:bg-[#E8E5DE] disabled:cursor-not-allowed transition-colors whitespace-nowrap shadow-2xs"
                    >
                      {['paused', 'awaiting_approval', 'human_control'].includes(status) ? 'Steer & Resume' : isActive ? 'Steer' : 'Send'}
                    </button>
                  </div>
                </div>
              </>
            )}

            {activeTab === 'files' && (
              <div
                onDragOver={(e) => {
                  e.preventDefault()
                  setFilesDragOver(true)
                }}
                onDragLeave={() => setFilesDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault()
                  setFilesDragOver(false)
                  if (e.dataTransfer?.files?.length) {
                    handleFileUpload(e.dataTransfer.files)
                  }
                }}
                className={`flex-1 min-h-0 overflow-y-auto p-4 space-y-3 transition-colors ${
                  filesDragOver ? 'bg-[#D95D39]/5 ring-2 ring-inset ring-dashed ring-[#D95D39]' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-[#6E6B64] font-mono">
                    /workspace &amp; /root/Desktop
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => fileUploadInputRef.current?.click()}
                      disabled={uploadingFiles}
                      className="px-2.5 py-1 rounded-lg bg-[#1A1917] hover:bg-[#2E2D2A] text-white text-[11px] font-medium disabled:opacity-50"
                    >
                      {uploadingFiles ? 'Uploading…' : 'Upload'}
                    </button>
                    <button
                      type="button"
                      onClick={fetchFiles}
                      disabled={filesLoading}
                      className="px-2.5 py-1 rounded-lg border border-[#DCD9D2] bg-white hover:bg-[#FAF9F6] text-[11px] font-medium text-[#2C2B28] disabled:opacity-50"
                    >
                      {filesLoading ? 'Refreshing…' : 'Refresh'}
                    </button>
                  </div>
                </div>

                {previewFile && (
                  <div ref={filePreviewRef} className="rounded-xl border border-[#E4E2DD] bg-white overflow-hidden">
                    <div className="px-3 py-2 bg-[#FAF9F6] border-b border-[#E4E2DD] flex items-center justify-between gap-2">
                      <span className="text-xs font-mono font-medium text-[#1A1917] truncate">
                        {previewFile.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => setPreviewFile(null)}
                        className="text-[11px] text-[#6E6B64] hover:text-[#1A1917]"
                      >
                        Close
                      </button>
                    </div>
                    <FilePreviewBody file={previewFile} />
                  </div>
                )}

                {files.length === 0 ? (
                  <div className="py-12 text-center text-xs text-[#6E6B64]">
                    No files in <code className="text-[#1A1917]">/root/Desktop</code> or <code className="text-[#1A1917]">/tmp/work</code>.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {files.map((f) => (
                      <div
                        key={f.path}
                        className="rounded-xl border border-[#EAE8E2] bg-[#FAF9F6] p-2.5 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="rounded bg-white border border-[#E4E2DD] px-1.5 py-0.5 text-[10px] font-mono text-[#6E6B64]">
                              {f.folder}
                            </span>
                            <span className="text-xs font-mono font-medium text-[#1A1917] truncate" title={f.path}>
                              {f.name}
                            </span>
                            {fileBadges[f.path] && (
                              <span
                                className={`rounded px-1.5 py-0.5 text-[9px] font-mono font-semibold ${
                                  fileBadges[f.path] === 'NEW'
                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                    : 'bg-amber-50 text-amber-800 border border-amber-200'
                                }`}
                              >
                                {fileBadges[f.path]}
                              </span>
                            )}
                          </div>
                          <span className="text-[10px] font-mono tabular-nums text-[#8C887F]">
                            {formatBytes(f.size_bytes)}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {isTextEditableFile(f.name) && (
                            <button
                              type="button"
                              onClick={() => openFileInEditor(f.path, f.name)}
                              className="px-2.5 py-1 rounded-lg border border-[#DCD9D2] bg-white hover:bg-[#F5F4F0] text-[11px] font-medium text-[#1A1917]"
                            >
                              Edit
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openFilePreview(f.path)}
                            className="px-2.5 py-1 rounded-lg border border-[#DCD9D2] bg-white hover:bg-[#F5F4F0] text-[11px] font-medium text-[#2C2B28]"
                          >
                            Preview
                          </button>
                          <button
                            type="button"
                            onClick={() => downloadFile(f.path, f.name)}
                            className="px-2.5 py-1 rounded-lg bg-[#1A1917] hover:bg-[#2E2D2A] text-white text-[11px] font-medium"
                          >
                            Download
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'skills' && (
              <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-[#6E6B64] font-mono">/tmp/work/skills</span>
                  <button
                    type="button"
                    onClick={fetchSkills}
                    className="px-2.5 py-1 rounded-lg border border-[#DCD9D2] bg-white hover:bg-[#FAF9F6] text-[11px] font-medium text-[#2C2B28]"
                  >
                    Refresh
                  </button>
                </div>

                {skillDoc && (
                  <div className="rounded-xl border border-[#E4E2DD] bg-white overflow-hidden">
                    <div className="px-3 py-2 bg-[#FAF9F6] border-b border-[#E4E2DD] flex items-center justify-between gap-2">
                      <span className="text-xs font-mono font-medium text-[#1A1917] truncate">
                        {skillDoc.name}.md
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={saveSkillDoc}
                          disabled={savingSkillDoc}
                          className="px-2 py-0.5 rounded bg-[#1A1917] text-white text-[10px] font-medium disabled:opacity-50"
                        >
                          {savingSkillDoc ? 'Saving…' : 'Save'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setSkillDoc(null)}
                          className="text-[11px] text-[#6E6B64] hover:text-[#1A1917]"
                        >
                          Close
                        </button>
                      </div>
                    </div>
                    <textarea
                      value={skillDoc.content}
                      onChange={(e) => setSkillDoc(prev => ({ ...prev, content: e.target.value }))}
                      rows={10}
                      className="w-full p-3 text-xs font-mono bg-[#181A1F] text-slate-100 focus:outline-none resize-y"
                    />
                  </div>
                )}

                {skills.length === 0 ? (
                  <div className="py-12 text-center text-xs text-[#6E6B64]">
                    No saved skills yet. Complete a run in Studio to save one.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {skills.map((s) => {
                      const sched = schedules.find(sc => sc.skill_name === s.name)
                      return (
                      <div key={s.name} className="rounded-xl border border-[#EAE8E2] bg-[#FAF9F6] p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-mono font-semibold text-[#1A1917]">{s.name}</span>
                          <span className="text-[10px] font-mono tabular-nums text-[#6E6B64]">{s.step_count} steps</span>
                        </div>
                        <p className="text-xs text-[#4A4843] line-clamp-2">{s.goal}</p>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={isActive}
                            onClick={() => handleReplaySkill(s.name)}
                            className="px-3 py-1.5 rounded-lg bg-[#1A1917] hover:bg-[#2E2D2A] text-white text-[11px] font-medium disabled:opacity-40 transition-colors"
                          >
                            Replay Skill
                          </button>
                          {s.has_doc && (
                            <button
                              type="button"
                              onClick={() => openSkillDoc(s.name)}
                              className="px-2.5 py-1.5 rounded-lg border border-[#DCD9D2] bg-white hover:bg-[#F5F4F0] text-[#2C2B28] text-[11px] font-medium transition-colors"
                            >
                              SKILL.md
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDeleteSkill(s.name)}
                            className="ml-auto px-2.5 py-1.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-800 text-[11px] font-medium transition-colors"
                          >
                            Delete
                          </button>
                        </div>

                        <div className="pt-2 border-t border-[#EAE8E2] space-y-1.5">
                          {sched ? (
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                                <span className="text-[#4A4843]">
                                  Every {sched.interval_minutes}m · {sched.enabled ? 'Active' : 'Paused'}
                                  {sched.last_status ? ` · Last: ${sched.last_status}` : ''}
                                </span>
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => handleTriggerSchedule(sched.id)}
                                    className="px-2 py-0.5 rounded bg-white border border-[#DCD9D2] hover:bg-[#F5F4F0] text-[#1A1917]"
                                  >
                                    Trigger Now
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleToggleSchedule(sched)}
                                    className="px-2 py-0.5 rounded bg-white border border-[#DCD9D2] hover:bg-[#F5F4F0] text-[#1A1917]"
                                  >
                                    {sched.enabled ? 'Pause' : 'Enable'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleCopyWebhook(sched)}
                                    className="px-2 py-0.5 rounded bg-white border border-[#DCD9D2] hover:bg-[#F5F4F0] text-[#1A1917]"
                                  >
                                    {copiedWebhookId === sched.id ? 'Copied URL' : 'Webhook'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteSchedule(sched.id)}
                                    className="px-1.5 py-0.5 rounded text-red-700 hover:bg-red-50"
                                    title="Remove schedule"
                                  >
                                    ×
                                  </button>
                                </div>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1.5">
                              <select
                                value={scheduleIntervals[s.name] || '60'}
                                onChange={(e) => setScheduleIntervals(prev => ({ ...prev, [s.name]: e.target.value }))}
                                className="px-2 py-1 rounded border border-[#DCD9D2] bg-white text-[10px] font-mono text-[#1A1917]"
                              >
                                <option value="15">Every 15m</option>
                                <option value="60">Every 60m</option>
                                <option value="360">Every 6h</option>
                                <option value="1440">Every 24h</option>
                              </select>
                              <button
                                type="button"
                                onClick={() => handleSaveSchedule(s.name)}
                                className="px-2.5 py-1 rounded border border-[#DCD9D2] bg-white hover:bg-[#F5F4F0] text-[10px] font-medium text-[#1A1917]"
                              >
                                Schedule &amp; Webhook
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                      )
                    })}
                  </div>
                )}

                {scheduleRuns.length > 0 && (
                  <div className="pt-2 border-t border-[#EAE8E2] space-y-1.5">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-[#6E6B64]">
                      Recent Automation Runs
                    </span>
                    <div className="space-y-1">
                      {scheduleRuns.slice(0, 6).map((r) => (
                        <div key={r.id} className="rounded-lg border border-[#EAE8E2] bg-white px-2.5 py-1.5 flex items-center justify-between gap-2 text-[10px] font-mono">
                          <span className="truncate text-[#1A1917]">{r.skill_name} ({r.trigger_type})</span>
                          <span className={r.status === 'failed' ? 'text-red-700' : 'text-emerald-700'}>
                            {r.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'history' && (
              <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-[#6E6B64]">Saved locally</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleNewChat}
                      className="px-2.5 py-1 rounded-lg bg-[#1A1917] hover:bg-[#2E2D2A] text-white text-[11px] font-medium transition-colors"
                    >
                      + New Chat
                    </button>
                    {runHistory.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          fetch('/api/history', { method: 'DELETE' }).catch(() => {})
                          setRunHistory([])
                          localStorage.removeItem(HISTORY_STORAGE_KEY)
                        }}
                        className="text-[11px] text-[#6E6B64] hover:text-[#1A1917]"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>

                {runHistory.length === 0 ? (
                  <div className="py-12 text-center text-xs text-[#6E6B64]">
                    Completed runs will appear here.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {runHistory.map((item) => (
                      <div key={item.id} className="rounded-xl border border-[#EAE8E2] bg-[#FAF9F6] p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-mono tabular-nums text-[#6E6B64]">
                            {item.model} · {item.messageCount ? `${item.messageCount} msgs · ` : ''}{item.steps} steps · {formatDuration(item.duration)}
                          </span>
                          <span
                            className={`rounded-md px-1.5 py-0.5 text-[10px] font-medium border ${
                              ['done', 'completed'].includes(item.status)
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : ['failed', 'error'].includes(item.status)
                                ? 'bg-red-50 text-red-700 border-red-200'
                                : 'bg-[#EBE9E3] text-[#4A4843] border-[#DCD9D2]'
                            }`}
                          >
                            {item.status}
                          </span>
                        </div>
                        <p className="text-xs text-[#1A1917] font-medium line-clamp-2">{item.goal}</p>
                        {item.summary && (
                          <p className="text-[11px] text-[#6E6B64] line-clamp-2">{item.summary}</p>
                        )}
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={isActive}
                            onClick={() => handleOpenHistoryChat(item)}
                            className="px-2.5 py-1 rounded-lg bg-[#1A1917] hover:bg-[#2E2D2A] text-white text-[11px] font-medium disabled:opacity-40"
                          >
                            Open Chat
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const blob = new Blob([JSON.stringify(item, null, 2)], { type: 'application/json' })
                              const url = URL.createObjectURL(blob)
                              const a = document.createElement('a')
                              a.href = url
                              a.download = `run-${item.id || Date.now()}.json`
                              document.body.appendChild(a)
                              a.click()
                              a.remove()
                              URL.revokeObjectURL(url)
                            }}
                            className="px-2.5 py-1 rounded-lg border border-[#DCD9D2] bg-white hover:bg-[#F5F4F0] text-[11px] font-medium text-[#2C2B28]"
                          >
                            Export JSON
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteHistoryItem(item)}
                            className="ml-auto px-2.5 py-1 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-800 text-[11px] font-medium"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
              </>
            )}
          </div>
        </aside>
        )}
      </main>

      {settingsOpen && (
        <div
          onClick={() => setSettingsOpen(false)}
          className="fixed inset-0 z-50 bg-[#1A1917]/30 backdrop-blur-[2px] flex items-center justify-center p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-[90vw] max-w-3xl h-[min(82vh,620px)] bg-white rounded-2xl border border-[#DCD9D2] shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="shrink-0 px-5 py-3 bg-[#FAF9F6] border-b border-[#E4E2DD] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <svg className="h-4 w-4 text-[#1A1917]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.9}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
                <span className="text-[11px] font-mono font-semibold uppercase tracking-wider text-[#1A1917]">
                  Configuration
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="px-2.5 py-1 rounded-lg text-xs font-medium text-[#4A4843] hover:text-[#1A1917] hover:bg-[#EBE9E3] transition-colors"
              >
                Done ×
              </button>
            </div>

            <div className="flex-1 min-h-0 flex">
              <nav className="w-48 shrink-0 bg-[#F5F4F0] border-r border-[#E4E2DD] p-3 space-y-1">
                {[
                  {
                    id: 'models',
                    label: 'Model & Keys',
                    dot: provider !== 'ollama' && provider !== 'custom' && !isRealUiKey(apiKey) && !envKeyStatus[provider]
                  },
                  { id: 'desktop', label: 'Desktop & VNC' },
                  {
                    id: 'mcp',
                    label: 'MCP Servers',
                    badge: mcpServers.filter(s => s.enabled).length
                  }
                ].map((item) => {
                  const active = settingsTab === item.id
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSettingsTab(item.id)}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs transition-colors ${
                        active
                          ? 'bg-white text-[#1A1917] font-semibold border border-[#DCD9D2] shadow-xs'
                          : 'text-[#4A4843] hover:text-[#1A1917] hover:bg-[#EBE9E3]/70 font-medium border border-transparent'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        {active && <span className="h-3.5 w-0.5 rounded-full bg-[#D95D39]" />}
                        <span>{item.label}</span>
                      </span>
                      {item.dot && (
                        <span className="h-1.5 w-1.5 rounded-full bg-[#D95D39]" title="Missing API Key" />
                      )}
                      {typeof item.badge === 'number' && item.badge > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full bg-[#EBE9E3] text-[#1A1917] font-mono text-[10px]">
                          {item.badge}
                        </span>
                      )}
                    </button>
                  )
                })}
              </nav>

              <div className="flex-1 min-w-0 overflow-y-auto p-6 bg-white">
                {settingsTab === 'models' && (
                  <div className="space-y-5">
                    <div>
                      <h3 className="text-sm font-semibold text-[#1A1917]">Model &amp; API Keys</h3>
                      <p className="text-xs text-[#6E6B64] mt-0.5">Choose your active LLM provider, model, and stall timeout.</p>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label htmlFor="cfg-provider" className="block text-xs font-medium text-[#4A4843] mb-1.5">Provider</label>
                        <select
                          id="cfg-provider"
                          name="provider"
                          value={provider}
                          onChange={(e) => handleProviderChange(e.target.value)}
                          disabled={isActive}
                          className="w-full px-3 py-2 border border-[#DCD9D2] rounded-lg text-xs bg-white text-[#1A1917] focus:outline-none focus:border-[#1A1917]"
                        >
                          {providerCatalog.map(p => (
                            <option key={p.id} value={p.id}>{p.name}</option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1.5 gap-2">
                          <label className="text-xs font-medium text-[#4A4843]">
                            Model {modelsLiveStatus[provider]?.live ? <span className="text-[10px] text-emerald-700 font-mono">· Live</span> : ''}
                          </label>
                          <div className="flex items-center gap-2.5">
                            <button
                              type="button"
                              disabled={isActive || modelTesting}
                              onClick={handleTestModel}
                              className="text-[11px] font-mono text-[#1A1917] hover:text-[#D95D39] disabled:opacity-50"
                              title="Run a fast preflight completion probe on the active model and key"
                            >
                              {modelTesting ? 'Testing…' : 'Test'}
                            </button>
                            <span className="text-[#DCD9D2]">·</span>
                            <button
                              type="button"
                              disabled={isActive || modelsLoading}
                              onClick={() => fetchLiveModelsForProvider(provider, apiKey, customBaseUrl, cloudflareAccountId)}
                              className="text-[11px] font-mono text-[#6E6B64] hover:text-[#D95D39] disabled:opacity-50"
                              title="Refresh live models accessible to the active API key"
                            >
                              {modelsLoading ? 'Syncing…' : 'Refresh Models'}
                            </button>
                          </div>
                        </div>
                        <select
                          value={customModelMode ? '__custom__' : model}
                          disabled={isActive}
                          onChange={(e) => {
                            if (e.target.value === '__custom__') {
                              setCustomModelMode(true)
                            } else {
                              setCustomModelMode(false)
                              handleModelChange(e.target.value)
                            }
                          }}
                          className="w-full px-3 py-2 border border-[#DCD9D2] rounded-lg text-xs font-mono bg-white text-[#1A1917] focus:outline-none focus:border-[#1A1917]"
                        >
                          {(liveModelsByProvider[provider]?.length ? liveModelsByProvider[provider] : (currentProvider?.models || [])).map(m => (
                            <option key={m} value={m}>{m}</option>
                          ))}
                          <option value="__custom__">Custom...</option>
                        </select>
                        {modelTestResult && (
                          <div className="mt-1.5">
                            {modelTestResult.ok ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-mono bg-emerald-50 text-emerald-800 border border-emerald-200">
                                ✓ Ready · {modelTestResult.elapsed_ms}ms
                              </span>
                            ) : (
                              <span className="inline-block px-2 py-0.5 rounded-md text-[10px] font-mono bg-[#D95D39]/10 text-[#B84A29] border border-[#D95D39]/30 break-words">
                                {modelTestResult.error || 'Model check failed'}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {provider === 'cloudflare' && (
                      <div className="space-y-1.5">
                        <label htmlFor="cfg-cloudflare-account-id" className="block text-xs font-medium text-[#4A4843]">
                          Account ID
                        </label>
                        <input
                          id="cfg-cloudflare-account-id"
                          name="cloudflareAccountId"
                          type="text"
                          value={cloudflareAccountId}
                          disabled={isActive}
                          onChange={(e) => handleCloudflareAccountIdChange(e.target.value)}
                          placeholder="e.g. a1b2c3d4e5f6... (or set CLOUDFLARE_ACCOUNT_ID in .env)"
                          className="w-full px-3 py-2 border border-[#DCD9D2] rounded-lg text-xs font-mono bg-white text-[#1A1917] placeholder:text-[#8C887F] focus:outline-none focus:border-[#1A1917]"
                        />
                        <p className="text-[11px] leading-relaxed text-[#6E6B64] m-0">
                          Esper builds the Workers AI endpoint URL automatically from your Account ID.
                        </p>
                      </div>
                    )}

                    {provider === 'custom' && (
                      <div className="space-y-2">
                        <label htmlFor="cfg-custom-base-url" className="block text-xs font-medium text-[#4A4843]">
                          Base URL
                        </label>
                        <input
                          id="cfg-custom-base-url"
                          name="customBaseUrl"
                          type="text"
                          value={customBaseUrl}
                          disabled={isActive}
                          onChange={(e) => handleCustomBaseUrlChange(e.target.value)}
                          placeholder="https://your-endpoint.example.com/v1"
                          className="w-full px-3 py-2 border border-[#DCD9D2] rounded-lg text-xs font-mono bg-white text-[#1A1917] placeholder:text-[#8C887F] focus:outline-none focus:border-[#1A1917]"
                        />
                      </div>
                    )}

                    {customModelMode && (
                      <div>
                        <label className="block text-xs font-medium text-[#4A4843] mb-1.5">Custom Model ID</label>
                        <input
                          type="text"
                          value={model}
                          disabled={isActive}
                          onChange={(e) => handleModelChange(e.target.value)}
                          placeholder={provider === 'custom' ? '@cf/meta/llama-4-scout-17b-16e-instruct' : 'Enter custom model ID'}
                          className="w-full px-3 py-2 border border-[#DCD9D2] rounded-lg text-xs font-mono bg-white text-[#1A1917] placeholder:text-[#8C887F] focus:outline-none focus:border-[#1A1917]"
                        />
                      </div>
                    )}

                    <div className="rounded-xl bg-[#FAF9F6] border border-[#E4E2DD] px-3.5 py-2.5 text-[11px] leading-relaxed text-[#5C5953]">
                      Tip: Larger vision/reasoning models handle multi-step browser automation much more reliably. Smaller or free-tier models work well for simple tasks, but may retry, pause, or run slower on complex sites.
                    </div>

                    <div className="pt-4 border-t border-[#EAE8E2]">
                      <div className="flex items-center justify-between mb-1.5">
                        <label htmlFor="cfg-api-key" className="text-xs font-medium text-[#4A4843]">API Key</label>
                        {provider === 'ollama' ? (
                          <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-[#EBE9E3] text-[#4A4843]">
                            Local Ollama
                          </span>
                        ) : isRealUiKey(apiKey) ? (
                          <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-emerald-500/15 text-emerald-800 border border-emerald-600/20">
                            Using Desktop Key
                          </span>
                        ) : envKeyStatus[provider] && provider !== 'custom' ? (
                          <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-[#EBE9E3] text-[#1A1917] border border-[#DCD9D2]">
                            Using .env Key
                          </span>
                        ) : provider === 'custom' ? (
                          <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-[#EBE9E3] text-[#4A4843]">
                            Optional · Custom Key
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-[#D95D39]/10 text-[#D95D39] border border-[#D95D39]/25">
                            Missing Key
                          </span>
                        )}
                      </div>
                      <div className="relative">
                        <input
                          id="cfg-api-key"
                          name="apiKey"
                          autoComplete="off"
                          type={showApiKey ? 'text' : 'password'}
                          value={apiKey}
                          onChange={(e) => handleApiKeyChange(e.target.value)}
                          placeholder={
                            provider === 'ollama'
                              ? 'Not required for local Ollama'
                              : provider === 'cloudflare'
                              ? 'Enter Cloudflare API token (or set CLOUDFLARE_API_KEY in .env)'
                              : provider === 'custom'
                              ? 'Optional API key (leave blank for local servers)'
                              : envKeyStatus[provider]
                              ? 'Using server .env key (enter key to override)'
                              : 'Enter API key (stored locally in browser)'
                          }
                          className="w-full px-3 py-2 pr-24 border border-[#DCD9D2] rounded-lg text-xs font-mono bg-white text-[#1A1917] placeholder:text-[#8C887F] focus:outline-none focus:border-[#1A1917]"
                        />
                        <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-2.5">
                          {apiKey && (
                            <button
                              type="button"
                              onClick={() => handleApiKeyChange('')}
                              className="text-[11px] font-medium text-[#8C887F] hover:text-[#D95D39]"
                              title="Clear Desktop key and fall back to .env"
                            >
                              Clear
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setShowApiKey(s => !s)}
                            className="text-[11px] font-medium text-[#6E6B64] hover:text-[#1A1917]"
                          >
                            {showApiKey ? 'Hide' : 'Show'}
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="pt-4 border-t border-[#EAE8E2]">
                      <label className="block text-xs font-medium text-[#4A4843] mb-1.5">
                        Stall Timeout (seconds)
                      </label>
                      <input
                        type="number"
                        min={15}
                        max={300}
                        value={llmTimeout}
                        disabled={isActive}
                        onChange={(e) => {
                          setLlmTimeout(e.target.value)
                          localStorage.setItem('ai_vd_llm_timeout', e.target.value)
                        }}
                        className="w-40 px-3 py-2 border border-[#DCD9D2] rounded-lg text-xs font-mono bg-white text-[#1A1917] focus:outline-none focus:border-[#1A1917]"
                      />
                      <p className="text-[11px] text-[#6E6B64] mt-1">Maximum wait per streaming chunk before marking a step stalled.</p>
                    </div>
                  </div>
                )}

                {settingsTab === 'desktop' && (
                  <div className="space-y-4">
                    <div>
                      <h3 className="text-sm font-semibold text-[#1A1917]">Desktop &amp; VNC</h3>
                      <p className="text-xs text-[#6E6B64] mt-0.5">Manage the live Xfce virtual display and noVNC stream.</p>
                    </div>

                    <div className="space-y-2.5">
                      <div className="rounded-xl border border-[#E4E2DD] bg-[#FAF9F6]/60 p-4 flex items-center justify-between gap-4">
                        <div>
                          <div className="text-xs font-semibold text-[#1A1917]">Open noVNC in Browser Tab</div>
                          <div className="text-[11px] text-[#6E6B64] mt-0.5">Launch the standalone noVNC viewer on port 6080 for full-tab control.</div>
                        </div>
                        <a
                          href={`${novncBaseUrl}/vnc.html?autoconnect=true&resize=scale`}
                          target="_blank"
                          rel="noreferrer"
                          className="shrink-0 px-3 py-1.5 rounded-lg border border-[#DCD9D2] bg-white hover:bg-[#F5F4F0] text-xs font-medium text-[#1A1917] transition-colors whitespace-nowrap"
                        >
                          Open noVNC (:6080)
                        </a>
                      </div>

                      <div className="rounded-xl border border-[#E4E2DD] bg-[#FAF9F6]/60 p-4 flex items-center justify-between gap-4">
                        <div>
                          <div className="text-xs font-semibold text-[#1A1917]">Fullscreen Desktop</div>
                          <div className="text-[11px] text-[#6E6B64] mt-0.5">Expand the virtual display edge-to-edge across your screen.</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            toggleFullscreen()
                            setSettingsOpen(false)
                          }}
                          className="shrink-0 px-3 py-1.5 rounded-lg border border-[#DCD9D2] bg-white hover:bg-[#F5F4F0] text-xs font-medium text-[#1A1917] transition-colors whitespace-nowrap"
                        >
                          {isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
                        </button>
                      </div>

                      <div className="rounded-xl border border-[#E4E2DD] bg-[#FAF9F6]/60 p-4 flex items-center justify-between gap-4">
                        <div>
                          <div className="text-xs font-semibold text-[#1A1917]">Reconnect VNC Stream</div>
                          <div className="text-[11px] text-[#6E6B64] mt-0.5">Reload the embedded VNC iframe if the display freezes or disconnects.</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setVncError(false)
                            setVncKey(k => k + 1)
                          }}
                          className="shrink-0 px-3 py-1.5 rounded-lg border border-[#DCD9D2] bg-white hover:bg-[#F5F4F0] text-xs font-medium text-[#1A1917] transition-colors whitespace-nowrap"
                        >
                          Reconnect VNC
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {settingsTab === 'mcp' && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-semibold text-[#1A1917]">MCP Servers</h3>
                        <p className="text-xs text-[#6E6B64] mt-0.5">
                          {mcpServers.filter(s => s.enabled).length} of {mcpServers.length} enabled
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setMcpAddOpen(o => !o)}
                        className="px-3 py-1.5 rounded-lg bg-[#1A1917] hover:bg-[#2E2D2A] text-white text-xs font-medium transition-colors"
                      >
                        {mcpAddOpen || mcpServers.length === 0 ? 'Close Form' : '+ Add Server'}
                      </button>
                    </div>

                    {(mcpAddOpen || mcpServers.length === 0) && (
                      <form onSubmit={handleAddMcpServer} className="rounded-xl border border-[#DCD9D2] bg-[#FAF9F6] p-4 space-y-2.5">
                        <div className="grid grid-cols-3 gap-2">
                          <input
                            type="text"
                            value={mcpForm.name}
                            onChange={(e) => setMcpForm(f => ({ ...f, name: e.target.value }))}
                            placeholder="Server name"
                            className="col-span-2 px-2.5 py-1.5 border border-[#DCD9D2] rounded-lg text-xs bg-white text-[#1A1917] focus:outline-none focus:border-[#1A1917]"
                          />
                          <select
                            value={mcpForm.transport}
                            onChange={(e) => setMcpForm(f => ({ ...f, transport: e.target.value }))}
                            className="px-2.5 py-1.5 border border-[#DCD9D2] rounded-lg text-xs font-mono bg-white text-[#1A1917] focus:outline-none focus:border-[#1A1917]"
                          >
                            <option value="http">HTTP</option>
                            <option value="stdio">Stdio</option>
                          </select>
                        </div>
                        {mcpForm.transport === 'http' ? (
                          <div className="space-y-2">
                            <input
                              type="text"
                              value={mcpForm.url}
                              onChange={(e) => setMcpForm(f => ({ ...f, url: e.target.value }))}
                              placeholder="http://host.docker.internal:3001/mcp"
                              className="w-full px-2.5 py-1.5 border border-[#DCD9D2] rounded-lg text-xs font-mono bg-white text-[#1A1917] focus:outline-none focus:border-[#1A1917]"
                            />
                            <input
                              type="password"
                              value={mcpForm.auth_header}
                              onChange={(e) => setMcpForm(f => ({ ...f, auth_header: e.target.value }))}
                              placeholder="API Key / Bearer Token (optional)"
                              autoComplete="new-password"
                              className="w-full px-2.5 py-1.5 border border-[#DCD9D2] rounded-lg text-xs font-mono bg-white text-[#1A1917] focus:outline-none focus:border-[#1A1917]"
                            />
                          </div>
                        ) : (
                          <div className="space-y-2">
                            <div className="grid grid-cols-2 gap-2">
                              <input
                                type="text"
                                value={mcpForm.command}
                                onChange={(e) => setMcpForm(f => ({ ...f, command: e.target.value }))}
                                placeholder="Command (e.g. npx)"
                                className="px-2.5 py-1.5 border border-[#DCD9D2] rounded-lg text-xs font-mono bg-white text-[#1A1917] focus:outline-none focus:border-[#1A1917]"
                              />
                              <input
                                type="text"
                                value={mcpForm.args}
                                onChange={(e) => setMcpForm(f => ({ ...f, args: e.target.value }))}
                                placeholder="Args (space-sep)"
                                className="px-2.5 py-1.5 border border-[#DCD9D2] rounded-lg text-xs font-mono bg-white text-[#1A1917] focus:outline-none focus:border-[#1A1917]"
                              />
                            </div>
                            <textarea
                              rows={2}
                              value={mcpForm.env_text}
                              onChange={(e) => setMcpForm(f => ({ ...f, env_text: e.target.value }))}
                              placeholder="Env vars (optional, KEY=VALUE per line)"
                              className="w-full px-2.5 py-1.5 border border-[#DCD9D2] rounded-lg text-xs font-mono bg-white text-[#1A1917] focus:outline-none focus:border-[#1A1917] resize-y"
                            />
                          </div>
                        )}
                        <div className="flex items-center justify-end gap-2 pt-1">
                          {mcpServers.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setMcpAddOpen(false)}
                              className="px-3 py-1.5 rounded-lg border border-[#DCD9D2] bg-white hover:bg-[#F5F4F0] text-xs font-medium text-[#4A4843]"
                            >
                              Cancel
                            </button>
                          )}
                          <button
                            type="submit"
                            disabled={mcpSaving || !mcpForm.name.trim()}
                            className="px-4 py-1.5 rounded-lg bg-[#1A1917] hover:bg-[#2E2D2A] text-white text-xs font-medium disabled:opacity-40 transition-colors"
                          >
                            {mcpSaving ? 'Saving…' : 'Save Server'}
                          </button>
                        </div>
                      </form>
                    )}

                    {mcpServers.length > 0 && (
                      <div className="space-y-2.5">
                        {mcpServers.map((srv) => (
                          <div key={srv.id} className="rounded-xl border border-[#E4E2DD] bg-[#FAF9F6]/60 p-3.5 space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="text-xs font-mono font-semibold text-[#1A1917] truncate">
                                  {srv.name}
                                </span>
                                <span className="rounded px-1.5 py-0.5 text-[10px] font-mono uppercase bg-white text-[#6E6B64] border border-[#E4E2DD]">
                                  {srv.transport}
                                </span>
                                {srv.has_auth && (
                                  <span
                                    className="rounded px-1.5 py-0.5 text-[10px] font-mono bg-[#D95D39]/10 text-[#B84A29] border border-[#D95D39]/30"
                                    title={srv.auth_hint ? `Auth configured (${srv.auth_hint})` : 'Auth configured'}
                                  >
                                    Auth
                                  </span>
                                )}
                                {srv.tools?.length > 0 && (
                                  <span className="rounded px-1.5 py-0.5 text-[10px] font-mono bg-emerald-50 text-emerald-700 border border-emerald-200">
                                    {srv.tools.length} tools
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  disabled={mcpTestingId === srv.id}
                                  onClick={() => handleTestMcpServer(srv.id)}
                                  className="px-2 py-1 rounded-md border border-[#DCD9D2] bg-white hover:bg-[#F5F4F0] text-[11px] font-medium text-[#1A1917] disabled:opacity-40"
                                >
                                  {mcpTestingId === srv.id ? 'Testing…' : 'Test'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleToggleMcpServer(srv)}
                                  className={`px-2 py-1 rounded-md border text-[11px] font-medium ${
                                    srv.enabled
                                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                      : 'bg-white text-[#6E6B64] border-[#DCD9D2]'
                                  }`}
                                >
                                  {srv.enabled ? 'On' : 'Off'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteMcpServer(srv.id)}
                                  className="px-2 py-1 rounded-md border border-red-200 bg-red-50 hover:bg-red-100 text-[11px] text-red-800"
                                >
                                  ×
                                </button>
                              </div>
                            </div>
                            <div className="text-[11px] font-mono text-[#6E6B64] truncate">
                              {srv.transport === 'http' ? srv.url : `${srv.command} ${(srv.args || []).join(' ')}`}
                            </div>
                            {srv.last_error && (
                              <div className="text-[11px] font-mono text-red-700 truncate" title={srv.last_error}>
                                {srv.last_error}
                              </div>
                            )}
                            {srv.tools?.length > 0 && (
                              <div className="flex flex-wrap gap-1 pt-1">
                                {srv.tools.slice(0, 8).map((t) => (
                                  <span key={t.name} className="rounded bg-white border border-[#E4E2DD] px-1.5 py-0.5 text-[10px] font-mono text-[#2C2B28]">
                                    {t.name}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {lightbox && (
        <div
          onClick={() => setLightbox(null)}
          className="fixed inset-0 z-50 bg-[#1A1917]/75 flex items-center justify-center p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-4xl w-full rounded-2xl border border-[#E4E2DD] bg-white overflow-hidden shadow-2xl"
          >
            <div className="px-4 py-2.5 border-b border-[#E4E2DD] flex items-center justify-between">
              <span className="text-xs font-mono font-medium text-[#1A1917]">
                Step #{lightbox.stepNum} · Viewport
              </span>
              <button
                type="button"
                onClick={() => setLightbox(null)}
                className="text-xs text-[#6E6B64] hover:text-[#1A1917]"
              >
                Close
              </button>
            </div>
            <img src={lightbox.src} alt={`Step ${lightbox.stepNum}`} className="w-full h-auto block" />
          </div>
        </div>
      )}
    </div>
  )
}

export default App
