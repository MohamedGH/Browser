import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, AlertTriangle, Box, Clock3, Layers3, MousePointer2, RefreshCw, ScanLine } from 'lucide-react';

type CapturedNode = {
  id: string;
  selector: string;
  tag: string;
  label: string;
  depth: number;
  x: number;
  y: number;
  width: number;
  height: number;
  display: string;
  position: string;
  transform: string;
  opacity: string;
  zIndex: string;
  willChange: string;
  contain: string;
  layerCandidate: boolean;
  layerReason: string;
};
type CaptureEvent = { type: string; name: string; startTime: number; duration: number; detail: string; value?: number };
type FrameCaptureResult = {
  capturedAt: string;
  durationMs: number;
  viewport: { width: number; height: number; devicePixelRatio: number };
  frameIntervals: number[];
  averageMs: number;
  medianMs: number;
  p95Ms: number;
  maxMs: number;
  estimatedFps: number;
  slowFrames: number;
  estimatedMissedFrames: number;
  longTaskCount: number;
  longTaskTotalMs: number;
  layoutShiftCount: number;
  layoutShiftScore: number;
  events: CaptureEvent[];
  changedElements: string[];
  resizedElements: string[];
  nodes: CapturedNode[];
};

const TARGET_REFRESH_RATES = [60, 120, 144] as const;
const CAPTURE_DURATIONS = [2000, 4000, 6000] as const;

function elementSelector(element: Element): string {
  const tag = element.tagName.toLowerCase();
  const id = element.id ? '#' + element.id : '';
  const classes = Array.from(element.classList).slice(0, 2).map((name) => '.' + name).join('');
  return (tag + id + classes).slice(0, 100);
}

function elementLabel(element: Element): string {
  const aria = element.getAttribute('aria-label') || element.getAttribute('title');
  const text = aria || element.textContent || element.tagName.toLowerCase();
  return text.replace(/\s+/g, ' ').trim().slice(0, 64) || element.tagName.toLowerCase();
}

function inspectableElements(limit = 160): Element[] {
  if (!document.body) return [];
  const result: Element[] = [];
  const elements = Array.from(document.body.querySelectorAll('*'));
  for (const element of elements) {
    if (element.closest('[data-frame-capture-ui]')) continue;
    const rect = element.getBoundingClientRect();
    const style = window.getComputedStyle(element);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) continue;
    if (rect.width <= 0 || rect.height <= 0 || rect.bottom <= 0 || rect.right <= 0 || rect.top >= window.innerHeight || rect.left >= window.innerWidth) continue;
    result.push(element);
    if (result.length >= limit) break;
  }
  return result;
}

function captureDomSnapshot(): { nodes: CapturedNode[]; viewport: { width: number; height: number; devicePixelRatio: number } } {
  const elements = inspectableElements(120);
  const nodes = elements.map((element, index) => {
    const rect = element.getBoundingClientRect();
    const style = window.getComputedStyle(element);
    const reasons: string[] = [];
    if (style.transform !== 'none') reasons.push('transform');
    if (Number(style.opacity) < 1) reasons.push('opacity');
    if (style.willChange !== 'auto') reasons.push('will-change');
    if (style.filter !== 'none') reasons.push('filter');
    if (style.perspective !== 'none') reasons.push('perspective');
    if (style.position === 'fixed') reasons.push('position: fixed');
    if (style.contain.includes('paint')) reasons.push('contain: paint');
    let depth = 0;
    let parent = element.parentElement;
    while (parent && parent !== document.body) {
      depth += 1;
      parent = parent.parentElement;
    }
    return {
      id: 'node-' + index,
      selector: elementSelector(element),
      tag: element.tagName.toLowerCase(),
      label: elementLabel(element),
      depth: Math.min(depth, 7),
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: rect.height,
      display: style.display,
      position: style.position,
      transform: style.transform,
      opacity: style.opacity,
      zIndex: style.zIndex,
      willChange: style.willChange,
      contain: style.contain,
      layerCandidate: reasons.length > 0,
      layerReason: reasons.join(', ')
    } satisfies CapturedNode;
  });
  return {
    nodes,
    viewport: {
      width: window.innerWidth,
      height: window.innerHeight,
      devicePixelRatio: window.devicePixelRatio || 1
    }
  };
}

function percentile(values: number[], fraction: number): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * fraction) - 1))];
}

export const RealFrameCapture: React.FC = () => {
  const [recording, setRecording] = useState(false);
  const [durationMs, setDurationMs] = useState<number>(4000);
  const [targetHz, setTargetHz] = useState<60 | 120 | 144>(60);
  const [result, setResult] = useState<FrameCaptureResult | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const stopRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!recording) return;
    let active = true;
    let lastFrameTime: number | null = null;
    let rafId = 0;
    let timerId = 0;
    const startedAt = performance.now();
    const frameIntervals: number[] = [];
    const events: CaptureEvent[] = [];
    const changedElements = new Map<string, string>();
    const resizedElements = new Map<string, string>();
    const observers: PerformanceObserver[] = [];
    const resizeObserverTargets = inspectableElements(140);
    const initialSizes = new WeakMap<Element, { width: number; height: number; selector: string }>();

    const cleanup = () => {
      active = false;
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      observers.forEach((observer) => observer.disconnect());
      mutationObserver.disconnect();
      resizeObserver?.disconnect();
    };

    const addPerformanceObservers = () => {
      if (typeof PerformanceObserver === 'undefined') {
        setError('PerformanceObserver n’est pas disponible dans ce navigateur.');
        return;
      }
      const supported = (PerformanceObserver as typeof PerformanceObserver & { supportedEntryTypes?: string[] }).supportedEntryTypes || [];
      const types = ['longtask', 'layout-shift', 'paint', 'event', 'largest-contentful-paint'];
      types.forEach((type) => {
        if (!supported.includes(type)) return;
        try {
          const observer = new PerformanceObserver((list) => {
            list.getEntries().forEach((entry) => {
              const extended = entry as PerformanceEntry & { value?: number; hadRecentInput?: boolean };
              if (entry.startTime < startedAt) return;
              let detail = '';
              if (type === 'layout-shift') {
                detail = 'score ' + Number(extended.value || 0).toFixed(4) + (extended.hadRecentInput ? ' · interaction récente' : '');
              } else if (type === 'longtask') {
                detail = 'blocage du thread principal · ' + entry.duration.toFixed(1) + ' ms';
              } else if (type === 'event') {
                detail = 'durée d’interaction · ' + entry.duration.toFixed(1) + ' ms';
              } else {
                detail = 'jalon de performance navigateur';
              }
              events.push({
                type,
                name: entry.name || type,
                startTime: Number(entry.startTime.toFixed(2)),
                duration: Number(entry.duration.toFixed(2)),
                detail,
                value: extended.value
              });
              if (events.length > 120) events.shift();
            });
          });
          observer.observe({ type, buffered: false } as PerformanceObserverInit);
          observers.push(observer);
        } catch {
          // A browser may expose a type but reject observation options for it.
        }
      });
    };

    const mutationObserver = new MutationObserver((records) => {
      records.forEach((record) => {
        const target = record.target instanceof Element ? record.target : record.target.parentElement;
        if (!target || target.closest('[data-frame-capture-ui]')) return;
        const selector = elementSelector(target);
        if (changedElements.size < 80 || changedElements.has(selector)) {
          changedElements.set(selector, record.type + ' · ' + elementLabel(target));
        }
      });
    });

    const resizeObserver = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver((entries) => {
      entries.forEach((entry) => {
        const element = entry.target;
        const initial = initialSizes.get(element);
        if (!initial) return;
        const currentRect = element.getBoundingClientRect();
        const width = currentRect.width;
        const height = currentRect.height;
        if (Math.abs(width - initial.width) > 0.5 || Math.abs(height - initial.height) > 0.5) {
          if (resizedElements.size < 80 || resizedElements.has(initial.selector)) {
            resizedElements.set(initial.selector, initial.selector + ' · ' + initial.width.toFixed(0) + '×' + initial.height.toFixed(0) + ' → ' + width.toFixed(0) + '×' + height.toFixed(0));
          }
        }
      });
    });

    try {
      mutationObserver.observe(document.body, { childList: true, subtree: true, attributes: true, characterData: true });
    } catch {
      setError('Impossible d’observer les mutations DOM de cette page.');
    }
    resizeObserverTargets.forEach((element) => {
      const rect = element.getBoundingClientRect();
      initialSizes.set(element, { width: rect.width, height: rect.height, selector: elementSelector(element) });
      try { resizeObserver?.observe(element); } catch { /* detached node */ }
    });
    setError(null);
    addPerformanceObservers();

    const onFrame = (timestamp: number) => {
      if (!active) return;
      if (lastFrameTime !== null) frameIntervals.push(timestamp - lastFrameTime);
      lastFrameTime = timestamp;
      rafId = window.requestAnimationFrame(onFrame);
    };

    const finish = () => {
      if (!active) return;
      const elapsed = Math.max(1, performance.now() - startedAt);
      const snapshot = captureDomSnapshot();
      const average = frameIntervals.length ? frameIntervals.reduce((sum, value) => sum + value, 0) / frameIntervals.length : 0;
      const median = percentile(frameIntervals, 0.5);
      const p95 = percentile(frameIntervals, 0.95);
      const budget = 1000 / targetHz;
      const slowFrames = frameIntervals.filter((value) => value > budget * 1.5).length;
      const estimatedMissedFrames = frameIntervals.reduce((sum, value) => sum + Math.max(0, Math.round(value / budget) - 1), 0);
      const longTasks = events.filter((event) => event.type === 'longtask');
      const layoutShifts = events.filter((event) => event.type === 'layout-shift' && !event.detail.includes('interaction récente'));
      cleanup();
      setResult({
        capturedAt: new Date().toLocaleString(),
        durationMs: elapsed,
        viewport: snapshot.viewport,
        frameIntervals: [...frameIntervals],
        averageMs: average,
        medianMs: median,
        p95Ms: p95,
        maxMs: frameIntervals.length ? Math.max(...frameIntervals) : 0,
        estimatedFps: median > 0 ? 1000 / median : 0,
        slowFrames,
        estimatedMissedFrames,
        longTaskCount: longTasks.length,
        longTaskTotalMs: longTasks.reduce((sum, event) => sum + event.duration, 0),
        layoutShiftCount: layoutShifts.length,
        layoutShiftScore: layoutShifts.reduce((sum, event) => sum + (event.value || 0), 0),
        events: [...events].sort((a, b) => a.startTime - b.startTime),
        changedElements: Array.from(changedElements.values()),
        resizedElements: Array.from(resizedElements.values()),
        nodes: snapshot.nodes
      });
      setSelectedNodeId(null);
      setRecording(false);
    };

    stopRef.current = finish;
    rafId = window.requestAnimationFrame(onFrame);
    timerId = window.setTimeout(finish, durationMs);
    return () => {
      cleanup();
      stopRef.current = null;
    };
  }, [recording, durationMs, targetHz]);

  const selectedNode = useMemo(
    () => result?.nodes.find((node) => node.id === selectedNodeId) || result?.nodes[0] || null,
    [result, selectedNodeId]
  );
  const targetBudget = 1000 / targetHz;

  const startCapture = () => {
    setError(null);
    setResult(null);
    setSelectedNodeId(null);
    setRecording(true);
  };

  return (
    <section data-frame-capture-ui="true" aria-labelledby="real-frame-heading" className="space-y-5">
      <header className="rounded-2xl border border-slate-200 bg-white p-5 md:p-7 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-700"><span className="h-2 w-2 rounded-full bg-emerald-500" />Mesures dans cette page</div>
            <h2 id="real-frame-heading" className="font-display text-2xl md:text-3xl font-bold text-slate-950 mt-2">Capture réelle du rendu</h2>
            <p className="text-sm text-slate-600 mt-2 leading-relaxed">Échantillonnez la cadence réelle des callbacks requestAnimationFrame, les tâches longues, les Layout Shifts, les mutations DOM et la géométrie des éléments visibles de cette page.</p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <label className="text-[11px] font-semibold text-slate-500">Durée
              <select disabled={recording} value={durationMs} onChange={(event) => setDurationMs(Number(event.target.value))} className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800">
                {CAPTURE_DURATIONS.map((duration) => <option key={duration} value={duration}>{duration / 1000} secondes</option>)}
              </select>
            </label>
            <label className="text-[11px] font-semibold text-slate-500">Écran cible
              <select disabled={recording} value={targetHz} onChange={(event) => setTargetHz(Number(event.target.value) as 60 | 120 | 144)} className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800">
                {TARGET_REFRESH_RATES.map((rate) => <option key={rate} value={rate}>{rate} Hz · {(1000 / rate).toFixed(2)} ms</option>)}
              </select>
            </label>
          </div>
        </div>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <Activity className="h-4 w-4 text-emerald-700" />
            {recording ? <><span className="h-2 w-2 rounded-full bg-rose-500 animate-pulse" /> Capture en cours · vous pouvez interagir avec le reste de la page.</> : 'La capture porte sur l’onglet et le document actuellement ouverts.'}
          </div>
          <button type="button" disabled={recording} onClick={startCapture} className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60">
            <ScanLine className="h-4 w-4" />Capturer pendant {durationMs / 1000} s
          </button>
          {recording && <button type="button" onClick={() => stopRef.current?.()} className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">Terminer maintenant</button>}
        </div>
        {error && <p role="status" className="text-xs text-rose-700">{error}</p>}
      </header>

      {!result && !recording && <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700"><RefreshCw className="h-6 w-6" /></div>
        <h3 className="font-display text-lg font-bold text-slate-900 mt-3">Prêt à mesurer cette page</h3>
        <p className="text-sm text-slate-500 max-w-xl mx-auto mt-2">Lancez la capture, puis faites défiler la page ou utilisez les contrôles de l’application pendant l’enregistrement. La capture se termine automatiquement.</p>
      </div>}

      {recording && <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900"><strong>Échantillonnage actif.</strong> Le navigateur enregistre les intervalles entre callbacks rAF et les événements de performance accessibles. Revenez ici lorsque la capture est terminée.</div>}

      {result && <>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div><p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">Résultat · {result.capturedAt}</p><p className="text-xs text-slate-500 mt-1">Viewport {result.viewport.width} × {result.viewport.height} CSS px · DPR {result.viewport.devicePixelRatio.toFixed(2)} · équivalent physique {Math.round(result.viewport.width * result.viewport.devicePixelRatio)} × {Math.round(result.viewport.height * result.viewport.devicePixelRatio)} px</p></div>
          <button type="button" onClick={startCapture} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"><RefreshCw className="h-3.5 w-3.5" />Nouvelle capture</button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl border border-slate-200 bg-white p-4"><div className="text-[11px] text-slate-500 font-semibold">Cadence médiane rAF</div><div className="font-mono text-2xl font-bold text-slate-900 mt-1">{result.estimatedFps.toFixed(1)} <span className="text-xs">FPS</span></div><div className="text-[10px] text-slate-500 mt-1">{result.medianMs.toFixed(2)} ms par callback</div></div>
          <div className="rounded-xl border border-slate-200 bg-white p-4"><div className="text-[11px] text-slate-500 font-semibold">P95 des intervalles</div><div className="font-mono text-2xl font-bold text-slate-900 mt-1">{result.p95Ms.toFixed(2)} <span className="text-xs">ms</span></div><div className="text-[10px] text-slate-500 mt-1">Maximum {result.maxMs.toFixed(2)} ms</div></div>
          <div className="rounded-xl border border-slate-200 bg-white p-4"><div className="text-[11px] text-slate-500 font-semibold">Tâches longues</div><div className="font-mono text-2xl font-bold text-slate-900 mt-1">{result.longTaskCount}</div><div className="text-[10px] text-slate-500 mt-1">{result.longTaskTotalMs.toFixed(1)} ms cumulées · seuil navigateur ≥ 50 ms</div></div>
          <div className="rounded-xl border border-slate-200 bg-white p-4"><div className="text-[11px] text-slate-500 font-semibold">Layout Shifts</div><div className="font-mono text-2xl font-bold text-slate-900 mt-1">{result.layoutShiftCount}</div><div className="text-[10px] text-slate-500 mt-1">Score cumulé {result.layoutShiftScore.toFixed(4)} · sans input récent</div></div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
          <div className="flex items-center justify-between gap-2"><h3 className="text-sm font-bold text-slate-900">Cadence mesurée par requestAnimationFrame</h3><span className="text-[10px] text-slate-500 font-mono">{result.frameIntervals.length} intervalles</span></div>
          {result.frameIntervals.length > 0 ? <div className="h-28 flex items-end gap-px border-b border-slate-200 overflow-hidden" aria-label="Histogramme des intervalles entre callbacks requestAnimationFrame">
            {result.frameIntervals.slice(-150).map((value, index) => <div key={index} title={value.toFixed(2) + ' ms'} className={'flex-1 min-w-px rounded-t-sm ' + (value > targetBudget * 1.5 ? 'bg-rose-500' : value > targetBudget * 1.15 ? 'bg-amber-400' : 'bg-emerald-500')} style={{ height: Math.max(3, Math.min(100, (value / Math.max(targetBudget * 3, 1)) * 100)) + '%' }} />)}
          </div> : <p className="text-xs text-amber-700">Aucun intervalle rAF exploitable : page en arrière-plan, onglet ralenti ou API indisponible.</p>}
          <div className="flex flex-wrap gap-4 text-[10px] text-slate-500"><span>Cadence cible sélectionnée : {targetHz} Hz ({targetBudget.toFixed(2)} ms)</span><span>{result.slowFrames} intervalle(s) supérieur(s) à 1,5 × budget</span><span>{result.estimatedMissedFrames} frame(s) manquante(s) estimée(s)</span></div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          <section className="xl:col-span-7 rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex items-center justify-between gap-2"><div><h3 className="text-sm font-bold text-slate-900">Géométrie DOM mesurée</h3><p className="text-[10px] text-slate-500 mt-1">Boîtes réelles en coordonnées viewport · sélectionnez un rectangle</p></div><span className="text-[10px] font-mono text-slate-500">{result.nodes.length} nœuds visibles</span></div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 overflow-hidden">
              {result.nodes.length > 0 ? <svg viewBox={'0 0 ' + result.viewport.width + ' ' + result.viewport.height} role="img" aria-label="Carte géométrique des éléments DOM visibles" className="block w-full max-h-[560px]" style={{ aspectRatio: result.viewport.width + ' / ' + result.viewport.height }}>
                <rect x="0" y="0" width={result.viewport.width} height={result.viewport.height} fill="#f8fafc" />
                {result.nodes.map((node) => <rect key={node.id} x={node.x} y={node.y} width={Math.max(1, node.width)} height={Math.max(1, node.height)} fill={selectedNode?.id === node.id ? 'rgba(14,165,233,.20)' : 'rgba(100,116,139,.035)'} stroke={selectedNode?.id === node.id ? '#0284c7' : node.layerCandidate ? '#0d9488' : '#94a3b8'} strokeWidth={selectedNode?.id === node.id ? 2 : 0.7} onClick={() => setSelectedNodeId(node.id)} tabIndex={0} role="button" aria-label={node.selector + ' · ' + Math.round(node.width) + ' par ' + Math.round(node.height)} />)}
              </svg> : <p className="p-5 text-xs text-slate-500">Aucun élément visible n’a pu être inspecté.</p>}
            </div>
            <div className="flex flex-wrap gap-3 text-[10px] text-slate-500"><span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-sky-600"/>Élément sélectionné</span><span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-teal-600"/>Indice de promotion possible</span><span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-slate-400"/>Autre nœud</span></div>
          </section>

          <section className="xl:col-span-5 rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
            <div><h3 className="text-sm font-bold text-slate-900">Inspecteur DOM réel</h3><p className="text-[10px] text-slate-500 mt-1">Éléments visibles au moment de la capture · profondeur d’arbre simplifiée</p></div>
            <div className="max-h-64 overflow-auto rounded-lg border border-slate-200 p-2 space-y-0.5">
              {result.nodes.map((node) => <button key={node.id} type="button" onClick={() => setSelectedNodeId(node.id)} className={'w-full text-left rounded-md px-2 py-1.5 flex items-center gap-2 ' + (selectedNode?.id === node.id ? 'bg-sky-50 text-sky-900' : 'text-slate-600 hover:bg-slate-50')} style={{ paddingLeft: (8 + node.depth * 12) + 'px' }}><span className="font-mono text-[10px] text-slate-400">{node.tag}</span><span className="text-[11px] truncate">{node.selector}</span>{node.layerCandidate && <Layers3 className="h-3 w-3 ml-auto shrink-0 text-teal-600"/>}</button>)}
            </div>
            {selectedNode && <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2">
              <div className="flex justify-between gap-2"><code className="text-xs font-bold text-slate-900 break-all">{selectedNode.selector}</code><span className="text-[10px] text-slate-500">{selectedNode.tag}</span></div>
              <p className="text-[11px] text-slate-600 break-words">{selectedNode.label || 'Sans texte'}</p>
              <div className="grid grid-cols-2 gap-2 text-[10px]"><div><span className="text-slate-400">Position viewport</span><p className="font-mono text-slate-800">{selectedNode.x.toFixed(1)}, {selectedNode.y.toFixed(1)}</p></div><div><span className="text-slate-400">Dimensions CSS</span><p className="font-mono text-slate-800">{selectedNode.width.toFixed(1)} × {selectedNode.height.toFixed(1)}</p></div><div><span className="text-slate-400">Positionnement</span><p className="font-mono text-slate-800">{selectedNode.position}</p></div><div><span className="text-slate-400">Z-index / opacity</span><p className="font-mono text-slate-800">{selectedNode.zIndex} / {selectedNode.opacity}</p></div><div className="col-span-2"><span className="text-slate-400">Transform</span><p className="font-mono text-slate-800 break-all">{selectedNode.transform}</p></div><div className="col-span-2"><span className="text-slate-400">Will-change / contain</span><p className="font-mono text-slate-800">{selectedNode.willChange} / {selectedNode.contain}</p></div></div>
              <div className="text-[10px] rounded-lg border border-teal-200 bg-teal-50 p-2 text-teal-900"><strong>{selectedNode.layerCandidate ? 'Indices de composition détectés' : 'Aucun indice simple de promotion'}</strong><p className="mt-1">{selectedNode.layerReason || 'Aucun indice CSS courant (transform, opacity, filter, will-change, fixed ou contain: paint).' } Ceci ne confirme jamais l’existence d’une couche GPU réelle.</p></div>
            </div>}
          </section>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex items-center gap-2"><MousePointer2 className="h-4 w-4 text-sky-700"/><h3 className="text-sm font-bold text-slate-900">Éléments DOM modifiés pendant la capture</h3></div>
            {result.changedElements.length ? <ul className="space-y-1.5">{result.changedElements.slice(0, 16).map((item, index) => <li key={index} className="text-[11px] text-slate-600 rounded-md bg-slate-50 px-2.5 py-2">{item}</li>)}</ul> : <p className="text-xs text-slate-500">Aucune mutation DOM observée pendant cette fenêtre de mesure.</p>}
            {result.resizedElements.length > 0 && <><div className="border-t border-slate-100 pt-2 text-xs font-bold text-slate-800">Éléments redimensionnés</div><ul className="space-y-1.5">{result.resizedElements.slice(0, 12).map((item, index) => <li key={index} className="text-[11px] text-slate-600 rounded-md bg-slate-50 px-2.5 py-2">{item}</li>)}</ul></>}
          </section>
          <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex items-center gap-2"><Clock3 className="h-4 w-4 text-indigo-700"/><h3 className="text-sm font-bold text-slate-900">Entrées PerformanceObserver</h3></div>
            {result.events.length ? <div className="max-h-72 overflow-auto space-y-1.5">{result.events.slice(0, 40).map((event, index) => <div key={index} className="rounded-md bg-slate-50 px-2.5 py-2"><div className="flex justify-between gap-2"><span className="text-[10px] font-bold text-slate-800">{event.type} · {event.name}</span><span className="font-mono text-[10px] text-slate-500">{event.startTime.toFixed(1)} ms</span></div><p className="text-[10px] text-slate-500 mt-1">{event.detail}</p></div>)}</div> : <p className="text-xs text-slate-500">Aucune entrée PerformanceObserver prise en charge n’a été émise pendant la capture. Les intervalles rAF restent disponibles séparément.</p>}
          </section>
        </div>

        <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-4 space-y-1">
          <div className="flex items-center gap-2 text-sm font-bold text-amber-950"><AlertTriangle className="h-4 w-4"/>Limites des API Web standard</div>
          <p className="text-xs leading-relaxed text-amber-900">La page peut mesurer la cadence des callbacks rAF, certaines tâches longues, les Layout Shifts, les mutations et la géométrie DOM. Elle ne reçoit pas les durées exactes Style/Layout/Paint par frame, les rectangles de damage réellement repeints, ni le layer tree GPU de Chromium. Les rectangles affichés sont les boîtes DOM mesurées ; les éléments modifiés ne sont pas nécessairement repeints. Les indices de couche sont heuristiques. Pour ces données internes exactes, il faudra un adaptateur Chrome DevTools Protocol (CDP), une extension ou un agent local.</p>
        </div>
      </>}
    </section>
  );
};
