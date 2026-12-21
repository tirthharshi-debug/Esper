import React, { useEffect, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'

const PRESETS = [
  {
    id: 'excalidraw',
    label: 'Excalidraw Diagram',
    model: 'gemini-3.8-flash',
    url: 'https://excalidraw.com',
    tabTitle: 'Excalidraw Whiteboard - Mozilla Firefox',
    prompt: 'Open Excalidraw in Firefox and draw Frontend -> FastAPI -> SQLite.',
    assistantMsg: 'Selecting shape tools in Excalidraw and wiring the 3-tier diagram.',
    totalDuration: '00:14',
    filesCount: 2,
    skillsCount: 1,
    steps: [
      {
        num: 1,
        label: 'Select Rectangle tool',
        elapsed: '00:03',
        cursor: { x: 48.5, y: 34.5 },
        clickKey: 'ex-1',
        activeMilestone: 0,
        doneCount: 0,
        milestones: [
          { title: 'Select Rectangle tool on toolbar', status: 'active' },
          { title: 'Draw Frontend, FastAPI & SQLite boxes', status: 'pending' },
          { title: 'Connect arrows & verify layout', status: 'pending' }
        ],
        stage: 'tool_rect',
        deliverable: null
      },
      {
        num: 2,
        label: 'Draw architecture nodes',
        elapsed: '00:07',
        cursor: { x: 73, y: 54 },
        clickKey: 'ex-2',
        activeMilestone: 1,
        doneCount: 1,
        milestones: [
          { title: 'Select Rectangle tool on toolbar', status: 'done' },
          { title: 'Draw Frontend, FastAPI & SQLite boxes', status: 'active' },
          { title: 'Connect arrows & verify layout', status: 'pending' }
        ],
        stage: 'boxes_drawn',
        deliverable: null
      },
      {
        num: 3,
        label: 'Connect flow arrows',
        elapsed: '00:11',
        cursor: { x: 56.8, y: 34.5 },
        clickKey: 'ex-3',
        activeMilestone: 2,
        doneCount: 2,
        milestones: [
          { title: 'Select Rectangle tool on toolbar', status: 'done' },
          { title: 'Draw Frontend, FastAPI & SQLite boxes', status: 'done' },
          { title: 'Connect arrows & verify layout', status: 'active' }
        ],
        stage: 'arrows_connected',
        deliverable: null
      },
      {
        num: 4,
        label: 'Diagram verified',
        elapsed: '00:14',
        cursor: { x: 75, y: 54 },
        clickKey: 'ex-4',
        activeMilestone: -1,
        doneCount: 3,
        milestones: [
          { title: 'Select Rectangle tool on toolbar', status: 'done' },
          { title: 'Draw Frontend, FastAPI & SQLite boxes', status: 'done' },
          { title: 'Connect arrows & verify layout', status: 'done' }
        ],
        stage: 'verified',
        deliverable: {
          badge: 'Verified in :99',
          summary: 'Rendered 3 labeled architecture nodes and 2 directional bindings on Excalidraw canvas.',
          headers: ['Node', 'Binding', 'Status'],
          rows: [
            ['Frontend', '-> FastAPI', 'Verified'],
            ['FastAPI', '-> SQLite', 'Verified'],
            ['SQLite', 'Storage', 'Connected']
          ]
        }
      }
    ]
  },
  {
    id: 'pomodoro',
    label: 'Build & Click-Test',
    model: 'claude-sonnet-4-5',
    url: 'http://127.0.0.1:8787/pomodoro.html',
    tabTitle: 'Focus Timer - Mozilla Firefox',
    prompt: 'Build a minimal Pomodoro app, click Start, verify countdown, Pause, and Reset.',
    assistantMsg: 'Pomodoro app served on :8787. Running live UI click-test in Firefox.',
    totalDuration: '00:12',
    filesCount: 3,
    skillsCount: 1,
    steps: [
      {
        num: 1,
        label: 'Click Start (countdown live)',
        elapsed: '00:03',
        cursor: { x: 35, y: 69 },
        clickKey: 'pm-1',
        activeMilestone: 0,
        doneCount: 0,
        milestones: [
          { title: 'Click Start & assert live 1s tick', status: 'active' },
          { title: 'Click Pause & verify timer freezes', status: 'pending' },
          { title: 'Click Reset -> 25:00 & log report', status: 'pending' }
        ],
        timerMode: 'running',
        deliverable: null
      },
      {
        num: 2,
        label: 'Click Pause (timer held)',
        elapsed: '00:07',
        cursor: { x: 50, y: 69 },
        clickKey: 'pm-2',
        activeMilestone: 1,
        doneCount: 1,
        milestones: [
          { title: 'Click Start & assert live 1s tick', status: 'done' },
          { title: 'Click Pause & verify timer freezes', status: 'active' },
          { title: 'Click Reset -> 25:00 & log report', status: 'pending' }
        ],
        timerMode: 'paused',
        deliverable: null
      },
      {
        num: 3,
        label: 'Click Reset -> 25:00',
        elapsed: '00:10',
        cursor: { x: 65, y: 69 },
        clickKey: 'pm-3',
        activeMilestone: 2,
        doneCount: 2,
        milestones: [
          { title: 'Click Start & assert live 1s tick', status: 'done' },
          { title: 'Click Pause & verify timer freezes', status: 'done' },
          { title: 'Click Reset -> 25:00 & log report', status: 'active' }
        ],
        timerMode: 'reset',
        deliverable: null
      },
      {
        num: 4,
        label: 'UI click-test passed',
        elapsed: '00:12',
        cursor: { x: 50, y: 48 },
        clickKey: 'pm-4',
        activeMilestone: -1,
        doneCount: 3,
        milestones: [
          { title: 'Click Start & assert live 1s tick', status: 'done' },
          { title: 'Click Pause & verify timer freezes', status: 'done' },
          { title: 'Click Reset -> 25:00 & log report', status: 'done' }
        ],
        timerMode: 'reset',
        deliverable: {
          badge: '3/3 Checks Passed',
          summary: 'Verified DOM timer transitions on /workspace/pomodoro.html in Firefox :99.',
          headers: ['Action', 'Observed', 'Result'],
          rows: [
            ['Start', '24:59 -> 24:58', 'Pass'],
            ['Pause', 'Held cleanly', 'Pass'],
            ['Reset', '25:00 restored', 'Pass']
          ]
        }
      }
    ]
  },
  {
    id: 'audit',
    label: 'Live Data Audit',
    model: 'gpt-5.2',
    url: 'http://127.0.0.1:3000/analytics',
    tabTitle: 'Metrics Dashboard - Mozilla Firefox',
    prompt: 'Inspect Overview, Revenue, and Regions tabs in Firefox and summarize metrics.',
    assistantMsg: 'Auditing analytics dashboard tabs via WebDriver BiDi and extracting series.',
    totalDuration: '00:15',
    filesCount: 4,
    skillsCount: 2,
    steps: [
      {
        num: 1,
        label: 'Inspect Overview tab',
        elapsed: '00:04',
        cursor: { x: 18, y: 34 },
        clickKey: 'au-1',
        activeMilestone: 0,
        doneCount: 0,
        milestones: [
          { title: 'Inspect Overview latency & requests', status: 'active' },
          { title: 'Switch to Revenue & Regions tabs', status: 'pending' },
          { title: 'Deliver structured audit table', status: 'pending' }
        ],
        activeDashTab: 'Overview',
        deliverable: null
      },
      {
        num: 2,
        label: 'Inspect Revenue tab',
        elapsed: '00:08',
        cursor: { x: 29, y: 34 },
        clickKey: 'au-2',
        activeMilestone: 1,
        doneCount: 1,
        milestones: [
          { title: 'Inspect Overview latency & requests', status: 'done' },
          { title: 'Switch to Revenue & Regions tabs', status: 'active' },
          { title: 'Deliver structured audit table', status: 'pending' }
        ],
        activeDashTab: 'Revenue',
        deliverable: null
      },
      {
        num: 3,
        label: 'Inspect Regions tab',
        elapsed: '00:12',
        cursor: { x: 40, y: 34 },
        clickKey: 'au-3',
        activeMilestone: 1,
        doneCount: 2,
        milestones: [
          { title: 'Inspect Overview latency & requests', status: 'done' },
          { title: 'Switch to Revenue & Regions tabs', status: 'done' },
          { title: 'Deliver structured audit table', status: 'active' }
        ],
        activeDashTab: 'Regions',
        deliverable: null
      },
      {
        num: 4,
        label: 'Audit table delivered',
        elapsed: '00:15',
        cursor: { x: 55, y: 60 },
        clickKey: 'au-4',
        activeMilestone: -1,
        doneCount: 3,
        milestones: [
          { title: 'Inspect Overview latency & requests', status: 'done' },
          { title: 'Switch to Revenue & Regions tabs', status: 'done' },
          { title: 'Deliver structured audit table', status: 'done' }
        ],
        activeDashTab: 'Regions',
        deliverable: {
          badge: 'Audit Complete',
          summary: 'Cross-checked all 3 dashboard tabs and normalized Q4 series.',
          headers: ['Tab', 'Peak Metric', 'Delta'],
          rows: [
            ['Overview', '99.94% SLA', '+0.4%'],
            ['Revenue', '$148.2k MRR', '+18.2%'],
            ['Regions', 'US-East 42%', '+6.1%']
          ]
        }
      }
    ]
  }
]

const DASH_SERIES = {
  Overview: {
    kpiLabel: 'Active Sessions',
    kpiVal: '14,820',
    kpiDelta: '+12.4%',
    bars: [
      { label: 'Mon', h: 48 },
      { label: 'Tue', h: 66 },
      { label: 'Wed', h: 58 },
      { label: 'Thu', h: 82 },
      { label: 'Fri', h: 94 },
      { label: 'Sat', h: 72 }
    ]
  },
  Revenue: {
    kpiLabel: 'Monthly Run Rate',
    kpiVal: '$148.2k',
    kpiDelta: '+18.2%',
    bars: [
      { label: 'Q1', h: 42 },
      { label: 'Q2', h: 56 },
      { label: 'Q3', h: 71 },
      { label: 'Q4', h: 96 },
      { label: 'Jan', h: 84 },
      { label: 'Feb', h: 91 }
    ]
  },
  Regions: {
    kpiLabel: 'Regional Share',
    kpiVal: 'US-East 42%',
    kpiDelta: '+6.1%',
    bars: [
      { label: 'US-E', h: 92 },
      { label: 'EU-W', h: 68 },
      { label: 'AP-S', h: 54 },
      { label: 'US-W', h: 61 },
      { label: 'LATM', h: 36 },
      { label: 'ME-1', h: 28 }
    ]
  }
}

function formatClock(totalSec) {
  const m = Math.floor(totalSec / 60)
  const s = totalSec % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export default function HeroWorkspaceDemo() {
  const prefersReducedMotion = useReducedMotion()
  const [presetIdx, setPresetIdx] = useState(0)
  const [stepIdx, setStepIdx] = useState(0)
  const [isPlaying, setIsPlaying] = useState(() => !prefersReducedMotion)
  const [pomodoroSec, setPomodoroSec] = useState(25 * 60)

  const preset = PRESETS[presetIdx]
  const step = preset.steps[stepIdx]
  const isDone = step.doneCount === step.milestones.length

  // Calm ~3.5s auto-advance loop
  useEffect(() => {
    if (!isPlaying || prefersReducedMotion) return undefined
    const id = window.setInterval(() => {
      setStepIdx((prev) => {
        if (prev + 1 < PRESETS[presetIdx].steps.length) {
          return prev + 1
        }
        setPresetIdx((pIdx) => (pIdx + 1) % PRESETS.length)
        return 0
      })
    }, 3500)
    return () => window.clearInterval(id)
  }, [isPlaying, presetIdx, prefersReducedMotion])

  // Live Pomodoro countdown while Preset 2 is in running step
  useEffect(() => {
    if (preset.id !== 'pomodoro') {
      setPomodoroSec(25 * 60)
      return undefined
    }
    if (step.timerMode === 'reset') {
      setPomodoroSec(25 * 60)
      return undefined
    }
    if (step.timerMode === 'running') {
      setPomodoroSec((prev) => (prev === 25 * 60 ? 24 * 60 + 59 : prev))
      const tick = window.setInterval(() => {
        setPomodoroSec((prev) => (prev > 0 ? prev - 1 : 0))
      }, 1000)
      return () => window.clearInterval(tick)
    }
    return undefined
  }, [preset.id, step.timerMode])

  const selectPreset = (idx) => {
    setPresetIdx(idx)
    setStepIdx(0)
    setPomodoroSec(25 * 60)
  }

  const selectStep = (idx) => {
    setIsPlaying(false)
    setStepIdx(idx)
  }

  const cursorTransition = prefersReducedMotion
    ? { duration: 0 }
    : { duration: 0.9, ease: [0.22, 1, 0.36, 1] }

  const showBoxes =
    preset.id === 'excalidraw' &&
    ['boxes_drawn', 'arrows_connected', 'verified'].includes(step.stage)
  const showArrows =
    preset.id === 'excalidraw' &&
    ['arrows_connected', 'verified'].includes(step.stage)
  const showRectActive = preset.id === 'excalidraw' && step.stage === 'tool_rect'
  const showArrowActive = preset.id === 'excalidraw' && step.stage === 'arrows_connected'
  const showExcalVerified = preset.id === 'excalidraw' && step.stage === 'verified'

  const dashData = DASH_SERIES[step.activeDashTab || 'Overview']

  return (
    <div className="relative w-full max-w-5xl mx-auto">
      {/* Main Faithful Miniature of #/workspace */}
      <div className="rounded-2xl border border-[#1A1917]/10 bg-[#F5F4F0] text-[#1A1917] shadow-[0_24px_64px_-16px_rgba(26,25,23,0.22),0_4px_16px_rgba(26,25,23,0.06)] overflow-hidden">
        {/* 1. Top Workspace Header (1:1 with App.jsx) */}
        <div className="h-10 px-3 sm:px-3.5 bg-[#F5F4F0] border-b border-[#E4E2DD] flex items-center justify-between gap-2 select-none">
          {/* Left: Home + Badge + Title + Status Pill */}
          <div className="flex items-center gap-2 min-w-0">
            <span className="hidden sm:inline-block px-1.5 py-0.5 rounded text-[10px] font-medium text-[#6E6B64]">
              ← Home
            </span>
            <span className="hidden sm:inline-block h-3 w-px bg-[#E4E2DD]" />
            <div className="flex items-center gap-1.5">
              <div className="h-5 w-5 rounded-md bg-[#1A1917] text-[#F5F4F0] flex items-center justify-center shrink-0">
                <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                </svg>
              </div>
              <span className="font-semibold text-[11.5px] tracking-tight text-[#1A1917] whitespace-nowrap">
                Esper
              </span>
            </div>
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                isDone
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-emerald-50/80 border-emerald-200/80 text-emerald-800'
              }`}
            >
              <span className="relative flex h-1.5 w-1.5">
                {!isDone && !prefersReducedMotion && (
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-500 opacity-75" />
                )}
                <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-600" />
              </span>
              <span>{isDone ? 'Done' : 'Running'}</span>
            </span>
          </div>

          {/* Center: Telemetry Pill */}
          <div className="hidden md:flex items-center gap-1.5 bg-[#EAE7E0]/80 border border-[#E4E2DD] text-[#4A4843] font-mono tabular-nums text-[10px] px-2.5 h-6 rounded-full whitespace-nowrap">
            <span className="font-medium text-[#1A1917]">{preset.model}</span>
            <span className="text-[#C8C4BA]">·</span>
            <span>
              <strong className="text-[#1A1917] font-medium">{step.num}</strong>/4 steps
            </span>
            <span className="text-[#C8C4BA]">·</span>
            <span className="text-[#1A1917]">{step.elapsed}</span>
          </div>

          {/* Right: Core Header Controls */}
          <div className="flex items-center gap-1 shrink-0">
            <span className="hidden sm:inline-flex h-6 px-2 items-center rounded-md text-[10px] font-medium bg-white border border-[#E4E2DD] text-[#2C2B28]">
              Reset
            </span>
            <span className="hidden sm:inline-flex h-6 px-2 items-center rounded-md text-[10px] font-medium bg-white border border-[#E4E2DD] text-[#2C2B28]">
              Hide Agent
            </span>
            <span
              aria-hidden="true"
              className="h-6 w-6 rounded-md border border-[#E4E2DD] bg-white text-[#2C2B28] flex items-center justify-center"
            >
              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
            </span>
          </div>
        </div>

        {/* 2. Split Workspace Body (~64% Desktop Stage + Handle + ~36% Studio Sidebar) */}
        <div className="p-2 flex flex-col lg:flex-row gap-1.5 items-stretch lg:h-[432px]">
          {/* Left Pane (~64%): :99 Linux Desktop + Docked Workbench Bar */}
          <div className="w-full lg:w-[63.5%] h-full rounded-xl border border-[#DCD9D2] bg-[#181A1F] shadow-sm overflow-hidden flex flex-col">
            {/* :99 Xfce + Firefox Viewport (matching real #/workspace letterbox + Take Control placement) */}
            <div className="relative flex-1 min-h-[320px] bg-[#181A1F] pt-7 pb-2 px-1.5 overflow-hidden flex flex-col">
              {/* Top-Right Take Control Pill in upper #181A1F bezel */}
              <div className="absolute top-1.5 right-2.5 z-20">
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#1A1917]/95 border border-white/20 text-[9.5px] font-medium text-white shadow">
                  {isDone ? 'Desktop Idle' : 'Take Control'}
                </span>
              </div>

              {/* Simulated Xfce Top Panel */}
              <div className="h-5 px-2 bg-[#23262E] border-b border-white/10 rounded-t flex items-center justify-between text-[9px] font-sans text-slate-300 shrink-0 select-none">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-100">Applications</span>
                  <span className="px-1.5 py-0.5 bg-white/10 rounded text-slate-200 truncate max-w-[170px]">
                    {preset.tabTitle}
                  </span>
                </div>
                <div className="flex items-center gap-2 font-mono text-[8.5px] text-slate-400">
                  <span>:99</span>
                  <span>root</span>
                </div>
              </div>

              {/* Simulated Mozilla Firefox Window */}
              <div className="flex-1 min-h-0 rounded-b-lg overflow-hidden border border-black/30 bg-white flex flex-col shadow-lg">
                {/* Firefox Tab + URL Toolbar */}
                <div className="bg-[#F0F0F4] border-b border-[#D7D7DB] px-2.5 py-1.5 flex items-center gap-2 shrink-0">
                  <div className="flex items-center gap-1 text-[#5B5B66] text-[10px]">
                    <span>←</span>
                    <span>→</span>
                    <span>↻</span>
                  </div>
                  <div className="flex-1 bg-white border border-[#D7D7DB] rounded-md px-2.5 py-0.5 text-[9.5px] font-mono text-[#3A3A44] truncate flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 shrink-0" />
                    <span className="truncate">{preset.url}</span>
                  </div>
                  <span className="text-[9px] font-mono text-[#6E6B64] hidden sm:inline">BiDi :9222</span>
                </div>

                {/* Inner Live Simulated Browser Content */}
                <div className="relative flex-1 min-h-0 bg-white overflow-hidden">
                  {/* PRESET 1: EXCALIDRAW */}
                  {preset.id === 'excalidraw' && (
                    <div className="w-full h-full relative bg-[#FAFAFA] flex flex-col p-2.5">
                      {/* Excalidraw Floating Top Toolbar */}
                      <div className="mx-auto inline-flex items-center gap-1 rounded-lg bg-white border border-[#E4E2DD] shadow-sm px-2 py-1 z-10">
                        {[
                          { id: 'lock', label: 'Lock', glyph: '⌖' },
                          { id: 'select', label: 'Select', glyph: '↖' },
                          { id: 'rect', label: 'Rectangle', glyph: '▢', active: showRectActive },
                          { id: 'diamond', label: 'Diamond', glyph: '◇' },
                          { id: 'arrow', label: 'Arrow', glyph: '→', active: showArrowActive },
                          { id: 'text', label: 'Text', glyph: 'A' }
                        ].map((tool) => (
                          <span
                            key={tool.id}
                            className={`h-6 w-6 rounded-md text-[11px] flex items-center justify-center transition-colors ${
                              tool.active
                                ? 'bg-[#D95D39]/15 text-[#D95D39] ring-1 ring-[#D95D39]/50 font-semibold'
                                : 'text-[#4A4843]'
                            }`}
                          >
                            {tool.glyph}
                          </span>
                        ))}
                      </div>

                      {/* Excalidraw Left Style Palette + Main Canvas */}
                      <div className="flex-1 flex items-center justify-center relative mt-2">
                        <div className="hidden sm:flex flex-col gap-1.5 rounded-lg bg-white border border-[#E4E2DD] p-2 shadow-2xs absolute left-1 top-2">
                          <span className="text-[8px] font-mono uppercase text-[#8C887F]">Stroke</span>
                          <div className="flex items-center gap-1">
                            <span className="h-3 w-3 rounded-sm bg-[#1A1917]" />
                            <span className="h-3 w-3 rounded-sm bg-[#D95D39]" />
                            <span className="h-3 w-3 rounded-sm bg-emerald-600" />
                          </div>
                        </div>

                        {/* 3-Tier Diagram Canvas */}
                        <div className="flex items-center gap-1.5 sm:gap-5 px-1 sm:px-4">
                          {[
                            { name: 'Frontend', sub: 'React + Vite' },
                            { name: 'FastAPI', sub: 'Agent Loop' },
                            { name: 'SQLite', sub: 'State Store' }
                          ].map((node, i) => (
                            <React.Fragment key={node.name}>
                              <motion.div
                                initial={false}
                                animate={{
                                  opacity: showBoxes ? 1 : 0.14,
                                  scale: showBoxes ? 1 : 0.94,
                                  borderColor: showExcalVerified ? '#16A34A' : '#1A1917'
                                }}
                                transition={{ duration: prefersReducedMotion ? 0 : 0.45, delay: i * 0.08 }}
                                className="w-[78px] sm:w-28 rounded-lg border-[1.75px] bg-white px-1.5 sm:px-2.5 py-2 sm:py-3 text-center shadow-2xs"
                              >
                                <div className="text-[10px] sm:text-[11px] font-semibold text-[#1A1917]">{node.name}</div>
                                <div className="text-[8px] sm:text-[9px] font-mono text-[#6E6B64] mt-0.5 truncate">{node.sub}</div>
                              </motion.div>

                              {i < 2 && (
                                <motion.div
                                  initial={false}
                                  animate={{
                                    opacity: showArrows ? 1 : 0.1,
                                    scaleX: showArrows ? 1 : 0.4
                                  }}
                                  transition={{ duration: prefersReducedMotion ? 0 : 0.4 }}
                                  className="flex items-center text-[#1A1917] origin-left"
                                >
                                  <div className="w-2.5 sm:w-7 h-[1.5px] bg-[#1A1917]" />
                                  <span className="-ml-1 text-[11px] leading-none">›</span>
                                </motion.div>
                              )}
                            </React.Fragment>
                          ))}
                        </div>

                        {showExcalVerified && (
                          <motion.div
                            initial={{ opacity: 0, y: 4 }}
                            animate={{ opacity: 1, y: 0 }}
                            className="absolute bottom-2 right-2 inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[10px] font-mono text-emerald-700"
                          >
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
                            <span>3 nodes · 2 edges verified</span>
                          </motion.div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* PRESET 2: POMODORO BUILD & CLICK-TEST */}
                  {preset.id === 'pomodoro' && (
                    <div className="w-full h-full bg-[#FAF9F6] flex flex-col items-center justify-center p-4">
                      <div className="w-full max-w-[300px] rounded-2xl border border-[#E4E2DD] bg-white p-5 shadow-sm text-center space-y-4">
                        <div className="flex items-center justify-between text-[10px] font-mono text-[#6E6B64]">
                          <span className="uppercase tracking-wider">Focus Session</span>
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border ${
                              step.timerMode === 'running'
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                : step.timerMode === 'paused'
                                ? 'bg-amber-50 border-amber-200 text-amber-800'
                                : 'bg-[#F5F4F0] border-[#E4E2DD] text-[#4A4843]'
                            }`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                step.timerMode === 'running'
                                  ? 'bg-emerald-600'
                                  : step.timerMode === 'paused'
                                  ? 'bg-amber-500'
                                  : 'bg-[#8C887F]'
                              }`}
                            />
                            {step.timerMode === 'running'
                              ? 'Running'
                              : step.timerMode === 'paused'
                              ? 'Paused'
                              : 'Ready'}
                          </span>
                        </div>

                        <div className="font-mono text-4xl font-semibold tracking-tight text-[#1A1917] tabular-nums">
                          {formatClock(pomodoroSec)}
                        </div>

                        <div className="grid grid-cols-3 gap-2">
                          {[
                            { id: 'start', label: 'Start', active: step.timerMode === 'running' },
                            { id: 'pause', label: 'Pause', active: step.timerMode === 'paused' },
                            { id: 'reset', label: 'Reset', active: step.timerMode === 'reset' && step.num === 3 }
                          ].map((btn) => (
                            <div
                              key={btn.id}
                              className={`py-1.5 rounded-lg text-[11px] font-medium border transition-colors ${
                                btn.active
                                  ? 'bg-[#1A1917] border-[#1A1917] text-white'
                                  : 'bg-[#FAF9F6] border-[#E4E2DD] text-[#2C2B28]'
                              }`}
                            >
                              {btn.label}
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* PRESET 3: LIVE DATA AUDIT */}
                  {preset.id === 'audit' && (
                    <div className="w-full h-full bg-[#FAF9F6] p-4 flex flex-col justify-between">
                      {/* Top Tabs + KPI */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="inline-flex items-center bg-[#EBE9E3] p-0.5 rounded-lg border border-[#DCD9D2]">
                          {['Overview', 'Revenue', 'Regions'].map((tab) => {
                            const active = (step.activeDashTab || 'Overview') === tab
                            return (
                              <span
                                key={tab}
                                className={`relative px-2.5 py-1 rounded-md text-[10px] font-medium transition-colors ${
                                  active ? 'text-[#1A1917] bg-white shadow-2xs' : 'text-[#6E6B64]'
                                }`}
                              >
                                {tab}
                              </span>
                            )
                          })}
                        </div>
                        <div className="text-right">
                          <div className="text-[9px] font-mono uppercase text-[#6E6B64]">{dashData.kpiLabel}</div>
                          <div className="flex items-center justify-end gap-1.5">
                            <span className="text-xs font-semibold font-mono text-[#1A1917]">{dashData.kpiVal}</span>
                            <span className="text-[9.5px] font-mono text-emerald-700 bg-emerald-50 px-1.5 rounded">
                              {dashData.kpiDelta}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Inline SVG Bar Chart Card */}
                      <div className="flex-1 mt-3 rounded-xl border border-[#E4E2DD] bg-white p-3 flex flex-col justify-end">
                        <svg viewBox="0 0 360 110" className="w-full h-full overflow-visible">
                          <line x1="0" y1="90" x2="360" y2="90" stroke="#E4E2DD" strokeWidth="1" />
                          <line x1="0" y1="45" x2="360" y2="45" stroke="#F5F4F0" strokeWidth="1" />
                          {dashData.bars.map((bar, idx) => {
                            const barHeight = Math.round((bar.h / 100) * 78)
                            const x = 18 + idx * 56
                            const y = 90 - barHeight
                            const isHighlight = idx === 3 || idx === 0
                            return (
                              <g key={`${step.activeDashTab}-${bar.label}`}>
                                <motion.rect
                                  x={x}
                                  width={32}
                                  rx={4}
                                  initial={false}
                                  animate={{ y, height: barHeight }}
                                  transition={{ duration: prefersReducedMotion ? 0 : 0.45, ease: 'easeOut' }}
                                  fill={isHighlight ? '#D95D39' : '#1A1917'}
                                  fillOpacity={isHighlight ? 0.9 : 0.8}
                                />
                                <text
                                  x={x + 16}
                                  y={104}
                                  textAnchor="middle"
                                  className="fill-[#6E6B64] font-mono"
                                  style={{ fontSize: '9px' }}
                                >
                                  {bar.label}
                                </text>
                              </g>
                            )
                          })}
                        </svg>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Smooth Framer Motion Agent Cursor + Click Ripple across :99 */}
              <motion.div
                aria-hidden="true"
                initial={false}
                animate={{
                  left: `${step.cursor.x}%`,
                  top: `${step.cursor.y}%`
                }}
                transition={cursorTransition}
                className="pointer-events-none absolute z-30 -translate-x-1 -translate-y-1"
              >
                <AnimatePresence mode="wait">
                  <motion.span
                    key={step.clickKey}
                    initial={{ scale: 0.4, opacity: 0.9 }}
                    animate={{ scale: 2.2, opacity: 0 }}
                    transition={{ duration: prefersReducedMotion ? 0 : 0.7, delay: 0.55 }}
                    className="absolute -left-2 -top-2 h-6 w-6 rounded-full border-2 border-[#D95D39] bg-[#D95D39]/20"
                  />
                </AnimatePresence>
                <svg
                  className="h-5 w-5 drop-shadow-[0_2px_6px_rgba(26,25,23,0.45)]"
                  viewBox="0 0 24 24"
                  fill="none"
                >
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

            {/* Docked Bottom Workbench Bar (1:1 with App.jsx) */}
            <div className="shrink-0 bg-[#ECE9E2] border-t border-[#DCD9D2] px-2.5 py-1 flex items-center justify-between gap-2 select-none">
              <div className="inline-flex items-center gap-1 bg-[#EFECE6]/80 p-0.5 rounded-md border border-[#E4E2DD]">
                <span className="px-2 py-0.5 rounded text-[10px] font-mono font-medium text-[#4A4843]">
                  &gt;_ Terminal
                </span>
                <span className="px-2 py-0.5 rounded text-[10px] font-mono font-medium text-[#4A4843]">
                  Editor
                </span>
              </div>
              <span className="text-[10px] font-mono text-[#6E6B64]">▸ Open Workbench</span>
            </div>
          </div>

          {/* Draggable Divider Handle Visual */}
          <div className="hidden lg:flex w-1.5 shrink-0 items-center justify-center" aria-hidden="true">
            <div className="w-[3px] h-10 rounded-full bg-[#DCD9D2]/90" />
          </div>

          {/* Right Pane (~36%): Studio Sidebar (1:1 with App.jsx) */}
          <div className="w-full lg:w-[36.5%] h-full rounded-xl border border-[#E4E2DD] bg-white shadow-sm overflow-hidden flex flex-col justify-between">
            {/* Segmented Tab Bar + BiDi Indicator */}
            <div className="shrink-0 px-2.5 py-1.5 border-b border-[#E4E2DD] bg-[#FAF9F6]/80 flex items-center justify-between gap-1.5 select-none">
              <div className="inline-flex items-center bg-[#F5F4F0] p-0.5 rounded-lg border border-[#E4E2DD]/80">
                <span className="px-2 py-0.5 rounded-md bg-white shadow-2xs text-[10px] font-semibold text-[#1A1917] inline-flex items-center gap-1">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#D95D39]" />
                  <span>Studio</span>
                </span>
                <span className="px-1.5 py-0.5 text-[10px] font-medium text-[#6E6B64]">
                  Files <span className="font-mono text-[9px] text-[#8C887F]">{preset.filesCount}</span>
                </span>
                <span className="px-1.5 py-0.5 text-[10px] font-medium text-[#6E6B64]">
                  Skills <span className="font-mono text-[9px] text-[#8C887F]">{preset.skillsCount}</span>
                </span>
                <span className="px-1.5 py-0.5 text-[10px] font-medium text-[#6E6B64]">History</span>
              </div>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[#E4E2DD] bg-white text-[9.5px] font-mono text-[#6E6B64] whitespace-nowrap">
                <span className="h-1.5 w-1.5 rounded-full bg-[#16A34A]" />
                <span>BiDi Online ▾</span>
              </span>
            </div>

            {/* Studio Timeline Feed */}
            <div className="flex-1 min-h-0 p-2.5 space-y-2 overflow-hidden flex flex-col">
              {/* User Prompt Pill */}
              <div className="flex justify-end">
                <div className="bg-[#1A1917] text-[#F5F4F0] rounded-xl rounded-br-sm px-2.5 py-1.5 text-[10.5px] leading-snug max-w-[90%]">
                  {preset.prompt}
                </div>
              </div>

              {/* Assistant Bubble */}
              <div className="flex justify-start">
                <div className="bg-[#FAF9F6] border border-[#E4E2DD] rounded-xl rounded-tl-sm px-2.5 py-1.5 text-[10.5px] leading-snug text-[#1A1917] max-w-[94%]">
                  {preset.assistantMsg}
                </div>
              </div>

              {/* MILESTONE PLAN Card (with Framer Motion layoutId active indicator) */}
              <div className="rounded-xl border border-[#E4E2DD] bg-white p-2.5 shadow-[0_1px_2px_rgba(26,25,23,0.04)] space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[9.5px] font-semibold uppercase tracking-wider text-[#6E6B64]">
                    MILESTONE PLAN
                  </span>
                  <span className="text-[10px] font-mono tabular-nums text-[#6E6B64]">
                    <strong className="text-[#1A1917]">{step.doneCount}</strong>/{step.milestones.length}
                  </span>
                </div>
                <div className="h-1 w-full rounded-full bg-[#F5F4F0] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-emerald-600 transition-all duration-500"
                    style={{ width: `${Math.round((step.doneCount / step.milestones.length) * 100)}%` }}
                  />
                </div>
                <div className="space-y-1 pt-0.5">
                  {step.milestones.map((m, mIdx) => {
                    const isActiveStep = m.status === 'active'
                    return (
                      <div
                        key={`${preset.id}-${m.title}`}
                        className="relative flex items-start gap-1.5 rounded-md px-1.5 py-0.5 text-[10.5px]"
                      >
                        {isActiveStep && (
                          <motion.span
                            layoutId="milestone-active-indicator"
                            transition={{ duration: prefersReducedMotion ? 0 : 0.35 }}
                            className="absolute inset-0 rounded-md bg-[#FAF9F6] border border-[#E4E2DD] -z-0"
                          />
                        )}
                        <span className="relative z-10 mt-0.5 shrink-0">
                          {m.status === 'done' ? (
                            <svg className="h-3 w-3 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                            </svg>
                          ) : isActiveStep ? (
                            <span className="mt-1 ml-0.5 mr-0.5 block h-2 w-2 rounded-full bg-[#D95D39]" />
                          ) : (
                            <span className="mt-1 ml-0.5 mr-0.5 block h-2 w-2 rounded-full bg-[#DCD9D2]" />
                          )}
                        </span>
                        <span
                          className={`relative z-10 leading-tight ${
                            m.status === 'done'
                              ? 'text-[#8C887F] line-through'
                              : isActiveStep
                              ? 'text-[#1A1917] font-medium'
                              : 'text-[#6E6B64]'
                          }`}
                        >
                          {m.title}
                        </span>
                      </div>
                    )
                  })}
                </div>
              </div>

              {/* DELIVERABLE Card (Appears cleanly on completion, matching App.jsx) */}
              <AnimatePresence mode="wait">
                {step.deliverable ? (
                  <motion.div
                    key={`${preset.id}-deliverable`}
                    initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.25 }}
                    className="rounded-xl border border-[#E4E2DD] bg-white overflow-hidden shadow-2xs"
                  >
                    <div className="bg-[#ECE9E2] border-b border-[#DCD9D2] px-2.5 py-1 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 text-[9px] font-mono uppercase tracking-wider font-semibold text-[#1A1917]">
                        <span className="h-1.5 w-1.5 rounded-full bg-[#D95D39]" />
                        <span>Deliverable</span>
                      </span>
                      <span className="text-[9px] font-mono text-[#6E6B64]">{step.deliverable.badge}</span>
                    </div>
                    <div className="p-2 space-y-1.5">
                      <table className="w-full text-left border-collapse text-[9.5px] font-mono">
                        <thead>
                          <tr className="border-b border-[#E4E2DD] text-[#6E6B64]">
                            {step.deliverable.headers.map((h) => (
                              <th key={h} className="pb-1 font-medium">{h}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {step.deliverable.rows.map((row, rIdx) => (
                            <tr key={rIdx} className="border-b border-[#F5F4F0] last:border-0 text-[#1A1917]">
                              {row.map((cell, cIdx) => (
                                <td key={cIdx} className="py-0.5 pr-1">{cell}</td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </motion.div>
                ) : (
                  <div className="rounded-lg border border-dashed border-[#E4E2DD] bg-[#FAF9F6]/70 px-2.5 py-1.5 flex items-center justify-between text-[10px] font-mono text-[#6E6B64]">
                    <span>Step {step.num}/4 · {step.label}</span>
                    <span className="text-[#D95D39]">Live</span>
                  </div>
                )}
              </AnimatePresence>
            </div>

            {/* Bottom Studio Composer Bar */}
            <div className="shrink-0 px-2.5 py-2 border-t border-[#E4E2DD] bg-white select-none">
              <div className="rounded-xl border border-[#DCD9D2] bg-[#FAF9F6] px-2 py-1 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[10.5px] text-[#8C887F] truncate">
                  <span className="h-5 w-5 rounded-md border border-[#E4E2DD] bg-white text-[#4A4843] flex items-center justify-center text-xs leading-none shrink-0">
                    +
                  </span>
                  <span className="truncate">Ask or assign a desktop task…</span>
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-[#D95D39] text-white text-[10px] font-medium shrink-0">
                  Send
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Floating Bottom Preset Switcher + Step Pills + Subtle Play/Pause */}
      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-full border border-[#1A1917]/15 bg-white/95 backdrop-blur-md p-1 shadow-[0_10px_28px_-8px_rgba(26,25,23,0.18)]">
          {PRESETS.map((p, idx) => {
            const active = presetIdx === idx
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => selectPreset(idx)}
                className={`relative px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors ${
                  active ? 'text-white' : 'text-[#4A4843] hover:text-[#1A1917]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="hero-preset-pill"
                    transition={{ duration: prefersReducedMotion ? 0 : 0.3, ease: [0.22, 1, 0.36, 1] }}
                    className="absolute inset-0 rounded-full bg-[#1A1917]"
                  />
                )}
                <span className="relative z-10">{p.label}</span>
              </button>
            )
          })}

          <span className="h-4 w-px bg-[#E4E2DD] mx-0.5 hidden sm:inline-block" />

          {/* Clickable Step Dots */}
          <div className="inline-flex items-center gap-1 px-1.5" aria-label="Preset steps">
            {preset.steps.map((s, sIdx) => (
              <button
                key={s.num}
                type="button"
                onClick={() => selectStep(sIdx)}
                title={`Step ${s.num}: ${s.label}`}
                aria-label={`Step ${s.num}: ${s.label}`}
                className={`h-2 rounded-full transition-all ${
                  stepIdx === sIdx
                    ? 'w-5 bg-[#D95D39]'
                    : 'w-2 bg-[#DCD9D2] hover:bg-[#9B968E]'
                }`}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            aria-label={isPlaying ? 'Pause demo' : 'Play demo'}
            title={isPlaying ? 'Pause demo' : 'Play demo'}
            className="h-7 px-2.5 rounded-full border border-[#E4E2DD] bg-[#FAF9F6] hover:bg-[#F5F4F0] text-[10.5px] font-mono text-[#1A1917] transition-colors"
          >
            {isPlaying ? 'Pause' : 'Play'}
          </button>
        </div>
      </div>
    </div>
  )
}
