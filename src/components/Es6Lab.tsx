import React, { useMemo, useRef, useState } from 'react';
import {
  Search,
  ChevronRight,
  RotateCcw,
  Trash2,
  Play,
  Layers,
  Cpu,
  AlertTriangle
} from 'lucide-react';
import { ES6_CONCEPTS, Es6Category, Es6ConceptEntry } from '../data/es6ConceptsData';
import { scrollToStage } from '../utils/scrollIntoStage';

const CATEGORIES: Es6Category[] = [
  'All',
  'Scope & Syntax',
  'Functions & OOP',
  'Iterables & Async',
  'Collections & Binary',
  'Meta & Modules'
];

export const Es6Lab: React.FC = () => {
  const [category, setCategory] = useState<Es6Category>('All');
  const [query, setQuery] = useState<string>('');
  const [selectedId, setSelectedId] = useState<string>(ES6_CONCEPTS[0].id);
  const detailRef = useRef<HTMLDivElement>(null);

  const handleSelectConcept = (id: string) => {
    setSelectedId(id);
    requestAnimationFrame(() => scrollToStage(detailRef.current));
  };

  // Interactive Playground 1: Proxy & Reflect live tracer
  const [proxyTarget, setProxyTarget] = useState<{ count: number; mode: string }>({
    count: 10,
    mode: 'jit'
  });
  const [proxyLog, setProxyLog] = useState<string[]>([
    'Proxy ready — trigger a read, write, or `in` check to inspect MOP traps.'
  ]);

  // Interactive Playground 2: Custom Iterator & for..of stepper
  const [iterCursor, setIterCursor] = useState<number>(0);
  const [iterResult, setIterResult] = useState<{ value: string; done: boolean }>({
    value: 'not started',
    done: false
  });
  const iterValues = ['"alpha"', '"beta"', '"gamma"'];

  // Interactive Playground 3: Map vs WeakMap Ephemeron GC
  const [keyReachable, setKeyReachable] = useState<boolean>(true);
  const [gcRan, setGcRan] = useState<boolean>(false);

  // Interactive Playground 4: Destructuring & Iterator vs Object Get
  const [destructSample, setDestructSample] = useState<'array' | 'object'>('array');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ES6_CONCEPTS.filter((c) => {
      const catOk = category === 'All' || c.category === category;
      const textOk =
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.summary.toLowerCase().includes(q) ||
        c.internalMechanism.toLowerCase().includes(q);
      return catOk && textOk;
    });
  }, [category, query]);

  const active: Es6ConceptEntry =
    filtered.find((c) => c.id === selectedId) ?? filtered[0] ?? ES6_CONCEPTS[0];

  const triggerProxyOp = (op: 'get' | 'set' | 'has' | 'delete') => {
    if (op === 'get') {
      setProxyLog((l) => [
        `Trap [[Get]]("count", receiver) -> Reflect.get(target, "count") === ${proxyTarget.count}`,
        ...l.slice(0, 4)
      ]);
    } else if (op === 'set') {
      const next = proxyTarget.count + 1;
      setProxyTarget((t) => ({ ...t, count: next }));
      setProxyLog((l) => [
        `Trap [[Set]]("count", ${next}) -> Validated > 0 -> Reflect.set(...) === true`,
        ...l.slice(0, 4)
      ]);
    } else if (op === 'has') {
      setProxyLog((l) => [
        `Trap [[HasProperty]]("mode") -> "mode" in proxy -> Reflect.has(...) === true`,
        ...l.slice(0, 4)
      ]);
    } else {
      setProxyLog((l) => [
        `Trap [[Delete]]("mode") -> Blocked by invariant guard -> returned false`,
        ...l.slice(0, 4)
      ]);
    }
  };

  const stepIterator = () => {
    if (iterCursor < iterValues.length) {
      const val = iterValues[iterCursor];
      setIterResult({ value: val, done: false });
      setIterCursor((c) => c + 1);
    } else {
      setIterResult({ value: 'undefined', done: true });
    }
  };

  const resetIterator = () => {
    setIterCursor(0);
    setIterResult({ value: 'not started', done: false });
  };

  return (
    <div className="space-y-5">
      {/* Search + Category Filter Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search all 14 ES6 concepts (Symbol, Proxy, Map...)"
            className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-sky-600"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => {
                setCategory(cat);
                requestAnimationFrame(() => scrollToStage(detailRef.current));
              }}
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                category === cat
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Main Split: Concept Index (Left 4 cols) + Deep Engine Inspector (Right 8 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left List (Sticky Fixed-Position Section Menu on Desktop) */}
        <aside className="lg:col-span-4 lg:sticky lg:top-20 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
            <span className="text-xs font-bold text-slate-900">
              ECMAScript 2015 (ES6) Syllabus
            </span>
            <span className="font-mono text-[11px] text-slate-500 tabular-nums">
              {filtered.length} / {ES6_CONCEPTS.length}
            </span>
          </div>

          <div className="divide-y divide-slate-100 max-h-[340px] lg:max-h-[calc(100vh-11rem)] overflow-y-auto">
            {filtered.length === 0 ? (
              <div className="p-5 text-xs text-slate-500">
                No ES6 concepts match &ldquo;{query}&rdquo;.
              </div>
            ) : (
              filtered.map((item, idx) => {
                const isSelected = item.id === active.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectConcept(item.id)}
                    className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer flex items-start justify-between gap-2 ${
                      isSelected ? 'bg-sky-50/75' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-[11px] text-slate-500">
                        <span className="font-mono tabular-nums">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{item.category}</span>
                      </div>
                      <div className="font-display text-sm font-bold text-slate-900 mt-0.5 truncate">
                        {item.name}
                      </div>
                      <div className="font-mono text-[11px] text-sky-700 mt-0.5 truncate">
                        {item.internalMechanism}
                      </div>
                    </div>
                    <ChevronRight
                      className={`w-4 h-4 shrink-0 mt-2 ${
                        isSelected ? 'text-sky-600' : 'text-slate-300'
                      }`}
                    />
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Right Detail Stage */}
        <div ref={detailRef} className="lg:col-span-8 space-y-5 scroll-mt-20">
          <div key={active.id} className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            {/* Title & Spec Metadata */}
            <div className="border-b border-slate-100 pb-4">
              <div className="text-xs text-slate-500">
                {active.category} · {active.specSection}
              </div>
              <h2 className="font-display text-2xl font-bold text-slate-900 mt-1">
                {active.name}
              </h2>
              <p className="text-sm text-slate-700 mt-2 leading-relaxed">
                {active.summary}
              </p>
            </div>

            {/* ES5 vs ES6 Comparison */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-slate-500">
                  Pre-ES6 (ES5 Pattern)
                </div>
                <pre className="p-3.5 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 font-mono text-[11px] overflow-x-auto leading-relaxed">
                  <code>{active.beforeEs6}</code>
                </pre>
              </div>
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-sky-800">
                  ES6 (Modern Engine Construct)
                </div>
                <pre className="p-3.5 rounded-lg bg-slate-900 text-emerald-300 font-mono text-[11px] overflow-x-auto leading-relaxed">
                  <code>{active.es6Code}</code>
                </pre>
              </div>
            </div>

            {/* Step-by-Step Internal Spec Execution */}
            <div className="space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                <Layers className="w-4 h-4 text-sky-600" />
                <span>Internal Engine Execution Breakdown</span>
              </div>
              <div className="grid grid-cols-1 gap-2.5">
                {active.steps.map((st) => (
                  <div
                    key={st.phase}
                    className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/70"
                  >
                    <div className="font-mono text-xs font-bold text-slate-900">
                      {st.phase}
                    </div>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      {st.detail}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* Memory & Pitfall Row */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-lg border border-slate-200 bg-white">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 mb-1">
                  <Cpu className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Memory &amp; V8 Performance</span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {active.memoryAndPerf}
                </p>
              </div>
              <div className="p-4 rounded-lg border border-amber-200 bg-amber-50/60">
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-900 mb-1">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                  <span>Watch Out</span>
                </div>
                <p className="text-xs text-amber-950/85 leading-relaxed">
                  {active.pitfall}
                </p>
              </div>
            </div>
          </div>

          {/* Contextual Interactive ES6 Sandbox Widgets */}
          {active.interactiveKind === 'proxy' && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900">
                    Interactive Proxy &amp; Reflect Trap Tracer
                  </h3>
                  <p className="text-xs text-slate-500">
                    Fire operations on the Proxy wrapper to observe live MOP trap forwarding
                  </p>
                </div>
                <div className="font-mono text-xs bg-slate-100 px-3 py-1 rounded border border-slate-200">
                  target = &#123; count: {proxyTarget.count}, mode: &quot;{proxyTarget.mode}&quot; &#125;
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => triggerProxyOp('get')}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-mono text-xs font-semibold hover:bg-slate-800 cursor-pointer"
                >
                  proxy.count ([[Get]])
                </button>
                <button
                  type="button"
                  onClick={() => triggerProxyOp('set')}
                  className="px-3 py-1.5 rounded-lg bg-sky-600 text-white font-mono text-xs font-semibold hover:bg-sky-700 cursor-pointer"
                >
                  proxy.count++ ([[Set]])
                </button>
                <button
                  type="button"
                  onClick={() => triggerProxyOp('has')}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-800 font-mono text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  &quot;mode&quot; in proxy ([[Has]])
                </button>
                <button
                  type="button"
                  onClick={() => triggerProxyOp('delete')}
                  className="px-3 py-1.5 rounded-lg border border-red-200 bg-red-50 text-red-800 font-mono text-xs font-semibold hover:bg-red-100 cursor-pointer"
                >
                  delete proxy.mode (Trap Guard)
                </button>
              </div>

              <div className="bg-slate-950 rounded-lg p-3 font-mono text-[11px] space-y-1 text-emerald-300">
                {proxyLog.map((entry, i) => (
                  <div key={i}>{entry}</div>
                ))}
              </div>
            </div>
          )}

          {active.interactiveKind === 'iterator' && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900">
                    Live Iterator `.next()` Protocol Stepper
                  </h3>
                  <p className="text-xs text-slate-500">
                    Pull values lazily from `[&quot;alpha&quot;, &quot;beta&quot;, &quot;gamma&quot;][Symbol.iterator]()`
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={stepIterator}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Call iterator.next()</span>
                  </button>
                  <button
                    type="button"
                    onClick={resetIterator}
                    className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
                    aria-label="Reset Iterator"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 font-mono text-xs">
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-[11px] text-slate-500">Internal Cursor Index</div>
                  <div className="font-bold text-slate-900 mt-1 tabular-nums">
                    cursor = {iterCursor} / {iterValues.length}
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-slate-900 text-emerald-300">
                  <div className="text-[11px] text-slate-400">Returned IteratorResult</div>
                  <div className="mt-1">
                    &#123; value: {iterResult.value}, done: {String(iterResult.done)} &#125;
                  </div>
                </div>
              </div>
            </div>
          )}

          {active.interactiveKind === 'weakmap' && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900">
                    Map vs WeakMap Ephemeron GC Simulation
                  </h3>
                  <p className="text-xs text-slate-500">
                    Sever the strong reference `userKey = null`, then trigger Garbage Collection
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setKeyReachable((v) => !v);
                      setGcRan(false);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-mono font-semibold cursor-pointer ${
                      keyReachable
                        ? 'bg-emerald-700 text-white'
                        : 'bg-slate-200 text-slate-800'
                    }`}
                  >
                    userKey = {keyReachable ? '{ id: 1 }' : 'null'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setGcRan(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Run Mark-Sweep GC</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 font-mono text-xs">
                <div className="p-4 rounded-lg border border-amber-200 bg-amber-50/40">
                  <div className="font-bold text-amber-950">new Map() (Strong Reference)</div>
                  <div className="text-slate-700 mt-1.5">
                    Entry retained:{' '}
                    <span className="font-bold">
                      YES (map.size === 1)
                    </span>
                  </div>
                  <div className="text-[11px] text-amber-800 mt-1">
                    {!keyReachable && gcRan
                      ? 'Memory Leak: Map still pins { id: 1 } on the Heap!'
                      : 'Strong edge keeps key alive.'}
                  </div>
                </div>

                <div className="p-4 rounded-lg border border-emerald-200 bg-emerald-50/40">
                  <div className="font-bold text-emerald-950">new WeakMap() (Ephemeron)</div>
                  <div className="text-slate-700 mt-1.5">
                    Entry status:{' '}
                    <span className="font-bold">
                      {!keyReachable && gcRan ? 'COLLECTED & FREED' : 'Present while userKey live'}
                    </span>
                  </div>
                  <div className="text-[11px] text-emerald-800 mt-1">
                    {!keyReachable && gcRan
                      ? 'Zero leak: key + metadata reclaimed automatically!'
                      : 'Weak key does not prevent GC.'}
                  </div>
                </div>
              </div>
            </div>
          )}

          {active.interactiveKind === 'destructure' && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-display text-base font-bold text-slate-900">
                  Engine Dispatch: Array Pattern vs Object Pattern
                </h3>
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setDestructSample('array')}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                      destructSample === 'array'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600'
                    }`}
                  >
                    Array [a, ...rest]
                  </button>
                  <button
                    type="button"
                    onClick={() => setDestructSample('object')}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                      destructSample === 'object'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600'
                    }`}
                  >
                    Object &#123; a = 9 &#125;
                  </button>
                </div>
              </div>

              <pre className="p-3.5 rounded-lg bg-slate-900 text-slate-100 font-mono text-[11px] overflow-x-auto leading-relaxed">
                {destructSample === 'array'
                  ? `const [first, ...rest] = new Set([10, 20, 30]);\n// Step 1: iter = set[Symbol.iterator]()\n// Step 2: first = iter.next().value  -> 10\n// Step 3: drain remaining .next()    -> rest = [20, 30]`
                  : `const { port = 3000, host: serverHost } = { port: undefined, host: "localhost" };\n// Step 1: Get("port") === undefined -> fallback 3000 (null would NOT fallback!)\n// Step 2: Get("host") === "localhost" -> bound to local variable serverHost`}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
