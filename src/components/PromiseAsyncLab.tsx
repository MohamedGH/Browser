import React, { useEffect, useMemo, useState } from 'react';
import {
  Play,
  RotateCcw,
  CheckCircle2,
  XCircle,
  Clock,
  ArrowRight,
  Layers,
  AlertTriangle
} from 'lucide-react';

type PromiseStatus = 'pending' | 'fulfilled' | 'rejected';
type CombinatorKind = 'all' | 'allSettled' | 'race' | 'any';
type AsyncPattern = 'sequential' | 'parallel' | 'trycatch';

interface CombinatorInput {
  id: string;
  label: string;
  delayMs: number;
  outcome: 'fulfilled' | 'rejected';
  value: string;
}

export const PromiseAsyncLab: React.FC = () => {
  // 1. Single Promise Internal State Machine
  const [pState, setPState] = useState<PromiseStatus>('pending');
  const [pResult, setPResult] = useState<string>('undefined');
  const [settledLockNote, setSettledLockNote] = useState<string | null>(null);
  const [attachedHandlers, setAttachedHandlers] = useState<
    Array<{ id: string; method: '.then' | '.catch' | '.finally'; status: string }>
  >([
    { id: 'h1', method: '.then', status: 'Queued in [[PromiseFulfillReactions]]' },
    { id: 'h2', method: '.catch', status: 'Queued in [[PromiseRejectReactions]]' }
  ]);

  // 2. Combinator Race Lab
  const [combinator, setCombinator] = useState<CombinatorKind>('all');
  const [inputs, setInputs] = useState<CombinatorInput[]>([
    { id: 'p1', label: 'p1 (User API)', delayMs: 250, outcome: 'fulfilled', value: '{ id: 7 }' },
    { id: 'p2', label: 'p2 (Orders API)', delayMs: 450, outcome: 'rejected', value: 'Error("503")' },
    { id: 'p3', label: 'p3 (Prefs API)', delayMs: 650, outcome: 'fulfilled', value: '{ theme: "light" }' }
  ]);
  const [raceElapsed, setRaceElapsed] = useState<number>(700);
  const [raceRunning, setRaceRunning] = useState<boolean>(false);

  // 3. async/await Coroutine & Waterfall Lab
  const [asyncPattern, setAsyncPattern] = useState<AsyncPattern>('sequential');
  const [coroutineStep, setCoroutineStep] = useState<number>(0);

  useEffect(() => {
    if (!raceRunning) return;
    if (raceElapsed >= 700) {
      setRaceRunning(false);
      return;
    }
    const id = window.setTimeout(() => {
      setRaceElapsed((e) => Math.min(700, e + 25));
    }, 35);
    return () => window.clearTimeout(id);
  }, [raceRunning, raceElapsed]);

  const triggerSettle = (nextState: 'fulfilled' | 'rejected', val: string) => {
    if (pState !== 'pending') {
      setSettledLockNote(
        `Ignored ${nextState === 'fulfilled' ? 'resolve' : 'reject'}(${val}): A Promise can only settle ONCE. [[PromiseState]] is permanently "${pState}".`
      );
      return;
    }
    setSettledLockNote(null);
    setPState(nextState);
    setPResult(val);
    setAttachedHandlers((prev) =>
      prev.map((h) => {
        if (h.method === '.finally') {
          return { ...h, status: 'Scheduled on Microtask Queue (runs regardless)' };
        }
        if (nextState === 'fulfilled' && h.method === '.then') {
          return { ...h, status: `Moved to Microtask Queue with (${val})` };
        }
        if (nextState === 'rejected' && h.method === '.catch') {
          return { ...h, status: `Moved to Microtask Queue with (${val})` };
        }
        return { ...h, status: `Skipped (forwarded downstream)` };
      })
    );
  };

  const resetPromiseMachine = () => {
    setPState('pending');
    setPResult('undefined');
    setSettledLockNote(null);
    setAttachedHandlers([
      { id: 'h1', method: '.then', status: 'Queued in [[PromiseFulfillReactions]]' },
      { id: 'h2', method: '.catch', status: 'Queued in [[PromiseRejectReactions]]' }
    ]);
  };

  const addHandler = (method: '.then' | '.catch' | '.finally') => {
    const id = Math.random().toString(36).slice(2, 6);
    let status = 'Queued in reaction list';
    if (pState === 'fulfilled') {
      status =
        method === '.catch'
          ? 'Already fulfilled -> bypasses to next promise'
          : `Already fulfilled -> immediately enqueues Microtask(${pResult})`;
    } else if (pState === 'rejected') {
      status =
        method === '.then'
          ? 'Already rejected -> bypasses to next promise'
          : `Already rejected -> immediately enqueues Microtask(${pResult})`;
    }
    setAttachedHandlers((prev) => [...prev, { id, method, status }]);
  };

  // Combinator outcome evaluation
  const combinatorResult = useMemo(() => {
    const sorted = [...inputs].sort((a, b) => a.delayMs - b.delayMs);
    if (combinator === 'all') {
      const firstReject = sorted.find((p) => p.outcome === 'rejected');
      if (firstReject) {
        return {
          settleAtMs: firstReject.delayMs,
          state: 'rejected' as const,
          summary: `Short-circuited & rejected at ${firstReject.delayMs}ms because ${firstReject.label} rejected with ${firstReject.value}.`
        };
      }
      const last = sorted[sorted.length - 1];
      return {
        settleAtMs: last.delayMs,
        state: 'fulfilled' as const,
        summary: `Fulfilled at ${last.delayMs}ms with [${inputs.map((i) => i.value).join(', ')}].`
      };
    }

    if (combinator === 'allSettled') {
      const last = sorted[sorted.length - 1];
      return {
        settleAtMs: last.delayMs,
        state: 'fulfilled' as const,
        summary: `Always fulfills at ${last.delayMs}ms once every Promise finishes, returning { status, value/reason } objects.`
      };
    }

    if (combinator === 'race') {
      const first = sorted[0];
      return {
        settleAtMs: first.delayMs,
        state: first.outcome,
        summary: `Settled at ${first.delayMs}ms matching the fastest Promise (${first.label} -> ${first.outcome}).`
      };
    }

    // Promise.any
    const firstFulfill = sorted.find((p) => p.outcome === 'fulfilled');
    if (firstFulfill) {
      return {
        settleAtMs: firstFulfill.delayMs,
        state: 'fulfilled' as const,
        summary: `Fulfilled at ${firstFulfill.delayMs}ms with first success (${firstFulfill.label} = ${firstFulfill.value}); ignored earlier rejections.`
      };
    }
    const last = sorted[sorted.length - 1];
    return {
      settleAtMs: last.delayMs,
      state: 'rejected' as const,
      summary: `Rejected at ${last.delayMs}ms with AggregateError (all input Promises rejected).`
    };
  }, [combinator, inputs]);

  const toggleInputOutcome = (id: string) => {
    setInputs((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              outcome: item.outcome === 'fulfilled' ? 'rejected' : 'fulfilled',
              value:
                item.outcome === 'fulfilled'
                  ? 'Error("Fail")'
                  : item.id === 'p2'
                  ? '{ orders: 4 }'
                  : '{ ok: true }'
            }
          : item
      )
    );
  };

  const updateInputDelay = (id: string, delayMs: number) => {
    setInputs((prev) =>
      prev.map((item) => (item.id === id ? { ...item, delayMs } : item))
    );
  };

  const coroutineFlows: Record<
    AsyncPattern,
    {
      title: string;
      totalMs: string;
      code: string[];
      steps: { label: string; frameState: string; detail: string }[];
    }
  > = {
    sequential: {
      title: 'Sequential await (Waterfall: 300ms + 400ms = 700ms)',
      totalMs: '700 ms',
      code: [
        'async function loadPage() {',
        '  const user = await fetchUser();     // 300ms',
        '  const posts = await fetchPosts();   // waits for user!',
        '  return { user, posts };',
        '}'
      ],
      steps: [
        {
          label: '1. Call loadPage()',
          frameState: 'On Call Stack (Sync)',
          detail: 'Runs synchronously until `await fetchUser()`. Returns a pending Promise immediately to the caller.'
        },
        {
          label: '2. Suspend at First await',
          frameState: 'Saved to Heap (AsyncFunctionContext)',
          detail: 'fetchUser() starts (300ms). loadPage() pops off the Call Stack and saves local variables + PC on the Heap.'
        },
        {
          label: '3. Resume via Microtask -> Second await',
          frameState: 'Restored -> Suspended Again',
          detail: 'After 300ms, Microtask restores loadPage(). Only NOW does fetchPosts() begin (another 400ms wait).'
        },
        {
          label: '4. Final Return Settles Outer Promise',
          frameState: 'Frame Destroyed · Promise Fulfilled',
          detail: 'At 700ms total, returning `{ user, posts }` resolves the Promise returned by loadPage().'
        }
      ]
    },
    parallel: {
      title: 'Concurrent await with Promise.all (max(300ms, 400ms) = 400ms)',
      totalMs: '400 ms',
      code: [
        'async function loadPageFast() {',
        '  const [user, posts] = await Promise.all([',
        '    fetchUser(),   // started immediately at t=0ms',
        '    fetchPosts()   // started immediately at t=0ms',
        '  ]);',
        '  return { user, posts };',
        '}'
      ],
      steps: [
        {
          label: '1. Start Both Requests Before await',
          frameState: 'On Call Stack (Sync)',
          detail: 'fetchUser() and fetchPosts() are both invoked synchronously before `await` suspends loadPageFast().'
        },
        {
          label: '2. Single Heap Suspension',
          frameState: 'Saved to Heap (Awaiting Promise.all)',
          detail: 'loadPageFast() suspends once while both network operations overlap in the Host environment.'
        },
        {
          label: '3. Microtask Resumes at 400ms',
          frameState: 'Restored on Call Stack',
          detail: 'As soon as the slower request (400ms) settles, Promise.all fulfills and schedules a single continuation Microtask.'
        },
        {
          label: '4. 43% Latency Saved',
          frameState: 'Frame Destroyed · Promise Fulfilled',
          detail: 'Total wait is 400ms instead of 700ms with identical destructured `{ user, posts }` ergonomics.'
        }
      ]
    },
    trycatch: {
      title: 'try / catch Error Conversion Inside async Functions',
      totalMs: 'Safe Capture',
      code: [
        'async function saveOrder() {',
        '  try {',
        '    await submitPayment(); // rejects with Error("Declined")',
        '  } catch (err) {',
        '    return { ok: false, reason: err.message };',
        '  }',
        '}'
      ],
      steps: [
        {
          label: '1. Enter try Block & Suspend',
          frameState: 'Suspended at await submitPayment()',
          detail: 'saveOrder() pauses on the Heap inside the `try` bytecode range.'
        },
        {
          label: '2. Awaited Promise Rejects',
          frameState: 'Reject Reaction Queued as Microtask',
          detail: 'When submitPayment() rejects, it triggers the internal AwaitRejected handler rather than the fulfill handler.'
        },
        {
          label: '3. Engine Injects Throw Completion',
          frameState: 'Resumed with Throw into try/catch',
          detail: 'When the Microtask restores saveOrder() onto the Call Stack, V8 throws `Error("Declined")` at the suspended await PC, jumping straight into `catch (err)`!'
        },
        {
          label: '4. Normal Return From catch Fulfills Outer Promise',
          frameState: 'saveOrder() Promise Fulfilled',
          detail: 'Because `catch` handles the error and returns `{ ok: false }`, saveOrder() resolves cleanly instead of rejecting.'
        }
      ]
    }
  };

  const activeAsyncFlow = coroutineFlows[asyncPattern];
  const activeCoroutineStep =
    activeAsyncFlow.steps[Math.min(coroutineStep, activeAsyncFlow.steps.length - 1)];

  return (
    <div className="space-y-6">
      {/* Top Row: Promise State Machine + Combinator Lab */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* 1. Promise Internal State Machine */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div>
            <div className="text-xs font-medium text-indigo-700">
              ECMA-262 Promise Record
            </div>
            <h2 className="font-display text-lg font-bold text-slate-900 mt-0.5">
              Promise Lifecycle &amp; Immutability
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Settle the Promise, try settling it a second time, and attach `.then`/`.catch`/`.finally` handlers to inspect reaction routing.
            </p>
          </div>

          {/* Internal Slots Box */}
          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 font-mono text-xs space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-slate-600">[[PromiseState]]:</span>
              <span
                className={`font-bold uppercase ${
                  pState === 'fulfilled'
                    ? 'text-emerald-700'
                    : pState === 'rejected'
                    ? 'text-red-600'
                    : 'text-amber-700'
                }`}
              >
                &quot;{pState}&quot;
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600">[[PromiseResult]]:</span>
              <span className="font-semibold text-slate-900">{pResult}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600">[[PromiseIsHandled]]:</span>
              <span className="text-slate-900">
                {attachedHandlers.some((h) => h.method === '.catch') ? 'true' : 'false'}
              </span>
            </div>
          </div>

          {/* Settle Actions */}
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => triggerSettle('fulfilled', '{ id: 42 }')}
              className="py-2 px-2.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 cursor-pointer"
            >
              resolve(&#123;id:42&#125;)
            </button>
            <button
              type="button"
              onClick={() => triggerSettle('rejected', 'Error("401")')}
              className="py-2 px-2.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 cursor-pointer"
            >
              reject(&quot;401&quot;)
            </button>
            <button
              type="button"
              onClick={resetPromiseMachine}
              className="inline-flex items-center justify-center gap-1 py-2 px-2.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </div>

          {settledLockNote && (
            <div className="flex items-start gap-2 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-950">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>{settledLockNote}</span>
            </div>
          )}

          {/* Attach Handlers */}
          <div className="space-y-2 pt-2 border-t border-slate-100">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700">
                Attached Reaction Handlers
              </span>
              <div className="flex items-center gap-1">
                {(['.then', '.catch', '.finally'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => addHandler(m)}
                    className="px-2 py-1 text-[11px] font-mono font-semibold rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 cursor-pointer"
                  >
                    +{m}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5 max-h-40 overflow-y-auto">
              {attachedHandlers.map((h) => (
                <div
                  key={h.id}
                  className="px-3 py-2 rounded-lg border border-slate-200 bg-white font-mono text-[11px] flex items-center justify-between gap-2"
                >
                  <span className="font-semibold text-indigo-700 shrink-0">{h.method}()</span>
                  <span className="text-slate-600 text-right">{h.status}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* 2. Promise Combinators Race Lab */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <div className="text-xs font-medium text-sky-700">
                Combinator State Machines
              </div>
              <h2 className="font-display text-lg font-bold text-slate-900 mt-0.5">
                Promise.all · allSettled · race · any
              </h2>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start overflow-x-auto">
              {(['all', 'allSettled', 'race', 'any'] as CombinatorKind[]).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCombinator(c)}
                  className={`px-2.5 py-1 text-xs font-mono font-semibold rounded-md cursor-pointer whitespace-nowrap ${
                    combinator === c
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  .{c}
                </button>
              ))}
            </div>
          </div>

          {/* Interactive Inputs + Timeline Bars */}
          <div className="space-y-4">
            {inputs.map((item) => {
              const settledNow = raceElapsed >= item.delayMs;
              return (
                <div
                  key={item.id}
                  className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/70 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-slate-900">
                        {item.label}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                        {item.delayMs}ms
                      </span>
                    </div>

                    <div className="flex items-center gap-3">
                      <input
                        type="range"
                        min={100}
                        max={650}
                        step={50}
                        value={item.delayMs}
                        onChange={(e) => updateInputDelay(item.id, Number(e.target.value))}
                        aria-label={`${item.label} latency`}
                        className="w-24 accent-slate-900 cursor-pointer"
                      />
                      <button
                        type="button"
                        onClick={() => toggleInputOutcome(item.id)}
                        className={`px-2.5 py-1 rounded text-[11px] font-mono font-semibold cursor-pointer ${
                          item.outcome === 'fulfilled'
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                            : 'bg-red-100 text-red-800 border border-red-200'
                        }`}
                      >
                        {item.outcome === 'fulfilled' ? 'Fulfill' : 'Reject'}
                      </button>
                    </div>
                  </div>

                  {/* Timeline Progress Track */}
                  <div className="h-3 bg-white border border-slate-200 rounded-full overflow-hidden relative">
                    <div
                      className={`h-full transition-all duration-75 ${
                        settledNow
                          ? item.outcome === 'fulfilled'
                            ? 'bg-emerald-500'
                            : 'bg-red-500'
                          : 'bg-sky-500'
                      }`}
                      style={{
                        width: `${(Math.min(raceElapsed, item.delayMs) / 700) * 100}%`
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                setRaceElapsed(0);
                setRaceRunning(true);
              }}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer shrink-0"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Replay Combinator Race (0 -&gt; 700ms)</span>
            </button>

            <div className="font-mono text-xs text-slate-600 tabular-nums">
              Clock: <strong className="text-slate-900">{raceElapsed} ms</strong>
            </div>
          </div>

          {/* Combinator Result Box */}
          <div
            className={`p-4 rounded-xl border ${
              combinatorResult.state === 'fulfilled'
                ? 'bg-emerald-50/60 border-emerald-200'
                : 'bg-red-50/60 border-red-200'
            }`}
          >
            <div className="flex items-center gap-2 text-xs font-bold">
              {combinatorResult.state === 'fulfilled' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-700" />
              ) : (
                <XCircle className="w-4 h-4 text-red-600" />
              )}
              <span className="text-slate-900 font-mono">
                Promise.{combinator} -&gt; {combinatorResult.state.toUpperCase()} @{' '}
                {combinatorResult.settleAtMs}ms
              </span>
            </div>
            <p className="text-xs text-slate-700 mt-1.5 leading-relaxed">
              {combinatorResult.summary}
            </p>
          </div>
        </div>
      </div>

      {/* Bottom Row: async / await Coroutine Suspension & Waterfall Lab */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <div className="text-xs font-medium text-indigo-700">
              Syntactic Sugar Over Promises + Generators
            </div>
            <h2 className="font-display text-lg font-bold text-slate-900 mt-0.5">
              How async / await Suspends Frames &amp; Handles Parallelism
            </h2>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start overflow-x-auto">
            {(
              [
                { id: 'sequential', label: 'Sequential await' },
                { id: 'parallel', label: 'Parallel Promise.all' },
                { id: 'trycatch', label: 'try / catch Rejection' }
              ] as const
            ).map((pat) => (
              <button
                key={pat.id}
                type="button"
                onClick={() => {
                  setAsyncPattern(pat.id);
                  setCoroutineStep(0);
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${
                  asyncPattern === pat.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {pat.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Code + Waterfall */}
          <div className="lg:col-span-6 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900">
                {activeAsyncFlow.title}
              </span>
              <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-indigo-700 tabular-nums">
                <Clock className="w-3.5 h-3.5" />
                <span>{activeAsyncFlow.totalMs}</span>
              </span>
            </div>

            <pre className="p-4 rounded-xl bg-slate-900 text-slate-100 font-mono text-xs overflow-x-auto leading-relaxed">
              <code>{activeAsyncFlow.code.join('\n')}</code>
            </pre>

            {/* Waterfall Comparison Bars */}
            {asyncPattern !== 'trycatch' && (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                <div className="text-xs font-semibold text-slate-700">
                  Network Execution Waterfall
                </div>
                <div className="grid grid-cols-12 items-center gap-2 font-mono text-[11px]">
                  <span className="col-span-3 text-slate-600">fetchUser()</span>
                  <div className="col-span-9 h-5 bg-white border border-slate-200 rounded flex overflow-hidden">
                    <div className="w-[43%] bg-sky-600 text-white flex items-center justify-center">
                      300ms
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-12 items-center gap-2 font-mono text-[11px]">
                  <span className="col-span-3 text-slate-600">fetchPosts()</span>
                  <div className="col-span-9 h-5 bg-white border border-slate-200 rounded flex overflow-hidden">
                    {asyncPattern === 'sequential' && <div className="w-[43%]" />}
                    <div className="w-[57%] bg-indigo-600 text-white flex items-center justify-center">
                      400ms
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Coroutine Stepper */}
          <div className="lg:col-span-6 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                <Layers className="w-4 h-4 text-indigo-600" />
                <span>AsyncFunction Coroutine Stepper</span>
              </div>
              <div className="flex items-center gap-1.5">
                {activeAsyncFlow.steps.map((s, idx) => (
                  <button
                    key={s.label}
                    type="button"
                    onClick={() => setCoroutineStep(idx)}
                    className={`w-7 h-7 rounded-md font-mono text-xs font-semibold cursor-pointer ${
                      coroutineStep === idx
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {idx + 1}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-5 rounded-xl border border-indigo-200 bg-indigo-50/35 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-slate-900">
                  {activeCoroutineStep.label}
                </span>
                <span className="font-mono text-[11px] font-semibold text-indigo-800">
                  {activeCoroutineStep.frameState}
                </span>
              </div>
              <p className="text-xs text-slate-700 leading-relaxed">
                {activeCoroutineStep.detail}
              </p>

              <div className="pt-2 flex items-center justify-between border-t border-indigo-200/60">
                <span className="font-mono text-[11px] text-slate-500">
                  Stack -&gt; Heap Snapshot -&gt; Microtask Queue -&gt; Stack
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setCoroutineStep((s) => (s + 1) % activeAsyncFlow.steps.length)
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
                >
                  <span>Next Step</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
