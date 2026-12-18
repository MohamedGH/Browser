import React, { useEffect, useMemo, useState } from 'react';
import { Activity, ArrowDown, ArrowRight, Braces, Bug, CheckCircle2, GitBranch, Play, Trash2, Zap } from 'lucide-react';
import {
  createRuntimeAtlasTracer,
  type RuntimeAtlasFunctionTracer,
  type TraceNode,
  type TraceNodeKind
} from '../utils/functionTracer';

const KIND_LABEL: Record<TraceNodeKind, string> = {
  function: 'Fonction', promise: 'Promise', await: 'await', 'promise-reaction': 'Réaction Promise',
  continuation: 'Reprise', 'callback-registration': 'Enregistrement', callback: 'Callback',
  microtask: 'Microtask', timer: 'Timer', interval: 'Interval', 'animation-frame': 'requestAnimationFrame',
  'event-listener': 'Event listener', 'event-loop': 'Event Loop'
};
const KIND_STYLE: Record<TraceNodeKind, string> = {
  function: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  promise: 'bg-blue-50 text-blue-800 border-blue-200',
  await: 'bg-violet-50 text-violet-800 border-violet-200',
  'promise-reaction': 'bg-blue-50 text-blue-800 border-blue-200',
  continuation: 'bg-violet-50 text-violet-800 border-violet-200',
  'callback-registration': 'bg-slate-100 text-slate-700 border-slate-200',
  callback: 'bg-cyan-50 text-cyan-800 border-cyan-200',
  microtask: 'bg-purple-50 text-purple-800 border-purple-200',
  timer: 'bg-amber-50 text-amber-800 border-amber-200',
  interval: 'bg-amber-50 text-amber-800 border-amber-200',
  'animation-frame': 'bg-emerald-50 text-emerald-800 border-emerald-200',
  'event-listener': 'bg-teal-50 text-teal-800 border-teal-200',
  'event-loop': 'bg-orange-50 text-orange-800 border-orange-200'
};
type Filter = 'all' | 'functions' | 'async' | 'loop';
function statusLabel(status: TraceNode['status']): string {
  return ({ scheduled: 'Planifié', running: 'En cours', suspended: 'Suspendu', returned: 'Terminé', rejected: 'Rejeté', threw: 'Exception', cancelled: 'Annulé' })[status];
}
function statusStyle(status: TraceNode['status']): string {
  if (status === 'returned') return 'text-emerald-700 bg-emerald-50';
  if (status === 'rejected' || status === 'threw') return 'text-rose-700 bg-rose-50';
  if (status === 'suspended' || status === 'scheduled') return 'text-amber-700 bg-amber-50';
  return 'text-slate-600 bg-slate-100';
}
function getParentName(node: TraceNode, nodes: TraceNode[]): string {
  return nodes.find((item) => item.id === node.parentId)?.name || 'Appel racine';
}

export const FunctionCallTrace: React.FC = () => {
  const [nodes, setNodes] = useState<TraceNode[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [tracer, setTracer] = useState<RuntimeAtlasFunctionTracer | null>(null);

  useEffect(() => {
    const previous = window.__RUNTIME_ATLAS_TRACE__;
    const instance = createRuntimeAtlasTracer(setNodes);
    window.__RUNTIME_ATLAS_TRACE__ = instance;
    setTracer(instance);
    return () => {
      if (window.__RUNTIME_ATLAS_TRACE__ === instance) {
        if (previous) window.__RUNTIME_ATLAS_TRACE__ = previous;
        else delete window.__RUNTIME_ATLAS_TRACE__;
      }
    };
  }, []);

  const selected = useMemo(() => nodes.find((node) => node.id === selectedId) || null, [nodes, selectedId]);
  const filteredNodes = useMemo(() => nodes.filter((node) => {
    if (filter === 'functions') return node.kind === 'function';
    if (filter === 'async') return ['promise', 'await', 'promise-reaction', 'continuation'].includes(node.kind);
    if (filter === 'loop') return ['callback-registration', 'callback', 'microtask', 'timer', 'interval', 'animation-frame', 'event-listener', 'event-loop'].includes(node.kind);
    return true;
  }), [nodes, filter]);
  const counts = useMemo(() => ({
    pending: nodes.filter((node) => ['scheduled', 'running', 'suspended'].includes(node.status)).length,
    async: nodes.filter((node) => ['promise', 'await', 'promise-reaction', 'continuation'].includes(node.kind)).length,
    callbacks: nodes.filter((node) => ['callback', 'microtask', 'timer', 'interval', 'animation-frame', 'event-listener'].includes(node.kind)).length,
    errors: nodes.filter((node) => node.status === 'threw' || node.status === 'rejected').length,
    roots: nodes.filter((node) => node.parentId === null).length
  }), [nodes]);

  const parentOf = (node: TraceNode) => nodes.find((item) => item.id === node.parentId);

  const runDemo = () => {
    if (!tracer) return;
    tracer.clear();
    setSelectedId(null);

    const fetchUser = tracer.wrap('fetchUser', (userId: number) =>
      Promise.resolve({ id: userId, name: 'Ada Lovelace', roles: ['editor', 'reviewer'] })
    );
    const normalizeUser = tracer.wrap('normalizeUser', (user: { id: number; name: string; roles: string[] }) => ({
      ...user, displayName: user.name.toUpperCase()
    }));
    const loadPreferences = tracer.wrap('loadPreferences', () =>
      Promise.reject(new Error('Preferences endpoint temporarily unavailable'))
    );
    const flow = tracer.runAsync('loadAndRenderPage', function* () {
      const onUserReady = tracer.bind('onUserReady', (user: { id: number; displayName: string }) => ({
        message: 'Welcome ' + user.displayName,
        userId: user.id
      }));
      const fetched = fetchUser(42);
      const normalized = tracer.then('Promise.then · normalize response', fetched, (user) => normalizeUser(user));
      const user = (yield tracer.await('await · fetch user', normalized)) as ReturnType<typeof normalizeUser>;

      const preferencesPromise = tracer.catch('Promise.catch · fallback preferences', loadPreferences(), () => ({
        theme: 'system', source: 'fallback'
      }));
      const preferences = (yield tracer.await('await · preferences', preferencesPromise)) as { theme: string; source: string };

      const microtaskPromise = new Promise<string>((resolve) => {
        tracer.queueMicrotask('queueMicrotask · update application state', () => {
          tracer.eventLoop('Event Loop · microtask checkpoint', () => {
            const updateState = tracer.wrap('updateState', (userId: number, theme: string) => ({
              userId, theme, state: 'committed'
            }));
            updateState(user.id, preferences.theme);
          }, 'Microtask queue');
          resolve('state updated');
        });
      });
      yield tracer.await('await · microtask completion', microtaskPromise);

      const eventTarget = new EventTarget();
      const removeListener = tracer.listen(eventTarget, 'page:ready', 'onPageReady', (event) => {
        const handleReady = tracer.wrap('handleReadyEvent', (type: string) => ({ event: type, handled: true }));
        return handleReady(event.type);
      });
      eventTarget.dispatchEvent(new Event('page:ready'));
      removeListener();

      const timerPromise = new Promise<string>((resolve) => {
        tracer.timeout('setTimeout · schedule cache refresh', () => {
          const refreshCache = tracer.wrap('refreshCache', (key: string) => ({ key, cached: true }));
          refreshCache('user:' + user.id);
          resolve('cache refreshed');
        }, 12);
      });
      yield tracer.await('await · timer callback', timerPromise);

      onUserReady(user);

      const framePromise = new Promise<number>((resolve) => {
        tracer.requestAnimationFrame('requestAnimationFrame · prepare next frame', (timestamp) => {
          tracer.eventLoop('Event Loop · rendering opportunity', () => {
            const commitFrame = tracer.wrap('commitFrame', (at: number) => ({ committedAt: Number(at.toFixed(2)) }));
            commitFrame(timestamp);
          }, 'Rendering update');
          resolve(timestamp);
        });
      });
      const presentedAt = (yield tracer.await('await · next animation frame', framePromise)) as number;
      return { userId: user.id, theme: preferences.theme, presentedAt };
    });
    void flow.catch(() => undefined);
  };

  const clear = () => {
    tracer?.clear();
    setSelectedId(null);
  };

  const firstTime = nodes.reduce((minimum, node) => {
    const value = node.scheduledAt ?? node.startedAt ?? node.endedAt ?? minimum;
    return Math.min(minimum, value);
  }, Number.POSITIVE_INFINITY);
  const lastTime = nodes.reduce((maximum, node) => Math.max(maximum, node.endedAt ?? node.startedAt ?? node.scheduledAt ?? 0), 0);
  const timelineDuration = Math.max(1, lastTime - (Number.isFinite(firstTime) ? firstTime : 0));
  const codeSample = [
    "const trace = window.__RUNTIME_ATLAS_TRACE__;",
    "",
    "// Async/await : contexte natif si le navigateur expose AsyncContext",
    "const load = trace.wrap('load', async (id) => {",
    "  const response = await trace.await('fetch user', fetchUser(id));",
    "  return trace.await('parse JSON', response.json());",
    "});",
    "",
    "// Fallback portable : runner de générateur, un yield par suspension",
    "const flow = trace.runAsync('loadFlow', function* (id) {",
    "  const user = yield trace.await('fetch user', fetchUser(id));",
    "  return trace.wrap('buildView', buildView)(user);",
    "});",
    "",
    "trace.queueMicrotask('flush state', flushState);",
    "trace.timeout('refresh timer', refresh, 50);",
    "trace.requestAnimationFrame('render frame', render);",
  "trace.clearTimeout(timerId); // record cancellation",
  "trace.clearInterval(intervalId);",
    "trace.listen(button, 'click', 'onClick', handleClick);"
  ].join('\n');

  return (
    <section data-frame-capture-ui="true" className="rounded-2xl border border-slate-200 bg-white p-5 md:p-6 space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-violet-700"><GitBranch className="h-3.5 w-3.5"/>JavaScript · Async causality</div>
          <h3 className="font-display text-lg font-bold text-slate-900 mt-1">Appels, Promises, callbacks et Event Loop</h3>
          <p className="text-xs text-slate-500 mt-1 max-w-3xl">Un graphe causal relie les appels synchrones, les suspensions, les reprises, les réactions Promise et les tâches planifiées.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={runDemo} disabled={!tracer} className="inline-flex items-center gap-2 rounded-lg bg-violet-700 px-3 py-2 text-xs font-semibold text-white hover:bg-violet-800 disabled:opacity-50"><Play className="h-3.5 w-3.5"/>Démo asynchrone complète</button>
          <button type="button" onClick={clear} disabled={!nodes.length} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-40"><Trash2 className="h-3.5 w-3.5"/>Effacer</button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
        <span className="inline-flex items-center gap-1.5 text-[10px] font-bold text-slate-700"><Activity className="h-3.5 w-3.5"/>Propagation du contexte</span>
        {tracer?.contextMode === 'native-async-context'
          ? <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-[10px] font-semibold text-emerald-800">AsyncContext natif détecté</span>
          : <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[10px] font-semibold text-amber-800">Fallback explicite · runAsync / bind / planificateurs tracés</span>}
        <span className="text-[10px] text-slate-500">Aucune modification globale de Promise ou des API natives.</span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        <div className="rounded-lg bg-slate-50 p-3"><div className="text-[10px] text-slate-500">Événements</div><div className="font-mono text-xl font-bold text-slate-900">{nodes.length}</div></div>
        <div className="rounded-lg bg-slate-50 p-3"><div className="text-[10px] text-slate-500">Racines</div><div className="font-mono text-xl font-bold text-slate-900">{counts.roots}</div></div>
        <div className="rounded-lg bg-slate-50 p-3"><div className="text-[10px] text-slate-500">Async / await</div><div className="font-mono text-xl font-bold text-slate-900">{counts.async}</div></div>
        <div className="rounded-lg bg-slate-50 p-3"><div className="text-[10px] text-slate-500">Tâches / callbacks</div><div className="font-mono text-xl font-bold text-slate-900">{counts.callbacks}</div></div>
        <div className="rounded-lg bg-slate-50 p-3"><div className="text-[10px] text-slate-500">En attente / erreurs</div><div className="font-mono text-xl font-bold text-slate-900">{counts.pending} / {counts.errors}</div></div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[10px] font-semibold text-slate-500 mr-1">Filtrer :</span>
        {([{id:'all',label:'Tout'},{id:'functions',label:'Fonctions'},{id:'async',label:'Promises / await'},{id:'loop',label:'Callbacks / Event Loop'}] as {id:Filter;label:string}[]).map((item) => (
          <button key={item.id} type="button" onClick={() => setFilter(item.id)} aria-pressed={filter === item.id} className={'rounded-lg px-3 py-1.5 text-[10px] font-semibold ' + (filter === item.id ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200')}>{item.label}</button>
        ))}
      </div>

      {nodes.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center space-y-2">
          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-violet-50 text-violet-700"><Braces className="h-5 w-5"/></div>
          <p className="text-sm font-bold text-slate-800">Aucun appel enregistré</p>
          <p className="text-xs text-slate-500 max-w-2xl mx-auto">Lancez la démo pour voir les relations await → reprise, then/catch, microtasks, timer, événement et requestAnimationFrame. Vous pourrez ensuite instrumenter les fonctions de votre application avec l’API globale.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          <div className="xl:col-span-7 rounded-xl border border-slate-200 p-3 space-y-3">
            <div className="flex items-center justify-between gap-2"><h4 className="text-xs font-bold text-slate-800">Graphe causal parent → enfant</h4><span className="text-[10px] text-slate-500">{filteredNodes.length} nœuds affichés</span></div>
            <div className="max-h-[560px] overflow-auto space-y-1">
              {filteredNodes.map((node) => {
                const parent = parentOf(node);
                const selectedNode = selectedId === node.id;
                const point = node.startedAt ?? node.scheduledAt ?? node.endedAt ?? firstTime;
                const offset = Number.isFinite(point) ? Math.max(0, point - firstTime) : 0;
                const duration = Math.max(0, node.durationMs ?? 0);
                const left = Math.min(99, (offset / timelineDuration) * 100);
                const width = Math.max(1, Math.min(100 - left, (duration / timelineDuration) * 100));
                return (
                  <button key={node.id} type="button" onClick={() => setSelectedId(node.id)} className={'block w-full rounded-lg border px-3 py-2.5 text-left ' + (selectedNode ? 'border-violet-500 bg-violet-50 ring-1 ring-violet-100' : 'border-slate-200 bg-white hover:bg-slate-50')} style={{ marginLeft: Math.min(node.depth, 7) * 12, width: 'calc(100% - ' + (Math.min(node.depth, 7) * 12) + 'px)' }}>
                    <div className="flex items-center gap-2 min-w-0">
                      {node.depth > 0 ? <ArrowDown className="h-3 w-3 text-violet-500 shrink-0"/> : <ArrowRight className="h-3 w-3 text-slate-400 shrink-0"/>}
                      <code className="text-xs font-bold text-slate-900 truncate">{node.name}</code>
                      <span className={'ml-auto shrink-0 rounded border px-1.5 py-0.5 text-[9px] font-semibold ' + KIND_STYLE[node.kind]}>{KIND_LABEL[node.kind]}</span>
                      <span className={'shrink-0 rounded px-1.5 py-0.5 text-[9px] font-semibold ' + statusStyle(node.status)}>{statusLabel(node.status)}</span>
                    </div>
                    <div className="mt-1 flex flex-wrap gap-2 text-[10px] text-slate-500">
                      <span>#{node.id}</span><span>parent : {parent?.name || '—'}</span>
                      {node.queue && <span>queue : {node.queue}</span>}
                      <span className="font-mono">{node.durationMs === null ? '—' : node.durationMs.toFixed(3) + ' ms'}</span>
                    </div>
                    <div className="relative mt-2 h-1.5 rounded-full bg-slate-100 overflow-hidden"><div className="absolute top-0 h-full rounded-full bg-violet-400" style={{left: left + '%', width: width + '%'}}/></div>
                  </button>
                );
              })}
            </div>
            <p className="text-[10px] text-slate-500">L’imbrication exprime le lien causal ; une tâche différée n’occupe pas le Call Stack pendant son attente.</p>
          </div>

          <aside className="xl:col-span-5 rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
            <div className="flex items-center gap-2"><Bug className="h-4 w-4 text-violet-700"/><h4 className="text-xs font-bold text-slate-900">Inspecteur de l’événement</h4></div>
            {selected ? (
              <>
                <div className="flex items-start justify-between gap-2"><div><p className="text-[10px] text-slate-500">{KIND_LABEL[selected.kind]}</p><code className="text-sm font-bold text-slate-900 break-all">{selected.name}</code></div><span className={'rounded px-2 py-1 text-[9px] font-bold ' + statusStyle(selected.status)}>{statusLabel(selected.status)}</span></div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-md bg-white border border-slate-200 p-2"><p className="text-[9px] text-slate-400">Début / planification</p><p className="font-mono text-[11px] text-slate-900">{(selected.startedAt ?? selected.scheduledAt ?? 0).toFixed(3)} ms</p></div>
                  <div className="rounded-md bg-white border border-slate-200 p-2"><p className="text-[9px] text-slate-400">Durée</p><p className="font-mono text-[11px] text-slate-900">{selected.durationMs === null ? 'En attente' : selected.durationMs.toFixed(3) + ' ms'}</p></div>
                  <div className="rounded-md bg-white border border-slate-200 p-2"><p className="text-[9px] text-slate-400">Parent synchrone</p><p className="text-[10px] font-semibold text-slate-800 break-all">{getParentName(selected,nodes)}</p></div>
                  <div className="rounded-md bg-white border border-slate-200 p-2"><p className="text-[9px] text-slate-400">Déclencheur async</p><p className="text-[10px] font-semibold text-slate-800 break-all">{nodes.find((item)=>item.id===selected.asyncParentId)?.name || '—'}</p></div>
                </div>
                {selected.phase && <div><p className="text-[10px] text-slate-500">Phase Event Loop</p><p className="text-xs font-semibold text-slate-800">{selected.phase}</p></div>}
                {selected.args.length > 0 && <div><p className="text-[10px] text-slate-500 mb-1">Arguments ({selected.args.length})</p>{selected.args.map((arg,index)=><pre key={index} className="rounded-md border border-slate-200 bg-white p-2 mb-1.5 whitespace-pre-wrap break-all text-[10px] text-slate-800">arg {index+1}: {arg}</pre>)}</div>}
                {selected.result && <div><p className="text-[10px] font-bold text-emerald-700 mb-1">Valeur retournée</p><pre className="rounded-md bg-white border border-emerald-200 p-2 whitespace-pre-wrap break-all text-[10px] text-slate-800">{selected.result}</pre></div>}
                {selected.error && <div><p className="text-[10px] font-bold text-rose-700 mb-1">Erreur / rejet</p><pre className="rounded-md bg-white border border-rose-200 p-2 whitespace-pre-wrap break-all text-[10px] text-slate-800">{selected.error}</pre></div>}
                {selected.detail && <p className="rounded-lg border border-slate-200 bg-white p-2 text-[10px] leading-relaxed text-slate-600">{selected.detail}</p>}
              </>
            ) : <p className="text-xs text-slate-500">Sélectionnez un nœud dans le graphe pour afficher ses arguments, son parent et son résultat.</p>}
          </aside>
        </div>
      )}

      <details className="rounded-xl border border-slate-200 bg-slate-50 p-3">
        <summary className="cursor-pointer text-xs font-bold text-slate-800">API de traçage asynchrone et exemples</summary>
        <p className="text-[11px] text-slate-600 mt-2">Le tracer ne remplace pas globalement Promise, setTimeout ou addEventListener. Utilisez ses wrappers aux points où vous voulez une attribution fiable.</p>
        <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-950 p-3 text-[10px] leading-relaxed text-emerald-200">{codeSample}</pre>
        <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2 text-[10px] text-slate-600">
          <div className="rounded-lg border border-slate-200 bg-white p-2"><strong className="text-slate-800">Propagation native</strong><p className="mt-1">Si AsyncContext est disponible, wrap() garde le contexte causal à travers await et les API qui propagent ce contexte.</p></div>
          <div className="rounded-lg border border-slate-200 bg-white p-2"><strong className="text-slate-800">Fallback portable</strong><p className="mt-1">runAsync() exécute un générateur et rétablit explicitement le parent à chaque reprise après yield. Utilisez bind(), listen(), then(), timeout(), queueMicrotask() et requestAnimationFrame() aux frontières de tâches.</p></div>
        </div>
      </details>

      <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-[10px] leading-relaxed text-amber-900"><Zap className="h-3.5 w-3.5 shrink-0 mt-0.5"/>Les fonctions natives ou tierces non enveloppées ne sont pas toutes visibles. En fallback, les continuations internes d’une fonction async native après await ne peuvent pas être rattachées automatiquement sans AsyncContext ; utilisez runAsync() ou les wrappers explicites pour conserver le parent.</div>
    </section>
  );
};
