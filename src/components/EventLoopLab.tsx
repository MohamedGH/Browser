import React, { useEffect, useRef, useState } from 'react';
import {
  Play,
  Pause,
  ChevronRight,
  ChevronLeft,
  RotateCcw,
  Plus,
  AlertTriangle
} from 'lucide-react';
import { EVENT_LOOP_PRESETS } from '../data/eventLoopPresets';
import { LoopPhase, QueueItem, StackFrame } from '../types/engine';
import { PromiseAsyncLab } from './PromiseAsyncLab';
import { scrollToStage } from '../utils/scrollIntoStage';

const PHASE_LABELS: Record<LoopPhase, { title: string; color: string }> = {
  idle: { title: 'Idle', color: 'text-slate-600' },
  'execute-stack': { title: 'Executing Call Stack', color: 'text-sky-700' },
  'drain-microtasks': { title: 'Draining Microtask Queue (FIFO)', color: 'text-indigo-700' },
  'raf-callbacks': { title: 'Running rAF Callbacks', color: 'text-emerald-700' },
  'render-paint': { title: 'Style -> Layout -> Paint (VSync)', color: 'text-emerald-700' },
  'pick-macrotask': { title: 'Dequeueing 1 Macrotask', color: 'text-amber-700' }
};

interface EventLoopLabProps {
  initialView?: 'guided' | 'promises' | 'sandbox';
}

export const EventLoopLab: React.FC<EventLoopLabProps> = ({ initialView = 'guided' }) => {
  const [mode, setMode] = useState<'guided' | 'promises' | 'sandbox'>(initialView);
  const [presetId, setPresetId] = useState<string>(EVENT_LOOP_PRESETS[0].id);
  const [stepIdx, setStepIdx] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [speedMs, setSpeedMs] = useState<number>(1100);
  const presetStageRef = useRef<HTMLDivElement>(null);
  const modeStageRef = useRef<HTMLDivElement>(null);

  const handleSelectMode = (nextMode: 'guided' | 'promises' | 'sandbox') => {
    setIsPlaying(false);
    setMode(nextMode);
    requestAnimationFrame(() => scrollToStage(modeStageRef.current));
  };

  // Interactive Live Sandbox state
  const [sbStack, setSbStack] = useState<StackFrame[]>([]);
  const [sbMicro, setSbMicro] = useState<QueueItem[]>([]);
  const [sbMacro, setSbMacro] = useState<QueueItem[]>([]);
  const [sbRaf, setSbRaf] = useState<QueueItem[]>([]);
  const [sbPhase, setSbPhase] = useState<LoopPhase>('idle');
  const [sbLog, setSbLog] = useState<string[]>([]);
  const [sbTickRunning, setSbTickRunning] = useState<boolean>(false);

  const preset =
    EVENT_LOOP_PRESETS.find((p) => p.id === presetId) ?? EVENT_LOOP_PRESETS[0];
  const currentStep = preset.steps[Math.min(stepIdx, preset.steps.length - 1)];

  useEffect(() => {
    if (mode !== 'guided' || !isPlaying) return;
    if (stepIdx >= preset.steps.length - 1) {
      setIsPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setStepIdx((s) => Math.min(preset.steps.length - 1, s + 1));
    }, speedMs);
    return () => window.clearTimeout(timer);
  }, [mode, isPlaying, stepIdx, preset.steps.length, speedMs]);

  const handleSelectPreset = (id: string) => {
    setIsPlaying(false);
    setPresetId(id);
    setStepIdx(0);
    requestAnimationFrame(() => scrollToStage(presetStageRef.current));
  };

  // Interactive sandbox step engine: follows real HTML Event Loop priority!
  const stepSandbox = () => {
    if (sbStack.length > 0) {
      const top = sbStack[sbStack.length - 1];
      setSbStack((prev) => prev.slice(0, -1));
      setSbLog((l) => [...l, `Executed: ${top.name}`]);
      return;
    }
    if (sbMicro.length > 0) {
      const [next, ...rest] = sbMicro;
      setSbPhase('drain-microtasks');
      setSbMicro(rest);
      setSbStack([{ id: next.id, name: next.label, type: 'microtask' }]);
      return;
    }
    if (sbRaf.length > 0) {
      const [next, ...rest] = sbRaf;
      setSbPhase('render-paint');
      setSbRaf(rest);
      setSbStack([{ id: next.id, name: next.label, type: 'macrotask' }]);
      return;
    }
    if (sbMacro.length > 0) {
      const [next, ...rest] = sbMacro;
      setSbPhase('pick-macrotask');
      setSbMacro(rest);
      setSbStack([{ id: next.id, name: next.label, type: 'macrotask' }]);
      return;
    }
    setSbPhase('idle');
    setSbTickRunning(false);
  };

  useEffect(() => {
    if (mode !== 'sandbox' || !sbTickRunning) return;
    const t = window.setTimeout(stepSandbox, 750);
    return () => window.clearTimeout(t);
  });

  const enqueueSandboxItem = (kind: 'sync' | 'micro' | 'macro' | 'raf') => {
    const id = Math.random().toString(36).slice(2, 7);
    if (kind === 'sync') {
      setSbPhase('execute-stack');
      setSbStack((s) => [...s, { id, name: `syncTask_${id}()`, type: 'function' }]);
    } else if (kind === 'micro') {
      setSbMicro((q) => [
        ...q,
        { id, label: `Promise.then_${id}()`, source: 'Microtask', kind: 'microtask' }
      ]);
    } else if (kind === 'macro') {
      setSbMacro((q) => [
        ...q,
        { id, label: `setTimeout_${id}()`, source: 'Macrotask', kind: 'macrotask' }
      ]);
    } else {
      setSbRaf((q) => [
        ...q,
        { id, label: `rAF_Paint_${id}()`, source: 'AnimationFrame', kind: 'raf' }
      ]);
    }
  };

  const resetSandbox = () => {
    setSbTickRunning(false);
    setSbStack([]);
    setSbMicro([]);
    setSbMacro([]);
    setSbRaf([]);
    setSbLog([]);
    setSbPhase('idle');
  };

  const activePhase = mode === 'guided' ? currentStep.phase : sbPhase;
  const phaseMeta = PHASE_LABELS[activePhase];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Concurrency Model · Call Stack · Microtask Checkpoint · Promise Reactions · async/await
          </p>
          <h1 className="font-display text-2xl md:text-3xl font-bold text-slate-900 mt-1 text-balance">
            Event Loop, Microtasks &amp; Asynchronous Execution
          </h1>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start overflow-x-auto">
          <button
            type="button"
            onClick={() => handleSelectMode('guided')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'guided'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Guided Code Traces
          </button>
          <button
            type="button"
            onClick={() => handleSelectMode('promises')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'promises'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Promises &amp; async/await
          </button>
          <button
            type="button"
            onClick={() => handleSelectMode('sandbox')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'sandbox'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Interactive Queue Builder
          </button>
        </div>
      </div>

      <div ref={modeStageRef} className="scroll-mt-20">
      {mode === 'promises' ? (
        <PromiseAsyncLab />
      ) : mode === 'guided' ? (
        <div className="space-y-4">
          {/* Preset selector */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {EVENT_LOOP_PRESETS.map((p) => {
              const active = p.id === preset.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleSelectPreset(p.id)}
                  className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                    active
                      ? 'bg-white border-indigo-600 ring-1 ring-indigo-600'
                      : 'bg-white border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="text-[11px] font-medium text-indigo-700">{p.category}</div>
                  <div className="font-display text-sm font-bold text-slate-900 mt-1">
                    {p.name}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Two-Zone Sandbox */}
          <div ref={presetStageRef} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start scroll-mt-20">
            {/* Visual Runtime Stage (Left 7 cols) */}
            <div className="lg:col-span-7 space-y-4">
              {/* Event Loop Phase Ring & Render Gate */}
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
                  <div>
                    <div className="text-xs font-medium text-slate-500">
                      Current Event Loop Phase
                    </div>
                    <div className={`font-display text-lg font-bold mt-0.5 ${phaseMeta.color}`}>
                      {phaseMeta.title}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 font-mono text-xs tabular-nums">
                    <span className="text-slate-500">
                      Step {stepIdx + 1} / {preset.steps.length}
                    </span>
                    {currentStep.renderBlocked && (
                      <span className="inline-flex items-center gap-1 text-red-700 font-semibold">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>Render Starved</span>
                      </span>
                    )}
                  </div>
                </div>

                {/* 4-Stage Loop Cycle Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 my-4">
                  {[
                    { key: 'execute-stack', label: '1. Call Stack' },
                    { key: 'drain-microtasks', label: '2. Drain Microtasks' },
                    { key: 'render-paint', label: '3. rAF & Render' },
                    { key: 'pick-macrotask', label: '4. Next Macrotask' }
                  ].map((phase) => {
                    const isCurrent = currentStep.phase === phase.key;
                    return (
                      <div
                        key={phase.key}
                        className={`px-3 py-2 rounded-lg border text-xs font-semibold text-center transition-colors ${
                          isCurrent
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-slate-50 text-slate-500 border-slate-200'
                        }`}
                      >
                        {phase.label}
                      </div>
                    );
                  })}
                </div>

                {/* Runtime Queues Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Call Stack */}
                  <div className="p-4 rounded-xl border border-sky-200 bg-sky-50/35 flex flex-col justify-between min-h-[190px]">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-bold text-sky-900">
                        Call Stack (LIFO)
                      </span>
                      <span className="font-mono text-[11px] text-sky-700 tabular-nums">
                        {currentStep.callStack.length} frame(s)
                      </span>
                    </div>
                    <div className="space-y-1.5 flex flex-col-reverse">
                      {currentStep.callStack.length === 0 ? (
                        <div className="text-xs text-slate-400 italic py-6 text-center">
                          Stack Empty
                        </div>
                      ) : (
                        currentStep.callStack.map((frame) => (
                          <div
                            key={frame.id}
                            className="px-3 py-2 rounded-lg bg-white border border-sky-200 shadow-xs"
                          >
                            <div className="font-mono text-xs font-semibold text-slate-900">
                              {frame.name}
                            </div>
                            {frame.vars && (
                              <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                                {Object.entries(frame.vars)
                                  .map(([k, v]) => `${k}: ${v}`)
                                  .join(', ')}
                              </div>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  {/* Host Web APIs */}
                  <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 min-h-[190px]">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-bold text-slate-800">
                        Browser Host Web APIs
                      </span>
                      <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                        {currentStep.webApis.length} active
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      {currentStep.webApis.length === 0 ? (
                        <div className="text-xs text-slate-400 italic py-6 text-center">
                          No pending host timers / rAF
                        </div>
                      ) : (
                        currentStep.webApis.map((w) => (
                          <div
                            key={w.id}
                            className="px-3 py-2 rounded-lg bg-white border border-slate-200 font-mono text-xs text-slate-800 flex items-center justify-between"
                          >
                            <span>{w.label}</span>
                            <span className="text-[11px] text-slate-500">{w.source}</span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  {/* Microtask Queue */}
                  <div className="p-4 rounded-xl border border-indigo-200 bg-indigo-50/35 min-h-[150px]">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-bold text-indigo-950">
                        Microtask Queue (Drains to 0)
                      </span>
                      <span className="font-mono text-[11px] text-indigo-700 tabular-nums">
                        {currentStep.microtaskQueue.length} queued
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      {currentStep.microtaskQueue.length === 0 ? (
                        <div className="text-xs text-slate-400 italic py-4 text-center">
                          Empty (Render unlocked)
                        </div>
                      ) : (
                        currentStep.microtaskQueue.map((m, i) => (
                          <div
                            key={m.id}
                            className="px-3 py-2 rounded-lg bg-white border border-indigo-200 font-mono text-xs text-slate-900 flex items-center justify-between gap-2"
                          >
                            <span className="truncate">
                              #{i + 1} {m.label}
                            </span>
                            <span className="text-[10px] text-indigo-700 shrink-0">
                              {m.source}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  {/* Macrotask Queue */}
                  <div className="p-4 rounded-xl border border-amber-200 bg-amber-50/35 min-h-[150px]">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-bold text-amber-950">
                        Macrotask Queue (1 per tick)
                      </span>
                      <span className="font-mono text-[11px] text-amber-700 tabular-nums">
                        {currentStep.macrotaskQueue.length} queued
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      {currentStep.macrotaskQueue.length === 0 ? (
                        <div className="text-xs text-slate-400 italic py-4 text-center">
                          Empty
                        </div>
                      ) : (
                        currentStep.macrotaskQueue.map((m, i) => (
                          <div
                            key={m.id}
                            className="px-3 py-2 rounded-lg bg-white border border-amber-200 font-mono text-xs text-slate-900 flex items-center justify-between gap-2"
                          >
                            <span className="truncate">
                              #{i + 1} {m.label}
                            </span>
                            <span className="text-[10px] text-amber-700 shrink-0">
                              {m.source}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Promise Internal Slots Inspector */}
              {currentStep.promises.length > 0 && (
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                  <div className="text-xs font-bold text-slate-900">
                    Promise Internal Record Inspector (ECMA-262)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {currentStep.promises.map((pr) => (
                      <div
                        key={pr.id}
                        className="p-3 rounded-lg border border-slate-200 bg-slate-50 font-mono text-[11px] space-y-1"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-900">{pr.name}</span>
                          <span
                            className={`font-semibold ${
                              pr.state === 'fulfilled'
                                ? 'text-emerald-700'
                                : pr.state === 'rejected'
                                ? 'text-red-600'
                                : 'text-amber-700'
                            }`}
                          >
                            {pr.state}
                          </span>
                        </div>
                        <div className="text-slate-600">
                          [[PromiseResult]]: <span className="text-slate-900">{pr.result}</span>
                        </div>
                        {pr.fulfillReactions.length > 0 && (
                          <div className="text-indigo-700">
                            [[FulfillReactions]]: [{pr.fulfillReactions.join(', ')}]
                          </div>
                        )}
                        {pr.rejectReactions.length > 0 && (
                          <div className="text-red-700">
                            [[RejectReactions]]: [{pr.rejectReactions.join(', ')}]
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Right Control & Code Trace Deck (5 cols, Sticky on Desktop) */}
            <div className="lg:col-span-5 lg:sticky lg:top-20 space-y-4">
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                {/* Playback Controls */}
                <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setIsPlaying((p) => !p)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
                    >
                      {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      <span>{isPlaying ? 'Pause' : 'Play'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={stepIdx === 0}
                      onClick={() => {
                        setIsPlaying(false);
                        setStepIdx((s) => Math.max(0, s - 1));
                      }}
                      aria-label="Step Back"
                      className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={stepIdx >= preset.steps.length - 1}
                      onClick={() => {
                        setIsPlaying(false);
                        setStepIdx((s) => Math.min(preset.steps.length - 1, s + 1));
                      }}
                      aria-label="Step Forward"
                      className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsPlaying(false);
                        setStepIdx(0);
                      }}
                      aria-label="Reset Trace"
                      className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      <RotateCcw className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex items-center gap-2 text-[11px] font-mono text-slate-600">
                    <span>Speed: {(1100 / speedMs).toFixed(1)}x</span>
                    <input
                      type="range"
                      min={400}
                      max={1800}
                      step={200}
                      value={2200 - speedMs}
                      onChange={(e) => setSpeedMs(2200 - Number(e.target.value))}
                      aria-label="Playback speed"
                      className="w-20 accent-slate-900 cursor-pointer"
                    />
                  </div>
                </div>

                {/* Code Listing */}
                <div className="bg-slate-900 text-slate-200 p-4 font-mono text-xs overflow-x-auto">
                  {preset.code.map((line, i) => {
                    const lineNum = i + 1;
                    const active = currentStep.activeLine === lineNum;
                    return (
                      <div
                        key={i}
                        className={`flex items-center gap-3 px-2 py-0.5 rounded ${
                          active ? 'bg-indigo-500/30 text-white font-semibold' : 'opacity-80'
                        }`}
                      >
                        <span className="w-5 text-right text-slate-500 select-none tabular-nums">
                          {lineNum}
                        </span>
                        <span className="whitespace-pre">{line}</span>
                      </div>
                    );
                  })}
                </div>

                {/* Explanation */}
                <div className="p-5 space-y-2 border-t border-slate-200">
                  <h3 className="text-sm font-bold text-slate-900">{currentStep.title}</h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {currentStep.explanation}
                  </p>
                </div>
              </div>

              {/* Console Output */}
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-xs font-semibold text-slate-700 mb-2">
                  Console Output (Execution Order)
                </div>
                <div className="bg-slate-950 rounded-lg p-3 font-mono text-xs min-h-[84px] space-y-1">
                  {currentStep.consoleOutput.length === 0 ? (
                    <span className="text-slate-500">Waiting for first console.log...</span>
                  ) : (
                    currentStep.consoleOutput.map((line, idx) => (
                      <div key={idx} className="text-emerald-300">
                        <span className="text-slate-500 mr-2 tabular-nums">{idx + 1}.</span>
                        {line}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* INTERACTIVE LIVE SANDBOX */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
              <div>
                <div className="text-xs text-slate-500">Live Event Loop Scheduler</div>
                <div className={`font-display text-lg font-bold ${phaseMeta.color}`}>
                  {phaseMeta.title}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSbTickRunning((r) => !r)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
                >
                  {sbTickRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  <span>{sbTickRunning ? 'Pause Loop' : 'Auto-Run Loop'}</span>
                </button>
                <button
                  type="button"
                  onClick={stepSandbox}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                >
                  Step 1 Tick
                </button>
                <button
                  type="button"
                  onClick={resetSandbox}
                  className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
                  aria-label="Reset Sandbox"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl border border-sky-200 bg-sky-50/35 min-h-[140px]">
                <div className="text-xs font-bold text-sky-900 mb-2">
                  1. Call Stack ({sbStack.length})
                </div>
                <div className="space-y-1.5">
                  {sbStack.map((item) => (
                    <div
                      key={item.id}
                      className="px-3 py-1.5 rounded bg-white border border-sky-200 font-mono text-xs"
                    >
                      {item.name}
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-4 rounded-xl border border-indigo-200 bg-indigo-50/35 min-h-[140px]">
                <div className="text-xs font-bold text-indigo-950 mb-2">
                  2. Microtask Queue ({sbMicro.length})
                </div>
                <div className="space-y-1.5">
                  {sbMicro.map((item) => (
                    <div
                      key={item.id}
                      className="px-3 py-1.5 rounded bg-white border border-indigo-200 font-mono text-xs"
                    >
                      {item.label}
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/35 min-h-[140px]">
                <div className="text-xs font-bold text-emerald-950 mb-2">
                  3. Animation Frames / rAF ({sbRaf.length})
                </div>
                <div className="space-y-1.5">
                  {sbRaf.map((item) => (
                    <div
                      key={item.id}
                      className="px-3 py-1.5 rounded bg-white border border-emerald-200 font-mono text-xs"
                    >
                      {item.label}
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-4 rounded-xl border border-amber-200 bg-amber-50/35 min-h-[140px]">
                <div className="text-xs font-bold text-amber-950 mb-2">
                  4. Macrotask Queue ({sbMacro.length})
                </div>
                <div className="space-y-1.5">
                  {sbMacro.map((item) => (
                    <div
                      key={item.id}
                      className="px-3 py-1.5 rounded bg-white border border-amber-200 font-mono text-xs"
                    >
                      {item.label}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-4 lg:sticky lg:top-20 space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h3 className="font-display text-base font-bold text-slate-900">
                Dispatch Tasks Into Runtime
              </h3>
              <p className="text-xs text-slate-500">
                Queue tasks in any order, then step the Event Loop to observe exact scheduling priority.
              </p>
              <div className="grid grid-cols-1 gap-2">
                <button
                  type="button"
                  onClick={() => enqueueSandboxItem('sync')}
                  className="flex items-center justify-between px-3.5 py-2.5 rounded-lg border border-sky-200 bg-sky-50/50 text-xs font-semibold text-sky-950 hover:bg-sky-100/70 cursor-pointer"
                >
                  <span>Push Synchronous Function</span>
                  <Plus className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => enqueueSandboxItem('micro')}
                  className="flex items-center justify-between px-3.5 py-2.5 rounded-lg border border-indigo-200 bg-indigo-50/50 text-xs font-semibold text-indigo-950 hover:bg-indigo-100/70 cursor-pointer"
                >
                  <span>Enqueue Promise.then / Microtask</span>
                  <Plus className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => enqueueSandboxItem('raf')}
                  className="flex items-center justify-between px-3.5 py-2.5 rounded-lg border border-emerald-200 bg-emerald-50/50 text-xs font-semibold text-emerald-950 hover:bg-emerald-100/70 cursor-pointer"
                >
                  <span>Schedule requestAnimationFrame</span>
                  <Plus className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => enqueueSandboxItem('macro')}
                  className="flex items-center justify-between px-3.5 py-2.5 rounded-lg border border-amber-200 bg-amber-50/50 text-xs font-semibold text-amber-950 hover:bg-amber-100/70 cursor-pointer"
                >
                  <span>Schedule setTimeout (Macrotask)</span>
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-semibold text-slate-700 mb-2">
                Sandbox Execution Log
              </div>
              <div className="bg-slate-950 rounded-lg p-3 font-mono text-xs min-h-[120px] max-h-48 overflow-y-auto space-y-1">
                {sbLog.length === 0 ? (
                  <span className="text-slate-500">Add tasks and click Step 1 Tick...</span>
                ) : (
                  sbLog.map((entry, idx) => (
                    <div key={idx} className="text-emerald-300">
                      <span className="text-slate-500 mr-2 tabular-nums">{idx + 1}.</span>
                      {entry}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  );
};
