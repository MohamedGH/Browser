import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowRight, Braces, Bug, CheckCircle2, Play, Trash2 } from 'lucide-react';

export type FunctionCallStatus = 'running' | 'returned' | 'rejected' | 'threw';
export type FunctionCallRecord = {
  id: number;
  parentId: number | null;
  depth: number;
  name: string;
  startedAt: number;
  durationMs: number | null;
  args: string[];
  result?: string;
  error?: string;
  status: FunctionCallStatus;
};
type CallListener = (calls: FunctionCallRecord[]) => void;
export type RuntimeAtlasFunctionTracer = {
  wrap: <T extends (...args: any[]) => any>(name: string, fn: T) => T;
  snapshot: () => FunctionCallRecord[];
  clear: () => void;
  subscribe: (listener: CallListener) => () => void;
};
declare global {
  interface Window {
    __RUNTIME_ATLAS_TRACE__?: RuntimeAtlasFunctionTracer;
  }
}

const SECRET_KEY = /(password|passwd|secret|token|authorization|cookie|api.?key|credential|private.?key)/i;

function previewValue(value: unknown, key = '', seen = new WeakSet<object>(), depth = 0): string {
  if (SECRET_KEY.test(key)) return '"[REDACTED]"';
  if (value === undefined) return 'undefined';
  if (value === null) return 'null';
  if (typeof value === 'string') return JSON.stringify(value.length > 240 ? value.slice(0, 237) + '...' : value);
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') return String(value);
  if (typeof value === 'symbol') return value.toString();
  if (typeof value === 'function') return '[Function ' + (value.name || 'anonymous') + ']';
  if (value instanceof Error) return JSON.stringify({ name: value.name, message: value.message });
  if (typeof Node !== 'undefined' && value instanceof Node) {
    if (value instanceof Element) return '[Element <' + value.tagName.toLowerCase() + (value.id ? '#' + value.id : '') + '>]';
    return '[DOM Node]';
  }
  if (typeof value !== 'object') return String(value);
  if (seen.has(value)) return '"[Circular]"';
  if (depth >= 3) return '"[Object]"';
  seen.add(value);
  try {
    if (Array.isArray(value)) return '[' + value.slice(0, 12).map((item) => previewValue(item, '', seen, depth + 1)).join(', ') + (value.length > 12 ? ', …' : '') + ']';
    const record = value as Record<string, unknown>;
    const entries = Object.keys(record).slice(0, 12).map((name) => JSON.stringify(name) + ': ' + previewValue(record[name], name, seen, depth + 1));
    return '{ ' + entries.join(', ') + (Object.keys(record).length > 12 ? ', …' : '') + ' }';
  } catch {
    return '"[Unserializable]"';
  } finally {
    seen.delete(value);
  }
}

function createTracer(onUpdate: CallListener): RuntimeAtlasFunctionTracer {
  let nextId = 1;
  let calls: FunctionCallRecord[] = [];
  const callStack: number[] = [];
  const listeners = new Set<CallListener>();
  const publish = () => {
    const snapshot = calls.map((call) => ({ ...call, args: [...call.args] }));
    onUpdate(snapshot);
    listeners.forEach((listener) => listener(snapshot));
  };
  const finish = (id: number, status: FunctionCallStatus, value?: unknown) => {
    const index = calls.findIndex((call) => call.id === id);
    if (index < 0) return;
    calls[index] = {
      ...calls[index],
      durationMs: Number((performance.now() - calls[index].startedAt).toFixed(3)),
      status,
      ...(status === 'returned' ? { result: previewValue(value) } : {}),
      ...(status === 'rejected' || status === 'threw' ? { error: previewValue(value) } : {})
    };
    publish();
  };
  return {
    wrap: <T extends (...args: any[]) => any>(name: string, fn: T): T => {
      if (typeof fn !== 'function') throw new TypeError('Runtime Atlas wrap() attend une fonction.');
      const wrapped = function (this: unknown, ...args: unknown[]) {
        const id = nextId++;
        const parentId = callStack.length ? callStack[callStack.length - 1] : null;
        const depth = callStack.length;
        const startedAt = performance.now();
        calls = [...calls, {
          id, parentId, depth, name,
          startedAt: Number(startedAt.toFixed(3)),
          durationMs: null,
          args: args.map((arg) => previewValue(arg)),
          status: 'running'
        }].slice(-300);
        publish();
        callStack.push(id);
        let output: unknown;
        try {
          output = fn.apply(this, args);
        } catch (error) {
          if (callStack[callStack.length - 1] === id) callStack.pop();
          finish(id, 'threw', error);
          throw error;
        }
        if (callStack[callStack.length - 1] === id) callStack.pop();
        if (output && (typeof output === 'object' || typeof output === 'function') && typeof (output as { then?: unknown }).then === 'function') {
          Promise.resolve(output).then(
            (value) => finish(id, 'returned', value),
            (error) => finish(id, 'rejected', error)
          );
        } else {
          finish(id, 'returned', output);
        }
        return output;
      };
      return wrapped as T;
    },
    snapshot: () => calls.map((call) => ({ ...call, args: [...call.args] })),
    clear: () => { calls = []; nextId = 1; publish(); },
    subscribe: (listener) => { listeners.add(listener); return () => listeners.delete(listener); }
  };
}

const sampleCode = [
  "const tracer = window.__RUNTIME_ATLAS_TRACE__;",
  "const paintLayer = tracer.wrap('paintLayer', paintLayerImpl);",
  "const calculateLayout = tracer.wrap('calculateLayout', calculateLayoutImpl);",
  "const renderFrame = tracer.wrap('renderFrame', renderFrameImpl);"
].join('\n');

export const FunctionCallTrace: React.FC = () => {
  const [calls, setCalls] = useState<FunctionCallRecord[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);

  useEffect(() => {
    const previous = window.__RUNTIME_ATLAS_TRACE__;
    const tracer = createTracer(setCalls);
    window.__RUNTIME_ATLAS_TRACE__ = tracer;
    return () => {
      if (window.__RUNTIME_ATLAS_TRACE__ === tracer) {
        if (previous) window.__RUNTIME_ATLAS_TRACE__ = previous;
        else delete window.__RUNTIME_ATLAS_TRACE__;
      }
    };
  }, []);

  const selected = useMemo(() => calls.find((call) => call.id === selectedId) || null, [calls, selectedId]);

  const runDemo = () => {
    const trace = window.__RUNTIME_ATLAS_TRACE__;
    if (!trace) return;
    trace.clear();
    const calculateLayout = trace.wrap('calculateLayout', (selector: string, width: number, gap: number) => ({
      selector, width, contentWidth: width - gap * 2, height: 184
    }));
    const paintLayer = trace.wrap('paintLayer', (layerId: string, commands: string[], dirtyRect: { x: number; y: number; width: number; height: number }) => ({
      layerId, commandCount: commands.length, dirtyRect
    }));
    const compositeFrame = trace.wrap('compositeFrame', (layers: string[], vsync: number) => ({
      submittedLayers: layers.length, vsync, status: 'submitted'
    }));
    const updateCard = trace.wrap('updateCard', (selector: string, props: { width: number; gap: number; color: string }) => {
      const geometry = calculateLayout(selector, props.width, props.gap);
      const paint = paintLayer('layer-card-7', ['drawBackground', 'drawText', 'drawBorder'], {
        x: 24, y: 120, width: props.width, height: geometry.height
      });
      return compositeFrame([paint.layerId], 16.67);
    });
    updateCard('.product-card', { width: 420, gap: 16, color: '#2563eb' });
  };

  const clear = () => {
    window.__RUNTIME_ATLAS_TRACE__?.clear();
    setSelectedId(null);
  };

  const parentName = (call: FunctionCallRecord) => calls.find((item) => item.id === call.parentId)?.name || 'Appel racine';
  const statusText = (status: FunctionCallStatus) => status === 'running' ? 'En cours' : status === 'returned' ? 'Retour' : status === 'rejected' ? 'Promesse rejetée' : 'Exception';

  return (
    <section data-frame-capture-ui="true" className="rounded-2xl border border-slate-200 bg-white p-5 md:p-6 space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-violet-700"><Braces className="h-3.5 w-3.5"/>JavaScript · Call tracing</div>
          <h3 className="font-display text-lg font-bold text-slate-900 mt-1">Diagramme des appels de fonctions et arguments</h3>
          <p className="text-xs text-slate-500 mt-1 max-w-3xl">Capturez les appels des fonctions instrumentées, leurs relations parent/enfant, leurs arguments, leurs retours, leurs erreurs et leurs durées.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={runDemo} className="inline-flex items-center gap-2 rounded-lg bg-violet-700 px-3 py-2 text-xs font-semibold text-white hover:bg-violet-800"><Play className="h-3.5 w-3.5"/>Exemple de diagramme</button>
          <button type="button" onClick={clear} disabled={!calls.length} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-40"><Trash2 className="h-3.5 w-3.5"/>Effacer</button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <div className="rounded-lg bg-slate-50 p-3"><div className="text-[10px] text-slate-500">Appels capturés</div><div className="font-mono text-xl font-bold text-slate-900">{calls.length}</div></div>
        <div className="rounded-lg bg-slate-50 p-3"><div className="text-[10px] text-slate-500">Racines</div><div className="font-mono text-xl font-bold text-slate-900">{calls.filter((call) => call.parentId === null).length}</div></div>
        <div className="rounded-lg bg-slate-50 p-3"><div className="text-[10px] text-slate-500">Somme des durées imbriquées</div><div className="font-mono text-xl font-bold text-slate-900">{calls.reduce((sum, call) => sum + (call.durationMs || 0), 0).toFixed(2)} ms</div></div>
        <div className="rounded-lg bg-slate-50 p-3"><div className="text-[10px] text-slate-500">Exceptions / rejets</div><div className="font-mono text-xl font-bold text-slate-900">{calls.filter((call) => call.status === 'threw' || call.status === 'rejected').length}</div></div>
      </div>
      <p className="text-[10px] text-slate-500">La somme inclut les appels parents et enfants : elle peut donc compter deux fois une partie du même temps. Utilisez les durées individuelles pour comparer les fonctions, pas cette somme comme temps mural total.</p>

      {calls.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5 text-center space-y-2">
          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-violet-50 text-violet-700"><Braces className="h-5 w-5"/></div>
          <p className="text-sm font-bold text-slate-800">Aucun appel instrumenté pour le moment</p>
          <p className="text-xs text-slate-500 max-w-2xl mx-auto">L’exemple montre le rendu attendu. Pour visualiser vos fonctions réelles, entourez-les avec <code>window.__RUNTIME_ATLAS_TRACE__.wrap(nom, fonction)</code> dans votre code puis reproduisez l’action.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          <div className="xl:col-span-7 rounded-xl border border-slate-200 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2"><h4 className="text-xs font-bold text-slate-800">Arbre d’exécution</h4><span className="text-[10px] text-slate-500">Sélectionnez un appel</span></div>
            <div className="max-h-[520px] overflow-auto space-y-1">
              {calls.map((call) => (
                <button key={call.id} type="button" onClick={() => setSelectedId(call.id)} className={'relative block w-full rounded-lg border px-3 py-2.5 text-left ' + (selectedId === call.id ? 'border-violet-500 bg-violet-50 ring-1 ring-violet-100' : 'border-slate-200 bg-white hover:bg-slate-50')} style={{ marginLeft: Math.min(call.depth, 6) * 15, width: 'calc(100% - ' + (Math.min(call.depth, 6) * 15) + 'px)' }}>
                  <div className="flex items-center gap-2 min-w-0">
                    {call.depth > 0 ? <ArrowDown className="h-3 w-3 text-violet-500 shrink-0"/> : <ArrowRight className="h-3 w-3 text-slate-400 shrink-0"/>}
                    <code className="text-xs font-bold text-slate-900 truncate">{call.name}</code>
                    <span className="ml-auto shrink-0 rounded px-1.5 py-0.5 text-[9px] font-semibold bg-slate-100 text-slate-600">{statusText(call.status)}</span>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-2 text-[10px] text-slate-500"><span>#{call.id}</span><span>appelant : {parentName(call)}</span><span className="font-mono">{call.durationMs === null ? '…' : call.durationMs.toFixed(3) + ' ms'}</span></div>
                  <div className="mt-1.5 font-mono text-[10px] text-violet-800 break-all">{call.name}({call.args.join(', ')})</div>
                </button>
              ))}
            </div>
          </div>
          <aside className="xl:col-span-5 rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
            <div className="flex items-center gap-2"><Bug className="h-4 w-4 text-violet-700"/><h4 className="text-xs font-bold text-slate-900">Détail de l’appel sélectionné</h4></div>
            {selected ? (
              <>
                <div><p className="text-[10px] text-slate-500">Fonction</p><code className="text-sm font-bold text-slate-900 break-all">{selected.name}</code></div>
                <div><p className="text-[10px] text-slate-500 mb-1">Arguments reçus ({selected.args.length})</p>{selected.args.map((arg, index) => <div key={index} className="rounded-md border border-slate-200 bg-white p-2 mb-1.5"><div className="text-[9px] uppercase font-bold tracking-wider text-slate-400">Argument {index + 1}</div><pre className="whitespace-pre-wrap break-all text-[10px] text-slate-800 mt-1">{arg}</pre></div>)}</div>
                <div className="grid grid-cols-2 gap-2"><div className="rounded-md bg-white border border-slate-200 p-2"><p className="text-[9px] text-slate-400">Durée</p><p className="font-mono text-sm font-bold text-slate-900">{selected.durationMs === null ? 'En cours' : selected.durationMs.toFixed(3) + ' ms'}</p></div><div className="rounded-md bg-white border border-slate-200 p-2"><p className="text-[9px] text-slate-400">Appelant</p><p className="text-[10px] font-semibold text-slate-800 break-all">{parentName(selected)}</p></div></div>
                {selected.result && <div><p className="text-[10px] font-bold text-emerald-700 mb-1">Valeur retournée</p><pre className="rounded-md bg-white border border-emerald-200 p-2 whitespace-pre-wrap break-all text-[10px] text-slate-800">{selected.result}</pre></div>}
                {selected.error && <div><p className="text-[10px] font-bold text-rose-700 mb-1">Erreur</p><pre className="rounded-md bg-white border border-rose-200 p-2 whitespace-pre-wrap break-all text-[10px] text-slate-800">{selected.error}</pre></div>}
                {selected.status === 'running' && <p className="text-[10px] text-amber-700">La fonction n’a pas encore terminé.</p>}
              </>
            ) : <p className="text-xs text-slate-500">Choisissez une fonction dans le diagramme pour afficher son détail.</p>}
          </aside>
        </div>
      )}

      <details className="rounded-xl border border-slate-200 bg-slate-50 p-3">
        <summary className="cursor-pointer text-xs font-bold text-slate-800">Comment instrumenter les fonctions de l’application</summary>
        <p className="text-[11px] text-slate-600 mt-2">Une fois cette vue montée, l’API est disponible dans la console et sur window. Elle conserve les appels en mémoire dans cet onglet ; aucune donnée n’est envoyée au serveur.</p>
        <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-950 p-3 text-[10px] leading-relaxed text-emerald-200">{sampleCode}</pre>
        <p className="text-[10px] text-slate-500 mt-2">Les appels synchrones imbriqués sont reliés automatiquement. Les continuations après await/promesses peuvent apparaître comme nouvelles racines, car le navigateur ne fournit pas de contexte asynchrone universel à cet instrumenteur. Les propriétés dont le nom contient password, token, secret, cookie, credential ou apiKey sont masquées ; contrôlez toujours les arguments sensibles non nommés avant de partager un export.</p>
      </details>

      <div className="flex items-start gap-2 rounded-lg border border-sky-100 bg-sky-50 p-3 text-[10px] leading-relaxed text-sky-900"><CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5"/>L’instrumentation observe les fonctions que vous enveloppez explicitement. Les traces Performance standard peuvent montrer un arbre d’appels et des temps, mais ne révèlent pas automatiquement toutes les valeurs d’arguments.</div>
    </section>
  );
};
