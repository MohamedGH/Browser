import React, { useEffect, useMemo, useState } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  AlertCircle,
  CheckCircle2,
  Monitor,
  Cpu,
  Layers
} from 'lucide-react';

type RefreshHz = 60 | 120 | 144;
type FramePresetId = 'gpu-transform' | 'paint-update' | 'layout-thrash' | 'js-long-task';

interface FramePreset {
  id: FramePresetId;
  label: string;
  summary: string;
  inputMs: number;
  jsMs: number;
  styleMs: number;
  layoutMs: number;
  paintMs: number;
  compositeMs: number;
  methodCode: string;
}

const FRAME_PRESETS: FramePreset[] = [
  {
    id: 'gpu-transform',
    label: 'GPU Transform (Fast Path)',
    summary: 'Updates transform on a promoted layer; skips Style, Layout, and Paint.',
    inputMs: 0.4,
    jsMs: 1.2,
    styleMs: 0.2,
    layoutMs: 0.0,
    paintMs: 0.0,
    compositeMs: 1.1,
    methodCode: 'box.style.transform = `translate3d(${x.toFixed(1)}px, 0, 0)`;'
  },
  {
    id: 'paint-update',
    label: 'Repaint Only (No Reflow)',
    summary: 'Changes color/shadow without altering geometry; skips Layout.',
    inputMs: 0.5,
    jsMs: 2.6,
    styleMs: 1.6,
    layoutMs: 0.0,
    paintMs: 4.8,
    compositeMs: 1.3,
    methodCode: 'box.style.backgroundColor = step % 2 ? "#0284c7" : "#0ea5e9";'
  },
  {
    id: 'layout-thrash',
    label: 'Layout Reflow (Slow Path)',
    summary: 'Mutates left/width on main thread, forcing Layout + full Paint.',
    inputMs: 0.5,
    jsMs: 4.2,
    styleMs: 2.5,
    layoutMs: 9.8,
    paintMs: 4.9,
    compositeMs: 1.4,
    methodCode: 'box.style.left = `${x.toFixed(1)}px`; // triggers Reflow + Paint'
  },
  {
    id: 'js-long-task',
    label: 'Heavy JS Blocking',
    summary: 'Expensive synchronous script eats almost the entire frame budget.',
    inputMs: 0.6,
    jsMs: 14.8,
    styleMs: 1.4,
    layoutMs: 2.1,
    paintMs: 2.2,
    compositeMs: 1.2,
    methodCode: 'heavySyncSort(items); // blocks Main Thread before Style/Layout'
  }
];

export const FrameCalculationLab: React.FC = () => {
  const [refreshHz, setRefreshHz] = useState<RefreshHz>(60);
  const [presetId, setPresetId] = useState<FramePresetId>('gpu-transform');

  const [inputMs, setInputMs] = useState<number>(0.4);
  const [jsMs, setJsMs] = useState<number>(1.2);
  const [styleMs, setStyleMs] = useState<number>(0.2);
  const [layoutMs, setLayoutMs] = useState<number>(0.0);
  const [paintMs, setPaintMs] = useState<number>(0.0);
  const [compositeMs, setCompositeMs] = useState<number>(1.1);

  const [vsyncTick, setVsyncTick] = useState<number>(1);
  const [playing, setPlaying] = useState<boolean>(false);

  const budgetMs = Number((1000 / refreshHz).toFixed(2));

  const applyPreset = (preset: FramePreset) => {
    setPresetId(preset.id);
    setInputMs(preset.inputMs);
    setJsMs(preset.jsMs);
    setStyleMs(preset.styleMs);
    setLayoutMs(preset.layoutMs);
    setPaintMs(preset.paintMs);
    setCompositeMs(preset.compositeMs);
  };

  const activePreset =
    FRAME_PRESETS.find((p) => p.id === presetId) ?? FRAME_PRESETS[0];

  const mainThreadMs = Number(
    (inputMs + jsMs + styleMs + layoutMs + paintMs).toFixed(1)
  );
  const totalFrameMs = Number((mainThreadMs + compositeMs).toFixed(1));
  const fitsBudget = totalFrameMs <= budgetMs;
  const vsyncIntervalsUsed = Math.max(1, Math.ceil(totalFrameMs / budgetMs));
  const droppedPerFrame = vsyncIntervalsUsed - 1;
  const effectiveFps = Math.round(refreshHz / vsyncIntervalsUsed);
  const headroomMs = Number((budgetMs - totalFrameMs).toFixed(2));

  // Scale horizontal timeline up to at least 2x budget (or totalFrameMs + 4ms)
  const timelineMaxMs = Math.max(budgetMs * 2, totalFrameMs + 3, 28);

  // Playback through VSync ticks 1..6 to demonstrate real display output vs frame readiness
  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => {
      setVsyncTick((t) => (t >= 6 ? 1 : t + 1));
    }, 900);
    return () => window.clearTimeout(timer);
  }, [playing, vsyncTick]);

  // Compute which logical frame is actually visible on screen at each of the 6 VSync ticks
  const monitorScanout = useMemo(() => {
    const ticks: Array<{
      tick: number;
      timeMs: number;
      displayedFrame: number;
      stale: boolean;
      computingFrame: number;
    }> = [];

    // Simplified deterministic discrete frame pipeline:
    // A frame completes after `vsyncIntervalsUsed` VSync periods.
    for (let tick = 1; tick <= 6; tick++) {
      const completedFrame = Math.floor((tick - 1) / vsyncIntervalsUsed) + 1;
      const prevCompleted =
        tick === 1 ? 0 : Math.floor((tick - 2) / vsyncIntervalsUsed) + 1;
      const stale = tick > 1 && completedFrame === prevCompleted;
      ticks.push({
        tick,
        timeMs: Number((tick * budgetMs).toFixed(1)),
        displayedFrame: completedFrame,
        stale,
        computingFrame: completedFrame + 1
      });
    }
    return ticks;
  }, [vsyncIntervalsUsed, budgetMs]);

  const currentScanout = monitorScanout[vsyncTick - 1] ?? monitorScanout[0];
  // Sample box animation target: moves 36px per completed frame (max 216px track)
  const boxPositionPx = ((currentScanout.displayedFrame - 1) * 38) % 220;
  const exactDeltaPx = Number((180 * (budgetMs / 1000)).toFixed(2));

  const stages = [
    { key: 'input', label: 'Input Events', ms: inputMs, color: 'bg-slate-600', thread: 'Main' },
    { key: 'js', label: 'rAF & JS', ms: jsMs, color: 'bg-indigo-600', thread: 'Main' },
    { key: 'style', label: 'Style (CSSOM)', ms: styleMs, color: 'bg-sky-600', thread: 'Main' },
    { key: 'layout', label: 'Layout (Reflow)', ms: layoutMs, color: 'bg-rose-600', thread: 'Main' },
    { key: 'paint', label: 'Paint & Raster', ms: paintMs, color: 'bg-amber-500', thread: 'Main/Pool' },
    { key: 'comp', label: 'Composite', ms: compositeMs, color: 'bg-emerald-600', thread: 'GPU' }
  ];

  return (
    <section
      aria-labelledby="frame-calc-heading"
      className="bg-white border border-slate-200 rounded-xl p-6 space-y-6"
    >
      {/* Header & Refresh Rate Selector */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-slate-100">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Visual Frame Calculation · VSync Budget · Thread Swimlanes · Monitor Scanout
          </p>
          <h2
            id="frame-calc-heading"
            className="font-display text-xl md:text-2xl font-bold text-slate-900 mt-1 text-balance"
          >
            How a Single Browser Frame Is Calculated ({budgetMs} ms VSync Budget)
          </h2>
          <p className="text-xs text-slate-600 mt-1 max-w-3xl leading-relaxed">
            Every monitor refresh tick (VSync), the browser sums Main Thread work plus GPU Compositing. If the sum finishes before the VSync deadline, a new frame scans out; if it overflows, the monitor repeats the old frame (visible jank).
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start shrink-0">
          {([60, 120, 144] as RefreshHz[]).map((hz) => (
            <button
              key={hz}
              type="button"
              onClick={() => setRefreshHz(hz)}
              className={`px-3 py-1.5 text-xs font-mono font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                refreshHz === hz
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {hz}Hz ({(1000 / hz).toFixed(1)}ms)
            </button>
          ))}
        </div>
      </div>

      {/* Workload Scenario Presets */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {FRAME_PRESETS.map((p) => {
          const active = p.id === presetId;
          const presetTotal = (
            p.inputMs +
            p.jsMs +
            p.styleMs +
            p.layoutMs +
            p.paintMs +
            p.compositeMs
          ).toFixed(1);
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => applyPreset(p)}
              className={`text-left p-3.5 rounded-lg border transition-colors cursor-pointer ${
                active
                  ? 'bg-sky-50/70 border-sky-600 ring-1 ring-sky-600'
                  : 'bg-slate-50/60 border-slate-200 hover:bg-slate-50 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-xs font-bold text-slate-900">
                  {p.label}
                </span>
                <span className="font-mono text-[11px] font-semibold text-sky-800 tabular-nums shrink-0">
                  {presetTotal}ms
                </span>
              </div>
              <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
                {p.summary}
              </p>
            </button>
          );
        })}
      </div>

      {/* Main Split: Visual Calculation Canvas (Left 8) + Stage Cost Sliders (Right 4) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Visual Canvas */}
        <div className="lg:col-span-8 space-y-5">
          {/* 1. Live Arithmetic Frame Equation */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-900">
                1. Frame Time Summation Equation
              </span>
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                  fitsBudget ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                {fitsBudget ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>
                      ON TIME · {effectiveFps} fps ({headroomMs >= 0 ? `+${headroomMs}` : headroomMs}ms margin)
                    </span>
                  </>
                ) : (
                  <>
                    <AlertCircle className="w-3.5 h-3.5" />
                    <span>
                      DEADLINE MISSED · Drops {droppedPerFrame} frame(s) ({effectiveFps} fps effective)
                    </span>
                  </>
                )}
              </span>
            </div>

            <div className="bg-slate-900 text-slate-100 rounded-lg p-3.5 font-mono text-xs overflow-x-auto">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 tabular-nums">
                <span className="text-slate-300">
                  {inputMs.toFixed(1)}<span className="text-slate-500"> (Input)</span>
                </span>
                <span className="text-slate-500">+</span>
                <span className="text-indigo-300">
                  {jsMs.toFixed(1)}<span className="text-slate-500"> (rAF/JS)</span>
                </span>
                <span className="text-slate-500">+</span>
                <span className="text-sky-300">
                  {styleMs.toFixed(1)}<span className="text-slate-500"> (Style)</span>
                </span>
                <span className="text-slate-500">+</span>
                <span className="text-rose-300">
                  {layoutMs.toFixed(1)}<span className="text-slate-500"> (Layout)</span>
                </span>
                <span className="text-slate-500">+</span>
                <span className="text-amber-300">
                  {paintMs.toFixed(1)}<span className="text-slate-500"> (Paint)</span>
                </span>
                <span className="text-slate-500">+</span>
                <span className="text-emerald-300">
                  {compositeMs.toFixed(1)}<span className="text-slate-500"> (GPU)</span>
                </span>
                <span className="text-slate-400">=</span>
                <span
                  className={`font-bold ${
                    fitsBudget ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {totalFrameMs.toFixed(1)} ms
                </span>
                <span className="text-slate-400">
                  {fitsBudget ? '<=' : '>'} {budgetMs} ms budget
                </span>
              </div>
            </div>
          </div>

          {/* 2. Multi-Thread Swimlane Diagram vs VSync Deadlines */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                <Cpu className="w-4 h-4 text-sky-600" />
                <span>2. Multi-Thread Execution Against VSync Deadlines</span>
              </div>
              <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                Scale: 0ms -&gt; {timelineMaxMs.toFixed(1)}ms
              </span>
            </div>

            {/* Swimlane Canvas with VSync Vertical Markers */}
            <div className="relative pt-6 pb-2 blueprint-grid rounded-lg border border-slate-200 px-3">
              {/* VSync #1 Vertical Deadline */}
              <div
                className="absolute top-0 bottom-0 border-l-2 border-dashed border-red-500/80 z-10 pointer-events-none"
                style={{ left: `calc(${(budgetMs / timelineMaxMs) * 100}% )` }}
              >
                <span className="absolute top-1 left-1.5 font-mono text-[10px] font-bold text-red-700 bg-white/95 px-1 rounded whitespace-nowrap tabular-nums">
                  VSync #1 ({budgetMs}ms)
                </span>
              </div>

              {/* VSync #2 Vertical Deadline (if fits within scale) */}
              {budgetMs * 2 <= timelineMaxMs && (
                <div
                  className="absolute top-0 bottom-0 border-l border-dashed border-slate-400/80 z-10 pointer-events-none"
                  style={{ left: `calc(${((budgetMs * 2) / timelineMaxMs) * 100}% )` }}
                >
                  <span className="absolute top-1 left-1.5 font-mono text-[10px] font-semibold text-slate-600 bg-white/95 px-1 rounded whitespace-nowrap tabular-nums">
                    VSync #2 ({(budgetMs * 2).toFixed(1)}ms)
                  </span>
                </div>
              )}

              <div className="space-y-3 mt-2">
                {/* Main Thread Row */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between font-mono text-[11px]">
                    <span className="font-semibold text-slate-800">
                      Main Thread (CPU)
                    </span>
                    <span className="text-slate-600 tabular-nums">
                      {mainThreadMs.toFixed(1)} ms
                    </span>
                  </div>
                  <div className="h-7 bg-white border border-slate-200 rounded flex overflow-hidden relative">
                    {stages
                      .filter((s) => s.key !== 'comp' && s.ms > 0)
                      .map((s) => (
                        <div
                          key={s.key}
                          title={`${s.label}: ${s.ms.toFixed(1)}ms`}
                          className={`${s.color} text-white font-mono text-[10px] font-medium flex items-center justify-center overflow-hidden px-1 border-r border-white/25 last:border-r-0`}
                          style={{ width: `${(s.ms / timelineMaxMs) * 100}%` }}
                        >
                          <span className="truncate">
                            {s.ms >= 1.6 ? `${s.label.split(' ')[0]} ${s.ms.toFixed(1)}` : ''}
                          </span>
                        </div>
                      ))}
                  </div>
                </div>

                {/* Compositor & GPU Row (starts after Main Thread Commit) */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between font-mono text-[11px]">
                    <span className="font-semibold text-slate-800">
                      Compositor &amp; GPU (Commit -&gt; Draw)
                    </span>
                    <span className="text-emerald-700 tabular-nums">
                      +{compositeMs.toFixed(1)} ms (Ready @ {totalFrameMs.toFixed(1)}ms)
                    </span>
                  </div>
                  <div className="h-7 bg-white border border-slate-200 rounded flex overflow-hidden relative">
                    <div
                      className="bg-slate-100/70 border-r border-dashed border-slate-300 flex items-center justify-end pr-1.5 font-mono text-[10px] text-slate-400"
                      style={{ width: `${(mainThreadMs / timelineMaxMs) * 100}%` }}
                    >
                      {mainThreadMs >= 4 ? 'Wait Commit' : ''}
                    </div>
                    <div
                      className="bg-emerald-600 text-white font-mono text-[10px] font-medium flex items-center justify-center overflow-hidden px-1"
                      style={{ width: `${(compositeMs / timelineMaxMs) * 100}%` }}
                    >
                      <span className="truncate">
                        {compositeMs >= 1.5 ? `GPU ${compositeMs.toFixed(1)}` : ''}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Compact Legend */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] font-mono text-slate-600">
              {stages.map((s) => (
                <span key={s.key} className="inline-flex items-center gap-1.5">
                  <span className={`w-2.5 h-2.5 rounded-xs ${s.color}`} />
                  <span>
                    {s.label}: {s.ms.toFixed(1)}ms
                  </span>
                </span>
              ))}
            </div>
          </div>

          {/* 3. Live Visual Frame Output: Box Animation + Monitor VSync Strip */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                  <Monitor className="w-4 h-4 text-indigo-600" />
                  <span>
                    3. Concrete Example: Moving Box @ 180 px/s Across 6 VSync Refreshes
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 mt-0.5 font-mono tabular-nums">
                  Per-frame math: dt = {budgetMs}ms -&gt; dx = 180 px/s × {(budgetMs / 1000).toFixed(4)}s = {exactDeltaPx} px/frame
                </p>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPlaying((p) => !p)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
                >
                  {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  <span>{playing ? 'Pause VSync' : 'Play VSync'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlaying(false);
                    setVsyncTick(1);
                  }}
                  aria-label="Reset VSync ticks"
                  className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Active CSS / Transform Calculation Line */}
            <div className="bg-slate-900 text-sky-300 font-mono text-[11px] px-3.5 py-2.5 rounded-lg overflow-x-auto">
              {activePreset.methodCode.replace('${x.toFixed(1)}', boxPositionPx.toFixed(1))}
            </div>

            {/* Visual Animated Track */}
            <div className="bg-white border border-slate-200 rounded-lg p-3.5 space-y-2">
              <div className="flex items-center justify-between text-[11px] font-mono text-slate-600 tabular-nums">
                <span>
                  VSync #{currentScanout.tick} ({currentScanout.timeMs}ms) -&gt; Showing Frame #
                  {currentScanout.displayedFrame}
                  {currentScanout.stale ? ' (REPEATED STALE FRAME)' : ' (FRESH)'}
                </span>
                <span>x = {boxPositionPx}px</span>
              </div>

              <div className="h-12 bg-slate-100 border border-slate-200 rounded-md relative overflow-hidden flex items-center px-2">
                <div
                  className={`h-8 w-16 rounded-md flex items-center justify-center font-mono text-[11px] font-bold text-white shadow-xs transition-transform duration-200 ${
                    currentScanout.stale ? 'bg-red-600' : 'bg-sky-600'
                  }`}
                  style={{ transform: `translate3d(${boxPositionPx}px, 0, 0)` }}
                >
                  F#{currentScanout.displayedFrame}
                </div>
              </div>
            </div>

            {/* 6-Tick Monitor Refresh Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
              {monitorScanout.map((item) => {
                const isActive = item.tick === vsyncTick;
                return (
                  <button
                    key={item.tick}
                    type="button"
                    onClick={() => {
                      setPlaying(false);
                      setVsyncTick(item.tick);
                    }}
                    className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                      isActive
                        ? 'ring-2 ring-slate-900 border-slate-900 bg-white'
                        : item.stale
                        ? 'bg-red-50/70 border-red-200 hover:border-red-300'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="font-mono text-[10px] text-slate-500 tabular-nums">
                      VSync #{item.tick} · {item.timeMs}ms
                    </div>
                    <div className="font-mono text-xs font-bold text-slate-900 mt-1 tabular-nums">
                      Frame #{item.displayedFrame}
                    </div>
                    <div
                      className={`font-mono text-[10px] font-semibold mt-0.5 ${
                        item.stale ? 'text-red-700' : 'text-emerald-700'
                      }`}
                    >
                      {item.stale ? 'STALE (JANK)' : 'NEW FRAME'}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right Column: Interactive Stage Cost Sliders */}
        <div className="lg:col-span-4 lg:sticky lg:top-20 bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-sky-600" />
            <h3 className="font-display text-base font-bold text-slate-900">
              Adjust Stage Workloads (ms)
            </h3>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Drag any stage duration below to see how individual milliseconds accumulate and push a frame past the VSync deadline.
          </p>

          <div className="space-y-3.5 pt-1">
            {[
              {
                label: 'Input Handling',
                val: inputMs,
                set: setInputMs,
                max: 4,
                hint: 'Pointer, scroll, keyboard dispatch'
              },
              {
                label: 'rAF & JavaScript',
                val: jsMs,
                set: setJsMs,
                max: 20,
                hint: 'requestAnimationFrame callbacks + DOM writes'
              },
              {
                label: 'Style Recalculation',
                val: styleMs,
                set: setStyleMs,
                max: 8,
                hint: 'Selector matching & ComputedStyle'
              },
              {
                label: 'Layout (Reflow)',
                val: layoutMs,
                set: setLayoutMs,
                max: 16,
                hint: '0ms when only transform/opacity change'
              },
              {
                label: 'Paint & Rasterization',
                val: paintMs,
                set: setPaintMs,
                max: 12,
                hint: 'DisplayList + Skia tile bitmaps'
              },
              {
                label: 'GPU Composite',
                val: compositeMs,
                set: setCompositeMs,
                max: 6,
                hint: 'Layer matrix upload & quad swap'
              }
            ].map((ctrl) => (
              <div key={ctrl.label} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800">{ctrl.label}</span>
                  <span className="font-mono font-bold text-slate-900 tabular-nums">
                    {ctrl.val.toFixed(1)} ms
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={ctrl.max}
                  step={0.1}
                  value={ctrl.val}
                  onChange={(e) => ctrl.set(Number(e.target.value))}
                  aria-label={`${ctrl.label} duration in milliseconds`}
                  className="w-full accent-slate-900 cursor-pointer"
                />
                <div className="text-[11px] text-slate-500">{ctrl.hint}</div>
              </div>
            ))}
          </div>

          <div className="pt-3 border-t border-slate-200 space-y-1.5 text-xs">
            <div className="flex justify-between font-mono tabular-nums">
              <span className="text-slate-600">VSync Budget ({refreshHz}Hz):</span>
              <span className="font-bold text-slate-900">{budgetMs} ms</span>
            </div>
            <div className="flex justify-between font-mono tabular-nums">
              <span className="text-slate-600">Calculated Frame Time:</span>
              <span
                className={`font-bold ${
                  fitsBudget ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                {totalFrameMs.toFixed(1)} ms
              </span>
            </div>
            <div className="flex justify-between font-mono tabular-nums">
              <span className="text-slate-600">Delivered Frame Rate:</span>
              <span className="font-bold text-slate-900">{effectiveFps} fps</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
