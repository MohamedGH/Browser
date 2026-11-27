import React, { useEffect, useRef, useState } from 'react';
import { Cpu, ArrowRightLeft, Lock, Zap, AlertCircle } from 'lucide-react';

type TransferMode = 'clone' | 'transferable' | 'shared';
type WorkerKind = 'dedicated' | 'shared' | 'service';

export const WebWorkerLab: React.FC = () => {
  const [transferMode, setTransferMode] = useState<TransferMode>('clone');
  const [workerKind, setWorkerKind] = useState<WorkerKind>('dedicated');
  const [fpsAngle, setFpsAngle] = useState<number>(0);
  const [mainBlockedMs, setMainBlockedMs] = useState<number | null>(null);
  const [workerDurationMs, setWorkerDurationMs] = useState<number | null>(null);
  const [workerBusy, setWorkerBusy] = useState<boolean>(false);

  // Transferable / Shared state simulation
  const [mainByteLen, setMainByteLen] = useState<number>(16777216); // 16 MB
  const [workerByteLen, setWorkerByteLen] = useState<number>(0);
  const [sharedCounter, setSharedCounter] = useState<number>(0);
  const [useAtomics, setUseAtomics] = useState<boolean>(true);
  const [raceDetected, setRaceDetected] = useState<boolean>(false);

  const rafRef = useRef<number | null>(null);

  // Live 60fps UI responsiveness gauge: freezes visibly when Main Thread blocks!
  useEffect(() => {
    let last = performance.now();
    const tick = (now: number) => {
      const dt = now - last;
      last = now;
      setFpsAngle((a) => (a + dt * 0.18) % 360);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const runHeavyOnMainThread = () => {
    const start = performance.now();
    // Genuine synchronous CPU-bound prime sieve (~550ms) to demonstrate real UI thread blocking
    let count = 0;
    for (let n = 2; n < 380000; n++) {
      let prime = true;
      for (let d = 2; d * d <= n; d++) {
        if (n % d === 0) {
          prime = false;
          break;
        }
      }
      if (prime) count++;
    }
    const elapsed = Math.round(performance.now() - start);
    setMainBlockedMs(elapsed);
    void count;
  };

  const runHeavyInRealWorker = () => {
    setWorkerBusy(true);
    const workerCode = `
      self.onmessage = function() {
        const start = performance.now();
        let count = 0;
        for (let n = 2; n < 380000; n++) {
          let prime = true;
          for (let d = 2; d * d <= n; d++) {
            if (n % d === 0) { prime = false; break; }
          }
          if (prime) count++;
        }
        self.postMessage({ elapsed: Math.round(performance.now() - start), count });
      };
    `;
    const blob = new Blob([workerCode], { type: 'application/javascript' });
    const url = URL.createObjectURL(blob);
    const worker = new Worker(url);
    worker.onmessage = (e) => {
      setWorkerDurationMs(e.data.elapsed);
      setWorkerBusy(false);
      worker.terminate();
      URL.revokeObjectURL(url);
    };
    worker.postMessage('start');
  };

  const simulatePostMessage = () => {
    if (transferMode === 'clone') {
      setMainByteLen(16777216);
      setWorkerByteLen(16777216);
      setRaceDetected(false);
    } else if (transferMode === 'transferable') {
      // Zero-copy transfer detaches source ArrayBuffer!
      setMainByteLen((prev) => (prev > 0 ? 0 : 16777216));
      setWorkerByteLen((prev) => (prev === 0 ? 16777216 : 0));
      setRaceDetected(false);
    } else {
      // SharedArrayBuffer increment simulation
      if (useAtomics) {
        setSharedCounter((c) => c + 2);
        setRaceDetected(false);
      } else {
        // Non-atomic read-modify-write loses an update
        setSharedCounter((c) => c + 1);
        setRaceDetected(true);
      }
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500">
            OS Threads · Structured Clone · Transferable Ownership · SharedArrayBuffer &amp; Atomics
          </p>
          <h1 className="font-display text-2xl md:text-3xl font-bold text-slate-900 mt-1 text-balance">
            Web Workers, True Parallelism &amp; Memory Handoff
          </h1>
        </div>
      </div>

      {/* Section 1: Live 60fps UI Thread vs Real Web Worker */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                Live Main Thread Responsiveness Test
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Watch the 60fps spinner while computing primes up to 380,000 on the Main Thread vs an OS Web Worker thread.
              </p>
            </div>
            {/* Live rAF spinner */}
            <div className="flex items-center gap-3 shrink-0">
              <svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true">
                <circle
                  cx="22"
                  cy="22"
                  r="18"
                  fill="none"
                  stroke="#e2e8f0"
                  strokeWidth="4"
                />
                <g transform={`rotate(${fpsAngle} 22 22)`}>
                  <path
                    d="M22 4 A18 18 0 0 1 40 22"
                    fill="none"
                    stroke="#0284c7"
                    strokeWidth="4"
                    strokeLinecap="round"
                  />
                </g>
              </svg>
              <span className="font-mono text-xs text-slate-600">rAF 60fps Gauge</span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-3">
              <div className="text-xs font-bold text-slate-900">
                Main Thread (Blocks Event Loop)
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Synchronous loops starve rAF, input clicks, and CSS layout on the UI thread until completion.
              </p>
              <button
                type="button"
                onClick={runHeavyOnMainThread}
                className="w-full py-2 px-3 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 cursor-pointer"
              >
                Run Primes on Main Thread
              </button>
              {mainBlockedMs !== null && (
                <div className="font-mono text-xs text-red-700 tabular-nums">
                  Main thread frozen for {mainBlockedMs} ms
                </div>
              )}
            </div>

            <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/40 space-y-3">
              <div className="text-xs font-bold text-emerald-950">
                Dedicated Web Worker (Real OS Thread)
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Spawns a separate V8 Isolate &amp; Event Loop on an OS thread. Zero DOM access; spinner stays silky smooth.
              </p>
              <button
                type="button"
                disabled={workerBusy}
                onClick={runHeavyInRealWorker}
                className="w-full py-2 px-3 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
              >
                {workerBusy ? 'Worker Computing...' : 'Offload to Real Web Worker'}
              </button>
              {workerDurationMs !== null && (
                <div className="font-mono text-xs text-emerald-800 tabular-nums">
                  Completed off-thread in {workerDurationMs} ms (0ms UI freeze)
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Section 2: Memory Passing Mechanisms */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              Cross-Thread Memory Strategies
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Workers do not share JS objects directly. Choose how bytes cross thread boundaries:
            </p>
          </div>

          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'clone', label: 'Clone' },
                { id: 'transferable', label: 'Transfer' },
                { id: 'shared', label: 'Shared SAB' }
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setTransferMode(m.id);
                  setMainByteLen(16777216);
                  setWorkerByteLen(0);
                  setRaceDetected(false);
                }}
                className={`py-1.5 px-2 text-xs font-semibold rounded-md cursor-pointer ${
                  transferMode === m.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {transferMode !== 'shared' ? (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3 font-mono text-xs">
                <div className="p-3 rounded-lg border border-slate-200 bg-slate-50">
                  <div className="text-[11px] text-slate-500">Main Heap Buffer</div>
                  <div className="font-bold text-slate-900 mt-1 tabular-nums">
                    {(mainByteLen / (1024 * 1024)).toFixed(0)} MB
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {mainByteLen === 0 ? 'Detached (Neutered)' : 'Owned'}
                  </div>
                </div>
                <div className="p-3 rounded-lg border border-slate-200 bg-slate-50">
                  <div className="text-[11px] text-slate-500">Worker Heap Buffer</div>
                  <div className="font-bold text-slate-900 mt-1 tabular-nums">
                    {(workerByteLen / (1024 * 1024)).toFixed(0)} MB
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {workerByteLen > 0 ? 'Owned' : 'Empty'}
                  </div>
                </div>
              </div>

              <pre className="p-3 rounded-lg bg-slate-900 text-slate-100 font-mono text-[11px] overflow-x-auto">
                {transferMode === 'clone'
                  ? `worker.postMessage(buffer); // Structured Clone\n// Deep copies 16 MB (~8-20ms serialization)`
                  : `worker.postMessage(buffer, [buffer]); // Transferable\n// O(1) pointer move (~0.02ms); main buffer.byteLength === 0`}
              </pre>

              <button
                type="button"
                onClick={simulatePostMessage}
                className="w-full inline-flex items-center justify-center gap-2 py-2 px-4 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
              >
                <ArrowRightLeft className="w-3.5 h-3.5" />
                <span>
                  {transferMode === 'clone'
                    ? 'Simulate Structured Clone'
                    : 'Transfer ArrayBuffer Ownership'}
                </span>
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="p-3.5 rounded-lg border border-indigo-200 bg-indigo-50/40 flex items-center justify-between">
                <div>
                  <div className="text-xs font-semibold text-indigo-950">
                    SharedArrayBuffer[0]
                  </div>
                  <div className="text-[11px] text-slate-600">
                    Requires COOP + COEP cross-origin isolation headers
                  </div>
                </div>
                <div className="font-mono text-2xl font-bold text-indigo-700 tabular-nums">
                  {sharedCounter}
                </div>
              </div>

              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700">Synchronization Mode</span>
                <button
                  type="button"
                  onClick={() => {
                    setUseAtomics((v) => !v);
                    setRaceDetected(false);
                  }}
                  className={`px-2.5 py-1 rounded font-mono text-xs font-semibold cursor-pointer ${
                    useAtomics
                      ? 'bg-emerald-700 text-white'
                      : 'bg-amber-600 text-white'
                  }`}
                >
                  {useAtomics ? 'Atomics.add (+2 safe)' : 'sab[0]++ (Data Race!)'}
                </button>
              </div>

              {raceDetected && (
                <div className="flex items-center gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>
                    Lost write! Main &amp; Worker both read the same value before writing (+1 instead of +2).
                  </span>
                </div>
              )}

              <button
                type="button"
                onClick={simulatePostMessage}
                className="w-full inline-flex items-center justify-center gap-2 py-2 px-4 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Simulate Concurrent Increment (Main + Worker)</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Section 3: Worker Types Comparison */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="font-display text-lg font-bold text-slate-900">
            Browser Worker Taxonomy
          </h2>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
            {(
              [
                { id: 'dedicated', label: 'Dedicated Worker' },
                { id: 'shared', label: 'Shared Worker' },
                { id: 'service', label: 'Service Worker' }
              ] as const
            ).map((wk) => (
              <button
                key={wk.id}
                type="button"
                onClick={() => setWorkerKind(wk.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${
                  workerKind === wk.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {wk.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-4 rounded-lg border border-slate-200 bg-slate-50">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
              <Cpu className="w-4 h-4 text-sky-600" />
              <span>Scope &amp; Lifetime</span>
            </div>
            <p className="text-xs text-slate-600 mt-2 leading-relaxed">
              {workerKind === 'dedicated' &&
                'Bound 1:1 to the spawning tab/window. Terminates immediately when the tab closes.'}
              {workerKind === 'shared' &&
                'Shared across multiple tabs, iframes, or windows of the same origin via MessagePort.'}
              {workerKind === 'service' &&
                'Origin-wide programmable network proxy; wakes on fetch/push events even when all tabs are closed.'}
            </p>
          </div>
          <div className="p-4 rounded-lg border border-slate-200 bg-slate-50">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
              <ArrowRightLeft className="w-4 h-4 text-indigo-600" />
              <span>Communication Channel</span>
            </div>
            <p className="text-xs text-slate-600 mt-2 leading-relaxed">
              {workerKind === 'dedicated' &&
                'Direct `worker.postMessage()` & `onmessage` channel (plus BroadcastChannel).'}
              {workerKind === 'shared' &&
                'Connects via `worker.port.start()` and `worker.port.postMessage()` inside `onconnect`.'}
              {workerKind === 'service' &&
                'Intercepts `fetch` events (`event.respondWith`) + Cache Storage API + `Clients.matchAll()`.'}
            </p>
          </div>
          <div className="p-4 rounded-lg border border-slate-200 bg-slate-50">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
              <Zap className="w-4 h-4 text-emerald-600" />
              <span>Primary Engineering Use Case</span>
            </div>
            <p className="text-xs text-slate-600 mt-2 leading-relaxed">
              {workerKind === 'dedicated' &&
                'Image/video encoding, WASM physics, syntax parsing, crypto, large dataset indexing.'}
              {workerKind === 'shared' &&
                'Coordinating a single WebSocket or IndexedDB lock across multiple open browser tabs.'}
              {workerKind === 'service' &&
                'Offline-first PWA caching, background sync, push notifications, request rewriting.'}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
