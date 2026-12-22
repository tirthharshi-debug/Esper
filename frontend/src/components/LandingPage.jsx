import React, { useState, useEffect, useRef } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import HeroWorkspaceDemo from './HeroWorkspaceDemo'
import geminiSvg from '@lobehub/icons-static-svg/icons/gemini.svg?raw'
import openaiSvg from '@lobehub/icons-static-svg/icons/openai.svg?raw'
import anthropicSvg from '@lobehub/icons-static-svg/icons/anthropic.svg?raw'
import groqSvg from '@lobehub/icons-static-svg/icons/groq.svg?raw'
import openrouterSvg from '@lobehub/icons-static-svg/icons/openrouter.svg?raw'
import ollamaSvg from '@lobehub/icons-static-svg/icons/ollama.svg?raw'

const GITHUB_REPO_URL = 'https://github.com/tirthharshi-debug/Esper'
const HERO_PHRASES = ['Linux desktop', 'Ubuntu sandbox', 'live browser']

const MINI_OS_PRESETS = [
  {
    id: 'pipeline',
    label: 'Data Pipeline',
    prompt:
      'Generate 2,500 noisy API access log rows into /workspace/raw_logs.csv, write a Python ETL cleaner that isolates corrupt rows into /workspace/corrupt.log, and output a summary metrics table.',
    badge: 'ETL · /workspace',
    steps: [
      {
        num: '01',
        label: 'Assign & Ground',
        cursor: { x: 26, y: 34 },
        cmd: '$ python3 -m py_compile generate_logs.py && python3 generate_logs.py',
        log: 'Generated 2,500 rows (15 malformed) -> /workspace/raw_logs.csv (128 KB)',
        milestones: [
          { title: 'Generate raw API access log dataset', status: 'done' },
          { title: 'Parse & quarantine malformed rows', status: 'active' },
          { title: 'Emit endpoint latency deliverable', status: 'pending' }
        ],
        som: [
          { id: 1, x: 14, y: 20, w: 32, h: 16, tag: 'raw_logs.csv' },
          { id: 2, x: 52, y: 20, w: 34, h: 16, tag: 'etl_clean.py' },
          { id: 3, x: 14, y: 58, w: 72, h: 20, tag: 'Run Pipeline' }
        ]
      },
      {
        num: '02',
        label: 'Parse & Quarantine',
        cursor: { x: 66, y: 28 },
        cmd: '$ python3 etl_clean.py --input raw_logs.csv --bad corrupt.log',
        log: 'Parsed 2,485 valid rows · Quarantined 15 corrupt rows -> /workspace/corrupt.log',
        milestones: [
          { title: 'Generate raw API access log dataset', status: 'done' },
          { title: 'Parse & quarantine malformed rows', status: 'done' },
          { title: 'Emit endpoint latency deliverable', status: 'active' }
        ],
        som: [
          { id: 1, x: 14, y: 20, w: 32, h: 16, tag: '2,485 valid' },
          { id: 2, x: 52, y: 20, w: 34, h: 16, tag: '15 corrupt' },
          { id: 3, x: 14, y: 58, w: 72, h: 20, tag: 'Verify Schema' }
        ]
      },
      {
        num: '03',
        label: 'Compute Latency',
        cursor: { x: 46, y: 66 },
        cmd: '$ python3 -c "import json; print(len(json.load(open(\'metrics.json\'))))"',
        log: 'Aggregated p50/p95/p99 across 4 endpoints -> /workspace/metrics.json',
        milestones: [
          { title: 'Generate raw API access log dataset', status: 'done' },
          { title: 'Parse & quarantine malformed rows', status: 'done' },
          { title: 'Emit endpoint latency deliverable', status: 'done' }
        ],
        som: [
          { id: 1, x: 14, y: 20, w: 32, h: 16, tag: 'metrics.json' },
          { id: 2, x: 52, y: 20, w: 34, h: 16, tag: 'summary.md' },
          { id: 3, x: 14, y: 58, w: 72, h: 20, tag: 'Export Table' }
        ]
      },
      {
        num: '04',
        label: 'Deliver Sheet',
        cursor: { x: 78, y: 72 },
        cmd: 'action: "done" -> DELIVERABLE verified (3 artifacts in /workspace)',
        log: 'Pipeline complete · 2,485 clean rows · 15 corrupt rows isolated',
        milestones: [
          { title: 'Generate raw API access log dataset', status: 'done' },
          { title: 'Parse & quarantine malformed rows', status: 'done' },
          { title: 'Emit endpoint latency deliverable', status: 'done' }
        ],
        som: [{ id: 1, x: 12, y: 18, w: 76, h: 60, tag: 'DELIVERABLE' }],
        deliverable: {
          headers: ['Endpoint', 'Rows', 'p50', 'p95', 'Status'],
          rows: [
            ['/api/orders', '812', '41ms', '142ms', 'OK'],
            ['/api/search', '794', '38ms', '129ms', 'OK'],
            ['/auth/login', '879', '46ms', '168ms', '15 skipped']
          ]
        }
      }
    ]
  },
  {
    id: 'ratelimiter',
    label: 'Rate Limiter',
    prompt:
      'Build a FastAPI token-bucket rate limiter middleware in /workspace/limiter.py, write pytest stress tests verifying 429 burst enforcement, and summarize pass/fail timings.',
    badge: 'API · Pytest',
    steps: [
      {
        num: '01',
        label: 'Scaffold Limiter',
        cursor: { x: 30, y: 30 },
        cmd: '$ cat << \'EOF\' > /workspace/limiter.py  # TokenBucket(rate=10/s, burst=20)',
        log: 'Wrote /workspace/limiter.py (118 lines) with thread-safe monotonic refill',
        milestones: [
          { title: 'Implement TokenBucket middleware', status: 'done' },
          { title: 'Run concurrent burst pytest suite', status: 'active' },
          { title: 'Benchmark 429 enforcement & deliver', status: 'pending' }
        ],
        som: [
          { id: 1, x: 14, y: 20, w: 34, h: 16, tag: 'limiter.py' },
          { id: 2, x: 54, y: 20, w: 32, h: 16, tag: 'test_burst.py' },
          { id: 3, x: 14, y: 58, w: 72, h: 20, tag: 'pytest -v' }
        ]
      },
      {
        num: '02',
        label: 'Burst Tests',
        cursor: { x: 58, y: 65 },
        cmd: '$ pytest /workspace/test_burst.py -v --tb=short',
        log: '6 passed in 0.84s · 20 burst allowed, request #21 returned HTTP 429',
        milestones: [
          { title: 'Implement TokenBucket middleware', status: 'done' },
          { title: 'Run concurrent burst pytest suite', status: 'done' },
          { title: 'Benchmark 429 enforcement & deliver', status: 'active' }
        ],
        som: [
          { id: 1, x: 14, y: 20, w: 34, h: 16, tag: '6 passed' },
          { id: 2, x: 54, y: 20, w: 32, h: 16, tag: 'HTTP 429' },
          { id: 3, x: 14, y: 58, w: 72, h: 20, tag: 'Load Probe' }
        ]
      },
      {
        num: '03',
        label: 'Verify Live Server',
        cursor: { x: 72, y: 38 },
        cmd: '$ curl -s -o /dev/null -w "%{http_code}\\n" http://127.0.0.1:8787/ping',
        log: 'First 20 hits: 200 · Hits 21-25: 429 Retry-After: 1 · Memory flat at 24 MB',
        milestones: [
          { title: 'Implement TokenBucket middleware', status: 'done' },
          { title: 'Run concurrent burst pytest suite', status: 'done' },
          { title: 'Benchmark 429 enforcement & deliver', status: 'done' }
        ],
        som: [
          { id: 1, x: 14, y: 20, w: 34, h: 16, tag: '200 OK x20' },
          { id: 2, x: 54, y: 20, w: 32, h: 16, tag: '429 x5' },
          { id: 3, x: 14, y: 58, w: 72, h: 20, tag: 'Capture Report' }
        ]
      },
      {
        num: '04',
        label: 'Deliver Sheet',
        cursor: { x: 76, y: 74 },
        cmd: 'action: "done" -> Pytest + curl burst verification complete',
        log: 'Verified zero race conditions across 100 concurrent async requests',
        milestones: [
          { title: 'Implement TokenBucket middleware', status: 'done' },
          { title: 'Run concurrent burst pytest suite', status: 'done' },
          { title: 'Benchmark 429 enforcement & deliver', status: 'done' }
        ],
        som: [{ id: 1, x: 12, y: 18, w: 76, h: 60, tag: 'DELIVERABLE' }],
        deliverable: {
          headers: ['Suite', 'Requests', '200 OK', '429 Blocked', 'Elapsed'],
          rows: [
            ['Burst Cap (20)', '25', '20', '5', '18ms'],
            ['Refill Window', '10', '10', '0', '1,020ms'],
            ['Async Lock', '100', '20', '80', '64ms']
          ]
        }
      }
    ]
  },
  {
    id: 'report',
    label: 'Live HTML Report',
    prompt:
      'Build an interactive status dashboard at /workspace/report.html, serve it locally on port 8765, open it in Firefox :99 to visually verify layout, and summarize findings.',
    badge: 'Browser · :99',
    steps: [
      {
        num: '01',
        label: 'Render HTML',
        cursor: { x: 24, y: 36 },
        cmd: '$ python3 /workspace/build_report.py && ls -lh /workspace/report.html',
        log: 'Built /workspace/report.html (14.2 KB) with embedded SVG latency sparklines',
        milestones: [
          { title: 'Compile HTML report + sparklines', status: 'done' },
          { title: 'Launch local HTTP server & Firefox :99', status: 'active' },
          { title: 'Inspect DOM & deliver summary', status: 'pending' }
        ],
        som: [
          { id: 1, x: 14, y: 20, w: 32, h: 16, tag: 'report.html' },
          { id: 2, x: 52, y: 20, w: 34, h: 16, tag: 'http.server' },
          { id: 3, x: 14, y: 58, w: 72, h: 20, tag: 'open_url :8765' }
        ]
      },
      {
        num: '02',
        label: 'Open Firefox :99',
        cursor: { x: 48, y: 42 },
        cmd: 'open_url -> http://127.0.0.1:8765/report.html (WebDriver BiDi :9222)',
        log: 'Loaded report.html · 0 console errors · 3 interactive filter tabs grounded',
        milestones: [
          { title: 'Compile HTML report + sparklines', status: 'done' },
          { title: 'Launch local HTTP server & Firefox :99', status: 'done' },
          { title: 'Inspect DOM & deliver summary', status: 'active' }
        ],
        som: [
          { id: 1, x: 14, y: 20, w: 22, h: 14, tag: 'Tab: Overview' },
          { id: 2, x: 40, y: 20, w: 22, h: 14, tag: 'Tab: Errors' },
          { id: 3, x: 66, y: 20, w: 22, h: 14, tag: 'Export CSV' }
        ]
      },
      {
        num: '03',
        label: 'Verify Interactive DOM',
        cursor: { x: 75, y: 28 },
        cmd: 'click_element(id="e2") -> switched to Errors tab · layout width 1366x768 OK',
        log: 'Confirmed zero horizontal overflow and live SVG chart rendering in Firefox',
        milestones: [
          { title: 'Compile HTML report + sparklines', status: 'done' },
          { title: 'Launch local HTTP server & Firefox :99', status: 'done' },
          { title: 'Inspect DOM & deliver summary', status: 'done' }
        ],
        som: [
          { id: 1, x: 14, y: 20, w: 22, h: 14, tag: 'Active View' },
          { id: 2, x: 40, y: 20, w: 22, h: 14, tag: 'Errors (0)' },
          { id: 3, x: 14, y: 44, w: 74, h: 32, tag: 'SVG Chart' }
        ]
      },
      {
        num: '04',
        label: 'Deliver Sheet',
        cursor: { x: 80, y: 74 },
        cmd: 'action: "done" -> Visual & DOM verification complete',
        log: 'Report verified in Firefox :99 and saved cleanly to /workspace/report.html',
        milestones: [
          { title: 'Compile HTML report + sparklines', status: 'done' },
          { title: 'Launch local HTTP server & Firefox :99', status: 'done' },
          { title: 'Inspect DOM & deliver summary', status: 'done' }
        ],
        som: [{ id: 1, x: 12, y: 18, w: 76, h: 60, tag: 'DELIVERABLE' }],
        deliverable: {
          headers: ['Artifact', 'Size', 'Port / View', 'Checks'],
          rows: [
            ['report.html', '14.2 KB', ':8765/report.html', '0 errors'],
            ['metrics.json', '1.8 KB', '/workspace', 'Valid JSON'],
            ['Firefox :99', '1366×768', 'BiDi :9222', 'Layout Pass']
          ]
        }
      }
    ]
  }
]

const DEFAULT_LANDING_PROVIDERS = [
  {
    id: 'gemini',
    name: 'Google Gemini',
    badge: 'Fast · Vision + Thinking',
    models: ['gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-4-neon', 'gemini-4-hydrogen'],
    svg: geminiSvg
  },
  {
    id: 'openai',
    name: 'OpenAI',
    badge: 'Balanced · Tool Calling',
    models: ['gpt-4.1-mini', 'gpt-4o'],
    svg: openaiSvg
  },
  {
    id: 'anthropic',
    name: 'Anthropic',
    badge: 'Reasoning · Coding',
    models: ['claude-sonnet-4-20250514', 'claude-3-5-haiku-20241022'],
    svg: anthropicSvg
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    badge: 'Multi-Vendor · Free Tiers',
    models: ['anthropic/claude-sonnet-4', 'openai/gpt-4o', 'meta-llama/llama-4-maverick:free'],
    svg: openrouterSvg
  },
  {
    id: 'groq',
    name: 'Groq',
    badge: 'Ultra-Low Latency LPU',
    models: ['meta-llama/llama-4-scout-17b-16e-instruct'],
    svg: groqSvg
  },
  {
    id: 'ollama',
    name: 'Ollama / Local',
    badge: 'Zero-Key · Air-Gapped',
    models: ['qwen2.5-vl'],
    svg: ollamaSvg
  }
]

const PROVIDER_SVG_MAP = {
  gemini: geminiSvg,
  openai: openaiSvg,
  anthropic: anthropicSvg,
  openrouter: openrouterSvg,
  groq: groqSvg,
  ollama: ollamaSvg
}

const WORKFLOW_STEPS = [
  {
    num: '01',
    id: 'assign',
    title: 'Assign',
    headline: 'Drop files or describe any engineering outcome.',
    description:
      'Start in plain English inside the Studio composer: attach CSVs, logs, or scripts directly into /workspace, or point the agent at a URL running inside the sandbox.'
  },
  {
    num: '02',
    id: 'plan',
    title: 'Plan',
    headline: 'Decompose into verifiable milestones with stall guards.',
    description:
      'An Architect pass decomposes the mission into 2-5 explicit milestones under a strict per-model planning timeout, failing fast on auth or quota issues instead of hanging at step 0.'
  },
  {
    num: '03',
    id: 'execute',
    title: 'Execute',
    headline: 'Real Linux Xfce desktop, Firefox :99, and /workspace bash.',
    description:
      'Combines WebDriver BiDi (:9222) and AT-SPI2 node inspection with Set-of-Mark [1][2][3] vision grounding, plus direct bash execution, file checkpoints, and mid-run human takeover.'
  },
  {
    num: '04',
    id: 'deliver',
    title: 'Deliver',
    headline: 'One complete Deliverable sheet, zero truncated output.',
    description:
      'Every verified table, diagnostic count, and /workspace file manifest lands inside a single editorial Deliverable card with one-click Copy and Save .md export.'
  }
]

const TASK_INDEX = [
  {
    num: '01',
    title: 'Data Pipeline',
    stack: 'ETL / Validation / CSV',
    command: '$ python3 analyze.py --input /workspace/raw_logs.csv --quarantine /workspace/corrupt.log',
    prompt:
      'Generate 2,500 noisy API access log rows into /workspace/raw_logs.csv, write a Python cleaner in /workspace/analyze.py that isolates malformed rows into /workspace/corrupt.log, and deliver a Markdown latency table.'
  },
  {
    num: '02',
    title: 'Rate Limiter',
    stack: 'FastAPI / Pytest / 429',
    command: '$ pytest /workspace/test_limiter.py -v --tb=short && curl -i :8787/ping',
    prompt:
      'Implement a FastAPI token-bucket rate limiter in /workspace/limiter.py, add pytest burst tests in /workspace/test_limiter.py verifying HTTP 429 enforcement, run pytest, and summarize results.'
  },
  {
    num: '03',
    title: 'Live HTML Report',
    stack: 'Firefox :99 / BiDi / SVG',
    command: '$ python3 -m http.server 8765 -d /workspace & open_url :8765/report.html',
    prompt:
      'Build an interactive status dashboard at /workspace/report.html, serve it locally on port 8765, open http://127.0.0.1:8765/report.html in Firefox to verify zero console/layout issues, and summarize.'
  },
  {
    num: '04',
    title: 'API Stress Audit',
    stack: 'AsyncIO / p50-p99 / Health',
    command: '$ python3 /workspace/stress.py --concurrency 24 --target http://127.0.0.1:8000/health',
    prompt:
      'Write a local async stress-test script /workspace/stress.py targeting http://127.0.0.1:8000/health (or a mock local server on :8788), collect p50/p95/p99 metrics, check system memory, and present a table.'
  },
  {
    num: '05',
    title: 'Log Triage',
    stack: 'Stack Traces / Systems / Bash',
    command: '$ python3 /workspace/triage.py /workspace/service.log --top 10',
    prompt:
      'Inspect /workspace for recent log files or create a sample error-heavy service log, write a Python triage script to group top stack traces and frequencies, and present a concise root-cause summary.'
  },
  {
    num: '06',
    title: 'MCP Workflow',
    stack: 'Stdio & HTTP / JSON / Audit',
    command: '$ mcp_tool audit_workspace && jq . /workspace/audit_manifest.json',
    prompt:
      'Inspect available tools and /workspace files, run a quick workspace audit via bash, save the structured findings to /workspace/audit_manifest.json, and summarize every checked item.'
  }
]

const QUICKSTART_STEPS = [
  {
    num: '01',
    title: 'Clone the repository',
    code: `git clone https://github.com/tirthharshi-debug/Esper.git\ncd Esper`
  },
  {
    num: '02',
    title: 'Add your API key',
    code: `cp .env.example .env\n# Set GEMINI_API_KEY, GROQ_API_KEY, OPENROUTER_API_KEY, or OLLAMA_BASE_URL`
  },
  {
    num: '03',
    title: 'Start the sandbox',
    code: `docker compose up -d\n# Open http://localhost:5173`
  }
]

function EsperLogo({ className = 'w-6 h-6' }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <g transform="rotate(-45 16 16)">
        <path d="M 8 13.5 V 8 H 24 V 13.5" stroke="currentColor" strokeWidth="3.2" strokeLinecap="butt" strokeLinejoin="miter" />
        <path d="M 8 18.5 V 24 H 24 V 18.5" stroke="currentColor" strokeWidth="3.2" strokeLinecap="butt" strokeLinejoin="miter" />
        <rect x="10.2" y="20.4" width="12.2" height="2" fill="#D95D39" />
      </g>
    </svg>
  )
}

function QuickstartCard({ step, idx, prefersReducedMotion }) {
  const [copied, setCopied] = useState(false)

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(step.code)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      // ignore clipboard errors
    }
  }

  return (
    <motion.div
      initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.25 }}
      transition={{
        duration: prefersReducedMotion ? 0 : 0.5,
        delay: prefersReducedMotion ? 0 : idx * 0.08,
        ease: [0.22, 1, 0.36, 1]
      }}
      className="bg-white/95 backdrop-blur-sm rounded-2xl border border-[#1A1917]/10 p-6 shadow-[0_8px_30px_rgba(26,25,23,0.06)] flex flex-col justify-between"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-mono text-xs text-[#D95D39] tracking-wider shrink-0">{step.num}</span>
          <span className="text-sm font-medium text-[#1A1917] truncate">{step.title}</span>
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="px-2.5 py-1 rounded-md border border-[#1A1917]/10 bg-[#F5F4F0]/80 hover:bg-[#1A1917] hover:text-white text-[11px] font-mono text-[#1A1917]/75 transition-colors shrink-0"
        >
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <div className="mt-4 rounded-xl bg-[#F5F4F0] border border-[#1A1917]/8 px-3.5 py-3 font-mono text-xs text-[#1A1917] overflow-x-auto">
        <pre className="m-0 whitespace-pre-wrap break-all leading-relaxed">{step.code}</pre>
      </div>
    </motion.div>
  )
}

function MagneticButton({ children, className = '', onClick, type = 'button', href, ...rest }) {
  const btnRef = useRef(null)
  const rafRef = useRef(0)

  const handlePointerMove = (e) => {
    if (e.pointerType !== 'mouse') return
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const el = btnRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const dx = ((e.clientX - (rect.left + rect.width / 2)) / (rect.width / 2)) * 5
    const dy = ((e.clientY - (rect.top + rect.height / 2)) / (rect.height / 2)) * 4
    cancelAnimationFrame(rafRef.current)
    rafRef.current = requestAnimationFrame(() => {
      if (btnRef.current) {
        btnRef.current.style.transform = `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0)`
      }
    })
  }

  const handlePointerLeave = () => {
    cancelAnimationFrame(rafRef.current)
    if (btnRef.current) {
      btnRef.current.style.transform = 'translate3d(0px, 0px, 0)'
    }
  }

  useEffect(() => () => cancelAnimationFrame(rafRef.current), [])

  if (href) {
    return (
      <a
        ref={btnRef}
        href={href}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        className={`transition-transform duration-150 ease-out will-change-transform ${className}`}
        {...rest}
      >
        {children}
      </a>
    )
  }

  return (
    <button
      ref={btnRef}
      type={type}
      onClick={onClick}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={`transition-transform duration-150 ease-out will-change-transform ${className}`}
      {...rest}
    >
      {children}
    </button>
  )
}

export default function LandingPage({ onLaunchWorkspace }) {
  const [sandboxOnline, setSandboxOnline] = useState(null)
  const [envStatus, setEnvStatus] = useState({})
  const [heroPrompt, setHeroPrompt] = useState('')

  // Hero blueprint dot-grid spotlight refs (zero setState on mousemove -> 60fps)
  const heroRef = useRef(null)
  const coordRef = useRef(null)
  const heroRafRef = useRef(0)

  const [presetIdx, setPresetIdx] = useState(0)
  const [demoStepIdx, setDemoStepIdx] = useState(0)
  const [demoPlaying, setDemoPlaying] = useState(false)
  const [somOn, setSomOn] = useState(true)

  const [hoveredProviderId, setHoveredProviderId] = useState(null)
  const [landingProviders, setLandingProviders] = useState(DEFAULT_LANDING_PROVIDERS)
  const hoveredProvider = landingProviders.find((p) => p.id === hoveredProviderId) || null

  const [heroPhraseIdx, setHeroPhraseIdx] = useState(0)
  const [planLoopIdx, setPlanLoopIdx] = useState(0)
  const prefersReducedMotion = useReducedMotion()

  useEffect(() => {
    if (prefersReducedMotion) return undefined
    const id = setInterval(() => {
      setHeroPhraseIdx((i) => (i + 1) % HERO_PHRASES.length)
    }, 3200)
    return () => clearInterval(id)
  }, [prefersReducedMotion])

  useEffect(() => {
    if (prefersReducedMotion) return undefined
    const id = setInterval(() => {
      setPlanLoopIdx((i) => (i + 1) % 3)
    }, 1500)
    return () => clearInterval(id)
  }, [prefersReducedMotion])

  const activePlanRow = prefersReducedMotion ? 2 : planLoopIdx

  const activeHeroPhrase = prefersReducedMotion ? HERO_PHRASES[0] : HERO_PHRASES[heroPhraseIdx]

  const isLocalHost =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1' ||
      window.location.hostname === '::1' ||
      window.location.hostname.endsWith('.local'))
  const isLocalMode = sandboxOnline === true

  const configuredCount = Object.values(envStatus).filter(Boolean).length
  const readinessBadge = isLocalMode
    ? configuredCount > 0
      ? `Sandbox Online · ${configuredCount} Key${configuredCount === 1 ? '' : 's'} Ready`
      : 'Sandbox Online · BYOK Ready'
    : isLocalHost
    ? 'Localhost · Starting Sandbox'
    : 'Self-Hosted Docker Runtime'

  useEffect(() => {
    if (!isLocalHost) {
      setSandboxOnline(false)
      return undefined
    }
    let mounted = true
    const checkHealth = async () => {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 1500)
      try {
        let res = await fetch('/api/health', { signal: controller.signal })
        if (!res.ok) res = await fetch('/health', { signal: controller.signal })
        if (mounted) setSandboxOnline(res.ok)
        if (res.ok) {
          try {
            const [envRes, provRes] = await Promise.all([
              fetch('/api/providers/env-status'),
              fetch('/api/providers')
            ])
            if (envRes.ok && mounted) {
              setEnvStatus(await envRes.json())
            }
            if (provRes.ok && mounted) {
              const catalogData = await provRes.json()
              if (Array.isArray(catalogData?.providers)) {
                const synced = catalogData.providers
                  .filter((p) => PROVIDER_SVG_MAP[p.id])
                  .map((p) => ({
                    id: p.id,
                    name: p.id === 'ollama' ? 'Ollama / Local' : p.id === 'openrouter' ? 'OpenRouter' : p.name,
                    badge: p.badge || '',
                    models: Array.isArray(p.models) ? p.models : [],
                    svg: PROVIDER_SVG_MAP[p.id]
                  }))
                if (synced.length > 0) setLandingProviders(synced)
              }
            }
          } catch {
            // ignore
          }
        }
      } catch {
        if (mounted) setSandboxOnline(false)
      } finally {
        clearTimeout(timer)
      }
    }
    checkHealth()
    return () => {
      mounted = false
    }
  }, [isLocalHost])

  useEffect(() => {
    if (!demoPlaying) return undefined
    const id = setInterval(() => {
      setDemoStepIdx((cur) => (cur + 1) % MINI_OS_PRESETS[presetIdx].steps.length)
    }, 1850)
    return () => clearInterval(id)
  }, [demoPlaying, presetIdx])

  useEffect(() => () => cancelAnimationFrame(heroRafRef.current), [])

  const handleHeroPointerMove = (e) => {
    if (e.pointerType !== 'mouse') return
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const el = heroRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const x = Math.round(e.clientX - rect.left)
    const y = Math.round(e.clientY - rect.top)
    cancelAnimationFrame(heroRafRef.current)
    heroRafRef.current = requestAnimationFrame(() => {
      if (heroRef.current) {
        heroRef.current.style.setProperty('--mx', `${x}px`)
        heroRef.current.style.setProperty('--my', `${y}px`)
      }
      if (coordRef.current) {
        coordRef.current.textContent = `X ${String(x).padStart(4, '0')} · Y ${String(y).padStart(4, '0')} · :99 READY`
      }
    })
  }

  const handleHeroPointerLeave = () => {
    cancelAnimationFrame(heroRafRef.current)
    if (heroRef.current) {
      heroRef.current.style.setProperty('--mx', '-999px')
      heroRef.current.style.setProperty('--my', '-999px')
    }
    if (coordRef.current) {
      coordRef.current.textContent = 'X 0000 · Y 0000 · :99 READY'
    }
  }

  const activePreset = MINI_OS_PRESETS[presetIdx]
  const activeDemoStep = activePreset.steps[demoStepIdx] || activePreset.steps[0]

  const handleHeroSubmit = (e) => {
    e.preventDefault()
    onLaunchWorkspace(heroPrompt.trim())
  }

  const heroEase = [0.22, 1, 0.36, 1]
  const revealProps = (delay = 0) =>
    prefersReducedMotion
      ? {}
      : {
          initial: { opacity: 0, y: 12, filter: 'blur(4px)' },
          animate: { opacity: 1, y: 0, filter: 'blur(0px)' },
          transition: { duration: 0.6, ease: heroEase, delay }
        }

  return (
    <div className="min-h-screen bg-[#F5F4F0] text-[#1A1917] font-sans antialiased">
      <header className="sticky top-0 z-40 h-16 bg-[#F5F4F0]/90 backdrop-blur-md border-b border-[#1A1917]/10">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-4">
          <a href="#top" className="flex items-center gap-2.5 shrink-0">
            <EsperLogo className="w-6 h-6 text-[#1A1917] shrink-0" />
            <span className="font-medium text-sm tracking-[-0.02em] text-[#1A1917] whitespace-nowrap">
              Esper
            </span>
          </a>

          <nav className="hidden md:flex items-center gap-8">
            <a href="#models" className="text-sm text-[#1A1917]/65 hover:text-[#1A1917] transition-colors">
              Models
            </a>
            <a href="#workflow" className="text-sm text-[#1A1917]/65 hover:text-[#1A1917] transition-colors">
              Workflow
            </a>
            <a href="#quickstart" className="text-sm text-[#1A1917]/65 hover:text-[#1A1917] transition-colors">
              Quickstart
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <a
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noreferrer"
              aria-label="GitHub"
              className="p-2 text-[#1A1917]/65 hover:text-[#1A1917] transition-colors"
            >
              <svg className="w-6 h-6" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path
                  fillRule="evenodd"
                  clipRule="evenodd"
                  d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
                />
              </svg>
            </a>
          </div>
        </div>
      </header>

      <section id="top" className="bg-[#F5F4F0] border-b border-[#1A1917]/15 py-4 sm:py-6 px-3 sm:px-6">
        <div className="relative max-w-7xl mx-auto rounded-3xl overflow-hidden border border-[#1A1917]/10 shadow-[0_12px_40px_-12px_rgba(26,25,23,0.12)]">
          <img
            src="/hero-bg.jpg"
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 w-full h-full object-cover object-center select-none"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#F5F4F0]/85 via-[#F5F4F0]/35 to-transparent"
          />

          <div className="relative z-10 px-5 sm:px-10 pt-14 sm:pt-16 pb-10 sm:pb-14">
            <div className="max-w-3xl mx-auto text-center">
              <motion.h1
                {...revealProps(0)}
                className="font-sans font-medium tracking-[-0.04em] leading-[1.06] text-4xl sm:text-5xl md:text-6xl text-[#1A1917]"
              >
                <span className="inline-flex flex-wrap items-baseline justify-center gap-x-[0.26em] gap-y-0">
                  <motion.span layout transition={{ duration: prefersReducedMotion ? 0 : 0.4, ease: [0.22, 1, 0.36, 1] }}>
                    A real
                  </motion.span>
                  <motion.span layout className="relative inline-flex overflow-hidden align-bottom">
                    <AnimatePresence mode="popLayout" initial={false}>
                      <motion.span
                        key={activeHeroPhrase}
                        initial={prefersReducedMotion ? false : { y: '100%', opacity: 0 }}
                        animate={{ y: '0%', opacity: 1 }}
                        exit={{ y: '-100%', opacity: 0 }}
                        transition={{ duration: prefersReducedMotion ? 0 : 0.5, ease: [0.22, 1, 0.36, 1] }}
                        className="inline-block whitespace-nowrap text-[#D95D39]"
                      >
                        {activeHeroPhrase}
                      </motion.span>
                    </AnimatePresence>
                  </motion.span>
                </span>
                <br />
                for your AI.
              </motion.h1>

              <motion.p
                {...revealProps(0.08)}
                className="max-w-lg mx-auto mt-5 text-base md:text-lg text-[#1A1917]/70 leading-relaxed font-normal"
              >
                An isolated Ubuntu sandbox with live Firefox, terminal, and file inspection, driven by any model you choose.
              </motion.p>

              <motion.div
                {...revealProps(0.16)}
                className="mt-8 mb-12 flex justify-center"
              >
                {isLocalHost ? (
                  <motion.button
                    type="button"
                    onClick={() => onLaunchWorkspace('')}
                    whileHover={prefersReducedMotion ? undefined : { y: -1 }}
                    whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
                    transition={{ type: 'spring', stiffness: 420, damping: 28 }}
                    className="group inline-flex items-center gap-2 rounded-full bg-[#1A1917] hover:bg-[#D95D39] text-[#F5F4F0] text-sm font-medium px-6 py-3 shadow-sm transition-colors duration-200"
                  >
                    <span>Launch Workspace</span>
                    <span
                      aria-hidden="true"
                      className="inline-block transition-transform duration-200 group-hover:translate-x-[2px]"
                    >
                      →
                    </span>
                  </motion.button>
                ) : (
                  <motion.a
                    href={GITHUB_REPO_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    whileHover={prefersReducedMotion ? undefined : { y: -1 }}
                    whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
                    transition={{ type: 'spring', stiffness: 420, damping: 28 }}
                    className="group inline-flex items-center gap-2 rounded-full bg-[#1A1917] hover:bg-[#D95D39] text-[#F5F4F0] text-sm font-medium px-6 py-3 shadow-sm transition-colors duration-200"
                  >
                    <span>View on GitHub</span>
                    <span
                      aria-hidden="true"
                      className="inline-block transition-transform duration-200 group-hover:translate-x-[2px]"
                    >
                      →
                    </span>
                  </motion.a>
                )}
              </motion.div>
            </div>

            <motion.div id="demo" {...revealProps(0.24)}>
              <HeroWorkspaceDemo />
            </motion.div>
          </div>
        </div>
      </section>

      <section id="models" className="bg-[#F5F4F0] border-b border-[#1A1917]/10">
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.35 }}
          transition={{ duration: prefersReducedMotion ? 0 : 0.5, ease: [0.22, 1, 0.36, 1] }}
          className="max-w-5xl mx-auto px-6 py-20 md:py-24 text-center"
        >
          <p className="text-sm text-[#1A1917]/55">
            Works with any model you pick
          </p>

          <div
            onMouseLeave={() => setHoveredProviderId(null)}
            className="mt-8 flex flex-wrap items-center justify-center gap-10 md:gap-14"
          >
            {landingProviders.map((prov) => (
              <button
                key={prov.id}
                type="button"
                aria-label={`${prov.name} (${prov.models.length} models)`}
                onMouseEnter={() => setHoveredProviderId(prov.id)}
                onFocus={() => setHoveredProviderId(prov.id)}
                onBlur={() => setHoveredProviderId(null)}
                className="inline-flex items-center gap-2.5 text-[#1A1917] opacity-60 hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none transition-opacity duration-200"
              >
                <span
                  className="inline-flex text-[22px] leading-none shrink-0"
                  dangerouslySetInnerHTML={{ __html: prov.svg }}
                />
                <span className="text-sm font-medium tracking-tight">{prov.name}</span>
              </button>
            ))}
          </div>

          <div className="mt-5 h-5 flex items-center justify-center">
            <span
              className={`text-xs font-mono text-[#1A1917]/55 transition-opacity duration-200 ${
                hoveredProvider ? 'opacity-100' : 'opacity-0'
              }`}
            >
              {hoveredProvider
                ? `${hoveredProvider.name} · ${hoveredProvider.models.length} models`
                : ' '}
            </span>
          </div>
        </motion.div>
      </section>

      <section id="workflow" className="bg-[#F5F4F0] border-b border-[#1A1917]/10 py-14 md:py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="rounded-3xl px-6 sm:px-10 py-20 md:py-24 bg-gradient-to-b from-[#ECEAE4] via-[#EFE1D6] to-[#E9D4C5]/80 border border-[#1A1917]/8">
          <div className="text-center">
            <p className="text-sm text-[#1A1917]/55">How it works</p>
            <h2 className="mt-3 text-3xl md:text-4xl font-medium tracking-[-0.03em] text-[#1A1917]">
              From prompt to verified deliverable.
            </h2>
            <p className="mt-3 max-w-xl mx-auto text-base text-[#1A1917]/65">
              Every task runs inside an isolated desktop you can watch, pause, or take over at any moment.
            </p>
          </div>

          <div className="mt-14 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {/* 01 Assign */}
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: prefersReducedMotion ? 0 : 0.55, delay: 0, ease: [0.22, 1, 0.36, 1] }}
              className="bg-white/95 backdrop-blur-sm rounded-2xl border border-[#1A1917]/10 p-6 flex flex-col shadow-[0_8px_30px_rgba(26,25,23,0.06)] hover:shadow-[0_12px_36px_rgba(26,25,23,0.09)] transition-all duration-200"
            >
              <div className="h-32 w-full rounded-xl bg-[#F4EFEA] border border-[#1A1917]/8 mb-6 relative overflow-hidden flex items-center justify-center px-3">
                <div className="w-full max-w-[210px] border border-[#1A1917]/10 rounded-lg bg-white px-3 py-2 flex items-center justify-between gap-2 shadow-[0_1px_2px_rgba(26,25,23,0.04)]">
                  <div className="flex items-center gap-0.5 text-[11px] font-mono text-[#1A1917]/80 truncate">
                    <span>Build &amp; test timer...</span>
                    <motion.span
                      aria-hidden="true"
                      animate={prefersReducedMotion ? undefined : { opacity: [1, 0, 1] }}
                      transition={{ duration: 1.1, repeat: Infinity, ease: 'easeInOut' }}
                      className="inline-block w-[1.5px] h-3.5 bg-[#D95D39]"
                    />
                  </div>
                  <motion.span
                    aria-hidden="true"
                    animate={prefersReducedMotion ? undefined : { scale: [1, 1.12, 1], opacity: [0.85, 1, 0.85] }}
                    transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
                    className="h-5 w-5 rounded-md bg-[#D95D39] text-white flex items-center justify-center text-[10px] shrink-0"
                  >
                    ↑
                  </motion.span>
                </div>
              </div>
              <span className="font-mono text-xs text-[#D95D39] tracking-wider">01</span>
              <h3 className="mt-2 text-base font-medium text-[#1A1917]">Assign</h3>
              <p className="mt-1.5 text-sm text-[#1A1917]/65 leading-relaxed">
                Give the agent a plain-English goal, from research and form testing to building and checking a local app.
              </p>
            </motion.div>

            {/* 02 Plan */}
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: prefersReducedMotion ? 0 : 0.55, delay: prefersReducedMotion ? 0 : 0.07, ease: [0.22, 1, 0.36, 1] }}
              className="bg-white/95 backdrop-blur-sm rounded-2xl border border-[#1A1917]/10 p-6 flex flex-col shadow-[0_8px_30px_rgba(26,25,23,0.06)] hover:shadow-[0_12px_36px_rgba(26,25,23,0.09)] transition-all duration-200"
            >
              <div className="h-32 w-full rounded-xl bg-[#F4EFEA] border border-[#1A1917]/8 mb-6 relative overflow-hidden flex items-center justify-center px-3">
                <div className="w-full max-w-[196px] rounded-lg border border-[#1A1917]/10 bg-white p-2 space-y-1.5 shadow-[0_1px_2px_rgba(26,25,23,0.04)]">
                  {['Setup', 'Run checks', 'Verify'].map((label, rIdx) => {
                    const isLit = activePlanRow === rIdx
                    const isDone = activePlanRow > rIdx
                    return (
                      <div
                        key={label}
                        className={`flex items-center justify-between rounded px-2 py-1 text-[10.5px] transition-colors duration-300 ${
                          isLit ? 'bg-[#F5F4F0] text-[#1A1917] font-medium' : 'text-[#1A1917]/55'
                        }`}
                      >
                        <span className="flex items-center gap-1.5">
                          <span
                            className={`h-1.5 w-1.5 rounded-full transition-colors duration-300 ${
                              isLit || isDone ? 'bg-[#D95D39]' : 'bg-[#1A1917]/20'
                            }`}
                          />
                          <span>{label}</span>
                        </span>
                        {(isLit || isDone) && (
                          <span className="text-[9px] font-mono text-[#D95D39]">
                            {isDone ? '✓' : '•••'}
                          </span>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
              <span className="font-mono text-xs text-[#D95D39] tracking-wider">02</span>
              <h3 className="mt-2 text-base font-medium text-[#1A1917]">Plan</h3>
              <p className="mt-1.5 text-sm text-[#1A1917]/65 leading-relaxed">
                The agent breaks the request into visible milestones inside Studio before touching the desktop.
              </p>
            </motion.div>

            {/* 03 Execute */}
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: prefersReducedMotion ? 0 : 0.55, delay: prefersReducedMotion ? 0 : 0.14, ease: [0.22, 1, 0.36, 1] }}
              className="bg-white/95 backdrop-blur-sm rounded-2xl border border-[#1A1917]/10 p-6 flex flex-col shadow-[0_8px_30px_rgba(26,25,23,0.06)] hover:shadow-[0_12px_36px_rgba(26,25,23,0.09)] transition-all duration-200"
            >
              <div className="h-32 w-full rounded-xl bg-[#F4EFEA] border border-[#1A1917]/8 mb-6 relative overflow-hidden flex items-center justify-center px-3">
                <div className="relative w-full max-w-[204px] h-[88px] rounded-lg border border-[#1A1917]/10 bg-white overflow-hidden flex flex-col shadow-[0_1px_2px_rgba(26,25,23,0.04)]">
                  <div className="h-4 px-2 border-b border-[#1A1917]/8 bg-[#FAF9F6] flex items-center justify-between text-[8px] font-mono text-[#1A1917]/50">
                    <span>:99 · Firefox</span>
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  </div>
                  <div className="flex-1 p-2 grid grid-cols-2 gap-1.5 items-stretch">
                    <div className="rounded-md border border-[#1A1917]/10 bg-[#FAF9F6] p-1.5 flex flex-col items-center justify-center gap-1">
                      <span className="font-mono text-[11px] font-semibold text-[#1A1917] leading-none tabular-nums">
                        25:00
                      </span>
                      <span className="bg-[#D95D39] text-white text-[9px] font-medium px-2 py-0.5 rounded-full leading-tight">
                        Start
                      </span>
                    </div>
                    <div className="bg-[#1A1917] rounded-md p-2 font-mono text-[8.5px] text-[#F5F4F0]/85 flex flex-col justify-center gap-0.5 leading-tight">
                      <span className="truncate">$ check-ui</span>
                      <span className="text-[#4ADE80] truncate">✓ click ok</span>
                    </div>
                  </div>

                  <motion.div
                    aria-hidden="true"
                    animate={
                      prefersReducedMotion
                        ? { left: '29%', top: '74%' }
                        : { left: ['66%', '29%', '29%', '66%'], top: ['52%', '74%', '74%', '52%'] }
                    }
                    transition={
                      prefersReducedMotion
                        ? { duration: 0 }
                        : { duration: 4.4, repeat: Infinity, ease: [0.22, 1, 0.36, 1] }
                    }
                    className="pointer-events-none absolute -translate-x-1 -translate-y-1 z-10"
                  >
                    {!prefersReducedMotion && (
                      <motion.span
                        animate={{ scale: [0.4, 1.9, 0.4], opacity: [0, 0.55, 0] }}
                        transition={{ duration: 4.4, repeat: Infinity, times: [0.35, 0.52, 0.7] }}
                        className="absolute -left-1.5 -top-1.5 h-5 w-5 rounded-full border border-[#D95D39] bg-[#D95D39]/15"
                      />
                    )}
                    <svg className="h-3.5 w-3.5 drop-shadow-sm" viewBox="0 0 24 24" fill="none">
                      <path
                        d="M5 3L19 10.5L12.5 13L10 19.5L5 3Z"
                        fill="#D95D39"
                        stroke="#FFFFFF"
                        strokeWidth="1.75"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </motion.div>
                </div>
              </div>
              <span className="font-mono text-xs text-[#D95D39] tracking-wider">03</span>
              <h3 className="mt-2 text-base font-medium text-[#1A1917]">Execute</h3>
              <p className="mt-1.5 text-sm text-[#1A1917]/65 leading-relaxed">
                Watch it drive Firefox, run terminal commands, and inspect files live on an isolated :99 Linux display.
              </p>
            </motion.div>

            {/* 04 Deliver */}
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: prefersReducedMotion ? 0 : 0.55, delay: prefersReducedMotion ? 0 : 0.21, ease: [0.22, 1, 0.36, 1] }}
              className="bg-white/95 backdrop-blur-sm rounded-2xl border border-[#1A1917]/10 p-6 flex flex-col shadow-[0_8px_30px_rgba(26,25,23,0.06)] hover:shadow-[0_12px_36px_rgba(26,25,23,0.09)] transition-all duration-200"
            >
              <div className="h-32 w-full rounded-xl bg-[#F4EFEA] border border-[#1A1917]/8 mb-6 relative overflow-hidden flex items-center justify-center px-3">
                <motion.div
                  animate={prefersReducedMotion ? undefined : { y: [5, 0, 0, 5], opacity: [0.65, 1, 1, 0.65] }}
                  transition={prefersReducedMotion ? undefined : { duration: 4.2, repeat: Infinity, ease: [0.22, 1, 0.36, 1] }}
                  className="w-full max-w-[204px] rounded-lg border border-[#1A1917]/10 bg-white p-2.5 space-y-1.5 shadow-[0_2px_6px_rgba(26,25,23,0.05)]"
                >
                  <div className="flex items-center justify-between gap-2 pb-0.5 border-b border-[#1A1917]/6">
                    <span className="text-[9.5px] font-mono font-medium text-[#1A1917]/75">Deliverable</span>
                    <span className="px-1.5 py-0.5 rounded bg-[#D95D39]/12 text-[#D95D39] text-[8.5px] font-mono font-medium">
                      Verified
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[9px] font-mono text-[#1A1917]/80 truncate">pomodoro.html</span>
                    <span className="text-[#15803D] bg-[#15803D]/10 px-1.5 py-0.5 rounded text-[8.5px] font-mono shrink-0">
                      Passed
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[9px] font-mono text-[#1A1917]/80 truncate">audit_log.json</span>
                    <span className="text-[#1A1917]/65 bg-[#1A1917]/5 px-1.5 py-0.5 rounded text-[8.5px] font-mono shrink-0">
                      Saved
                    </span>
                  </div>
                  <div className="pt-0.5 flex items-center gap-1.5 font-mono text-[8.5px] text-[#1A1917]/45">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#D95D39]" />
                    <span>4/4 steps · 14s</span>
                  </div>
                </motion.div>
              </div>
              <span className="font-mono text-xs text-[#D95D39] tracking-wider">04</span>
              <h3 className="mt-2 text-base font-medium text-[#1A1917]">Deliver</h3>
              <p className="mt-1.5 text-sm text-[#1A1917]/65 leading-relaxed">
                Get a structured deliverable with verified outputs, artifacts, and full step history.
              </p>
            </motion.div>
          </div>
          </div>
        </div>
      </section>

      <section id="quickstart" className="bg-[#F5F4F0] py-24 md:py-28">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="relative rounded-3xl overflow-hidden px-6 sm:px-10 py-20 md:py-24 border border-[#1A1917]/10">
            <img
              src="/hero-bg.jpg"
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 w-full h-full object-cover object-[center_85%] select-none"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#F5F4F0]/[0.88] via-[#F5F4F0]/55 to-[#E9D4C5]/25"
            />

            <div className="relative z-10">
              <div className="text-center">
                <p className="text-sm text-[#1A1917]/60">Quickstart</p>
                <h2 className="mt-3 text-3xl md:text-4xl font-medium tracking-[-0.03em] text-[#1A1917]">
                  Boot your local sandbox in three commands.
                </h2>
                <p className="mt-3 max-w-lg mx-auto text-base text-[#1A1917]/70">
                  Runs entirely on your machine with Docker. Bring your own API key or connect Ollama.
                </p>
              </div>

              <div className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-5 max-w-5xl mx-auto">
                {QUICKSTART_STEPS.map((st, idx) => (
                  <QuickstartCard
                    key={st.num}
                    step={st}
                    idx={idx}
                    prefersReducedMotion={prefersReducedMotion}
                  />
                ))}
              </div>

              <div className="mt-10 flex justify-center">
                {isLocalHost ? (
                  <motion.button
                    type="button"
                    onClick={() => onLaunchWorkspace('')}
                    whileHover={prefersReducedMotion ? undefined : { y: -1 }}
                    whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
                    transition={{ type: 'spring', stiffness: 420, damping: 28 }}
                    className="group inline-flex items-center gap-2 rounded-full bg-[#1A1917] hover:bg-[#D95D39] text-[#F5F4F0] text-sm font-medium px-6 py-3 transition-colors duration-200 shadow-sm"
                  >
                    <span>Launch Workspace</span>
                    <span
                      aria-hidden="true"
                      className="inline-block transition-transform duration-200 group-hover:translate-x-[2px]"
                    >
                      →
                    </span>
                  </motion.button>
                ) : (
                  <motion.a
                    href={GITHUB_REPO_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    whileHover={prefersReducedMotion ? undefined : { y: -1 }}
                    whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
                    transition={{ type: 'spring', stiffness: 420, damping: 28 }}
                    className="group inline-flex items-center gap-2 rounded-full bg-[#1A1917] hover:bg-[#D95D39] text-[#F5F4F0] text-sm font-medium px-6 py-3 transition-colors duration-200 shadow-sm"
                  >
                    <span>View on GitHub</span>
                  </motion.a>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      <footer className="bg-[#141311] text-[#F5F4F0] py-14">
        <div className="max-w-6xl mx-auto px-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2.5">
              <EsperLogo className="w-6 h-6 text-[#F5F4F0] shrink-0" />
              <span className="text-sm font-medium tracking-[-0.02em] text-[#F5F4F0]">Esper</span>
            </div>
            <p className="text-xs text-[#F5F4F0]/50">
              An isolated Linux desktop for AI agents.
            </p>
          </div>

          <div className="flex flex-col items-start md:items-end gap-2">
            <nav className="flex flex-wrap items-center gap-6">
              <a href="#models" className="text-sm text-[#F5F4F0]/65 hover:text-[#F5F4F0] transition-colors">
                Models
              </a>
              <a href="#workflow" className="text-sm text-[#F5F4F0]/65 hover:text-[#F5F4F0] transition-colors">
                Workflow
              </a>
              <a href="#quickstart" className="text-sm text-[#F5F4F0]/65 hover:text-[#F5F4F0] transition-colors">
                Quickstart
              </a>
              <a
                href={GITHUB_REPO_URL}
                target="_blank"
                rel="noreferrer"
                className="text-sm text-[#F5F4F0]/65 hover:text-[#F5F4F0] transition-colors"
              >
                GitHub
              </a>
            </nav>
            <p className="font-mono text-[11px] text-[#F5F4F0]/40">
              FastAPI · React · Docker Xvfb :99 · MCP · Local-First
            </p>
          </div>
        </div>
      </footer>
    </div>
  )
}
