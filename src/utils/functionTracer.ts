export type TraceNodeKind = 'function' | 'promise' | 'await' | 'promise-reaction' | 'continuation' | 'callback-registration' | 'callback' | 'microtask' | 'timer' | 'interval' | 'animation-frame' | 'event-listener' | 'event-loop';
export type TraceNodeStatus = 'scheduled' | 'running' | 'suspended' | 'returned' | 'rejected' | 'threw' | 'cancelled';
export type TraceNode = {
  id: number;
  parentId: number | null;
  asyncParentId: number | null;
  triggerId: number | null;
  depth: number;
  kind: TraceNodeKind;
  name: string;
  phase?: string;
  queue?: string;
  status: TraceNodeStatus;
  scheduledAt: number | null;
  startedAt: number | null;
  endedAt: number | null;
  durationMs: number | null;
  args: string[];
  result?: string;
  error?: string;
  detail?: string;
};
type TraceListener = (nodes: TraceNode[]) => void;
type GeneratorFlow<T> = (...args: any[]) => Generator<unknown, T, unknown>;
type AsyncContextVariableLike = {
  get(): number | undefined;
  run<R>(value: number, callback: (...args: any[]) => R, ...args: any[]): R;
};
type AsyncContextNamespaceLike = {
  Variable: new (options?: { name?: string }) => AsyncContextVariableLike;
};

export type RuntimeAtlasFunctionTracer = {
  readonly contextMode: 'native-async-context' | 'explicit-fallback';
  readonly sessionId: string;
  wrap: <T extends (...args: any[]) => any>(name: string, fn: T) => T;
  bind: <T extends (...args: any[]) => any>(name: string, callback: T) => T;
  promise: <T>(name: string, promise: PromiseLike<T>) => Promise<T>;
  await: <T>(name: string, promise: PromiseLike<T>) => Promise<T>;
  then: <T, TResult1 = T, TResult2 = never>(name: string, promise: PromiseLike<T>, onFulfilled?: ((value: T) => TResult1 | PromiseLike<TResult1>) | null, onRejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null) => Promise<TResult1 | TResult2>;
  catch: <T, TResult = never>(name: string, promise: PromiseLike<T>, onRejected: (reason: unknown) => TResult | PromiseLike<TResult>) => Promise<T | TResult>;
  finally: <T>(name: string, promise: PromiseLike<T>, onFinally: () => unknown) => Promise<T>;
  queueMicrotask: (name: string, callback: () => unknown) => void;
  timeout: (name: string, callback: (...args: any[]) => unknown, delayMs?: number, ...args: any[]) => number;
  clearTimeout: (handle: number) => void;
  interval: (name: string, callback: (...args: any[]) => unknown, delayMs?: number, ...args: any[]) => number;
  clearInterval: (handle: number) => void;
  requestAnimationFrame: (name: string, callback: FrameRequestCallback) => number;
  cancelAnimationFrame: (handle: number) => void;
  listen: (target: EventTarget, eventType: string, name: string, callback: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) => () => void;
  eventLoop: <T>(phase: string, callback: () => T, queue?: string) => T;
  runAsync: <T>(name: string, flow: GeneratorFlow<T>, ...args: any[]) => Promise<T>;
  snapshot: () => TraceNode[];
  clear: () => void;
  subscribe: (listener: TraceListener) => () => void;
};

declare global {
  interface Window {
    __RUNTIME_ATLAS_TRACE__?: RuntimeAtlasFunctionTracer;
  }
}

const SECRET_KEY = /(password|passwd|secret|token|authorization|cookie|api.?key|credential|private.?key)/i;
const MAX_TRACE_NODES = 800;

export function previewTraceValue(value: unknown, key = '', seen = new WeakSet<object>(), depth = 0): string {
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
    if (Array.isArray(value)) return '[' + value.slice(0, 12).map((item) => previewTraceValue(item, '', seen, depth + 1)).join(', ') + (value.length > 12 ? ', …' : '') + ']';
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record);
    const entries = keys.slice(0, 12).map((name) => JSON.stringify(name) + ': ' + previewTraceValue(record[name], name, seen, depth + 1));
    return '{ ' + entries.join(', ') + (keys.length > 12 ? ', …' : '') + ' }';
  } catch {
    return '"[Unserializable]"';
  } finally {
    seen.delete(value);
  }
}

export function createRuntimeAtlasTracer(onUpdate: TraceListener): RuntimeAtlasFunctionTracer {
  let nextId = 1;
  let nodes: TraceNode[] = [];
  const syncContext: number[] = [];
  const listeners = new Set<TraceListener>();
  const promiseNodeIds = new WeakMap<object, number>();
  const scheduledHandles = new Map<string, number>();
  const activeListeners = new Set<() => void>();
  const handleKey = (kind: 'timer' | 'interval' | 'animation-frame', handle: number) => kind + ':' + handle;
  let asyncVariable: AsyncContextVariableLike | null = null;
  try {
    const AsyncContext = (globalThis as typeof globalThis & { AsyncContext?: AsyncContextNamespaceLike }).AsyncContext;
    if (AsyncContext?.Variable) asyncVariable = new AsyncContext.Variable({ name: 'RuntimeAtlasTraceParent' });
  } catch {
    asyncVariable = null;
  }
  const contextMode = asyncVariable ? 'native-async-context' : 'explicit-fallback';
  const sessionId = 'ra-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 9);
  const markPrefix = 'RuntimeAtlas|' + sessionId + '|';
  const markNamesByNode = new Map<number, Set<string>>();
  const markNode = (nodeId: number, phase: 'scheduled' | 'start' | 'end') => {
    const name = markPrefix + nodeId + '|' + phase;
    try {
      if (typeof performance !== 'undefined' && typeof performance.mark === 'function') {
        performance.mark(name);
        const names = markNamesByNode.get(nodeId) || new Set<string>();
        names.add(name);
        markNamesByNode.set(nodeId, names);
      }
    } catch { /* User Timing marks are optional; tracing itself must continue. */ }
  };
  const clearNodeMarks = (nodeId: number) => {
    const names = markNamesByNode.get(nodeId);
    if (!names) return;
    try { names.forEach((name) => performance.clearMarks(name)); } catch { /* Optional cleanup. */ }
    markNamesByNode.delete(nodeId);
  };
  const clearSessionMarks = () => {
    try {
      if (typeof performance !== 'undefined') {
        performance.getEntriesByType('mark').forEach((entry) => {
          if (entry.name.startsWith(markPrefix)) performance.clearMarks(entry.name);
        });
      }
    } catch { /* Ignore browsers that restrict User Timing access. */ }
    markNamesByNode.clear();
  };

  const publish = () => {
    const current = nodes.map((node) => ({ ...node, args: [...node.args] }));
    onUpdate(current);
    listeners.forEach((listener) => listener(current));
  };
  const findNode = (id: number) => nodes.find((node) => node.id === id);
  const currentParentId = (): number | null => {
    const nativeId = asyncVariable?.get();
    if (typeof nativeId === 'number') return nativeId;
    return syncContext.length ? syncContext[syncContext.length - 1] : null;
  };
  const runWithContext = <T>(id: number, callback: () => T): T => {
    if (asyncVariable) return asyncVariable.run(id, callback);
    syncContext.push(id);
    try { return callback(); } finally { syncContext.pop(); }
  };
  const addNode = (
    kind: TraceNodeKind,
    name: string,
    options: { parentId?: number | null; asyncParentId?: number | null; triggerId?: number | null; status?: TraceNodeStatus; args?: unknown[]; phase?: string; queue?: string; detail?: string } = {}
  ): number => {
    const parentId = options.parentId === undefined ? currentParentId() : options.parentId;
    const now = performance.now();
    const isScheduled = options.status === 'scheduled';
    const parent = parentId === null ? undefined : findNode(parentId);
    const node: TraceNode = {
      id: nextId++, parentId, asyncParentId: options.asyncParentId ?? null, triggerId: options.triggerId ?? null,
      depth: parent ? parent.depth + 1 : 0, kind, name, phase: options.phase, queue: options.queue,
      status: options.status ?? 'running',
      scheduledAt: isScheduled ? Number(now.toFixed(3)) : null,
      startedAt: isScheduled ? null : Number(now.toFixed(3)),
      endedAt: null, durationMs: null,
      args: (options.args ?? []).map((value) => previewTraceValue(value)), detail: options.detail
    };
    nodes = [...nodes, node];
    markNode(node.id, isScheduled ? 'scheduled' : 'start');
    if (nodes.length > MAX_TRACE_NODES) {
      const removed = nodes.slice(0, nodes.length - MAX_TRACE_NODES);
      const removedIds = new Set(removed.map((item) => item.id));
      removedIds.forEach(clearNodeMarks);
      nodes = nodes.slice(-MAX_TRACE_NODES).map((item) => ({
        ...item,
        parentId: item.parentId !== null && removedIds.has(item.parentId) ? null : item.parentId,
        asyncParentId: item.asyncParentId !== null && removedIds.has(item.asyncParentId) ? null : item.asyncParentId,
        triggerId: item.triggerId !== null && removedIds.has(item.triggerId) ? null : item.triggerId
      }));
    }
    publish();
    return node.id;
  };
  const patchNode = (id: number, patch: Partial<TraceNode>) => {
    const index = nodes.findIndex((node) => node.id === id);
    if (index < 0) return;
    nodes = nodes.map((node, nodeIndex) => nodeIndex === index ? { ...node, ...patch } : node);
    publish();
  };
  const startNode = (id: number) => {
    const existing = findNode(id);
    if (!existing) return;
    if (existing.status !== 'running' || existing.startedAt === null) markNode(id, 'start');
    patchNode(id, { status: 'running', startedAt: Number(performance.now().toFixed(3)) });
  };
  const finishNode = (id: number, status: 'returned' | 'rejected' | 'threw' | 'cancelled', value?: unknown) => {
    const node = findNode(id);
    if (!node) return;
    const endedAt = performance.now();
    const startedAt = node.startedAt ?? node.scheduledAt ?? endedAt;
    markNode(id, 'end');
    patchNode(id, {
      status, endedAt: Number(endedAt.toFixed(3)),
      durationMs: Number(Math.max(0, endedAt - startedAt).toFixed(3)),
      ...(status === 'returned' ? { result: previewTraceValue(value) } : {}),
      ...(status === 'rejected' || status === 'threw' ? { error: previewTraceValue(value) } : {})
    });
  };
  const runExisting = <T>(id: number, callback: (this: unknown, ...args: any[]) => T, thisArg: unknown, args: any[]): T => {
    startNode(id);
    let result: T;
    try {
      result = runWithContext(id, () => callback.apply(thisArg, args));
    } catch (error) {
      finishNode(id, 'threw', error);
      throw error;
    }
    if (result && (typeof result === 'object' || typeof result === 'function') && typeof (result as { then?: unknown }).then === 'function') {
      patchNode(id, { status: 'suspended' });
      Promise.resolve(result).then((value) => finishNode(id, 'returned', value), (error) => finishNode(id, 'rejected', error));
    } else {
      finishNode(id, 'returned', result);
    }
    return result;
  };
  const createPromiseNode = <T>(kind: 'promise' | 'await', name: string, promise: PromiseLike<T>): Promise<T> => {
    const parentId = currentParentId();
    const id = addNode(kind, name, {
      parentId, asyncParentId: parentId, status: 'suspended', queue: 'microtask',
      detail: kind === 'await' ? 'Continuation suspendue jusqu’à la résolution de la Promise.' : 'Promise suivie jusqu’à sa résolution.'
    });
    const tracked = Promise.resolve(promise).then(
      (value) => { finishNode(id, 'returned', value); return value; },
      (error) => { finishNode(id, 'rejected', error); throw error; }
    );
    promiseNodeIds.set(tracked, id);
    return tracked;
  };
  const callbackNode = <T extends (...args: any[]) => any>(kind: TraceNodeKind, name: string, parentId: number | null, callback: T): T => {
    const registrationId = addNode('callback-registration', name + ' · registered', {
      parentId, status: 'scheduled', queue: kind, detail: 'Callback enregistré avec le contexte causal courant.'
    });
    const wrapped = function (this: unknown, ...args: unknown[]) {
      const id = addNode(kind, name, { parentId: registrationId, asyncParentId: registrationId, triggerId: registrationId, args, queue: kind });
      return runExisting(id, callback, this, args);
    };
    return wrapped as T;
  };
  const executeScheduled = (id: number, callback: (...args: any[]) => unknown, thisArg: unknown, args: any[]) =>
    runExisting(id, callback, thisArg, args);

  const tracer: RuntimeAtlasFunctionTracer = {
    contextMode,
    sessionId,
    wrap: <T extends (...args: any[]) => any>(name: string, fn: T): T => {
      if (typeof fn !== 'function') throw new TypeError('Runtime Atlas wrap() attend une fonction.');
      const wrapped = function (this: unknown, ...args: unknown[]) {
        const parentId = currentParentId();
        const id = addNode('function', name, { parentId, asyncParentId: parentId, args });
        return runExisting(id, fn, this, args);
      };
      return wrapped as T;
    },
    bind: <T extends (...args: any[]) => any>(name: string, callback: T): T =>
      callbackNode('callback', name, currentParentId(), callback),
    promise: <T>(name: string, promise: PromiseLike<T>): Promise<T> => createPromiseNode('promise', name, promise),
    await: <T>(name: string, promise: PromiseLike<T>): Promise<T> => createPromiseNode('await', name, promise),
    then: (name, promise, onFulfilled, onRejected) => {
      const parentId = currentParentId();
      const reactionId = addNode('promise-reaction', name, {
        parentId, asyncParentId: parentId, status: 'scheduled', queue: 'microtask',
        detail: 'Réaction Promise enregistrée ; elle s’exécutera dans une microtask après le règlement.'
      });
      const fulfilled = onFulfilled
        ? (value: any) => runExisting(reactionId, onFulfilled, undefined, [value])
        : (value: any) => { startNode(reactionId); finishNode(reactionId, 'returned', value); return value; };
      const rejected = onRejected
        ? (reason: unknown) => runExisting(reactionId, onRejected, undefined, [reason])
        : (reason: unknown) => { startNode(reactionId); finishNode(reactionId, 'rejected', reason); throw reason; };
      return Promise.resolve(promise).then(fulfilled, rejected);
    },
    catch: (name, promise, onRejected) => tracer.then(name, promise, undefined, onRejected),
    finally: (name, promise, onFinally) => {
      const parentId = currentParentId();
      const reactionId = addNode('promise-reaction', name, {
        parentId, asyncParentId: parentId, status: 'scheduled', queue: 'microtask',
        detail: 'Réaction Promise.finally enregistrée.'
      });
      return Promise.resolve(promise).finally(() => runExisting(reactionId, onFinally, undefined, []));
    },
    queueMicrotask: (name, callback) => {
      const parentId = currentParentId();
      const id = addNode('microtask', name, {
        parentId, asyncParentId: parentId, status: 'scheduled', queue: 'microtask',
        detail: 'Microtask ajoutée à la fin de la tâche courante.'
      });
      window.queueMicrotask(() => executeScheduled(id, callback, undefined, []));
    },
    timeout: (name, callback, delayMs = 0, ...args) => {
      const parentId = currentParentId();
      const id = addNode('timer', name, {
        parentId, asyncParentId: parentId, status: 'scheduled', queue: 'task', args: [delayMs, ...args],
        detail: 'Timer programmé ; le callback s’exécutera dans une future tâche.'
      });
      const handle = window.setTimeout(() => {
        scheduledHandles.delete(handleKey('timer', handle));
        const callbackId = addNode('callback', name + ' · callback', {
          parentId: id, asyncParentId: id, triggerId: id, args
        });
        try {
          runExisting(callbackId, callback, undefined, args);
        } finally {
          if (findNode(id)?.status === 'scheduled') finishNode(id, 'returned', 'callback dispatched');
        }
      }, delayMs);
      scheduledHandles.set(handleKey('timer', handle), id);
      return handle;
    },
    clearTimeout: (handle) => {
      window.clearTimeout(handle);
      const id = scheduledHandles.get(handleKey('timer', handle));
      if (id !== undefined) finishNode(id, 'cancelled', 'timer cleared');
      scheduledHandles.delete(handleKey('timer', handle));
    },
    interval: (name, callback, delayMs = 0, ...args) => {
      const parentId = currentParentId();
      const id = addNode('interval', name, {
        parentId, asyncParentId: parentId, status: 'scheduled', queue: 'task', args: [delayMs, ...args],
        detail: 'Intervalle périodique ; chaque tick crée un enfant callback.'
      });
      const handle = window.setInterval(() => {
        const callbackId = addNode('callback', name + ' · tick', { parentId: id, asyncParentId: id, triggerId: id, args });
        runExisting(callbackId, callback, undefined, args);
      }, delayMs);
      scheduledHandles.set(handleKey('interval', handle), id);
      return handle;
    },
    clearInterval: (handle) => {
      window.clearInterval(handle);
      const id = scheduledHandles.get(handleKey('interval', handle));
      if (id !== undefined) finishNode(id, 'cancelled', 'interval cleared');
      scheduledHandles.delete(handleKey('interval', handle));
    },
    requestAnimationFrame: (name, callback) => {
      const parentId = currentParentId();
      const id = addNode('animation-frame', name, {
        parentId, asyncParentId: parentId, status: 'scheduled', queue: 'rendering opportunity',
        detail: 'Callback programmé pour une opportunité de rendu.'
      });
      const handle = window.requestAnimationFrame((timestamp) => {
        scheduledHandles.delete(handleKey('animation-frame', handle));
        executeScheduled(id, callback, undefined, [timestamp]);
      });
      scheduledHandles.set(handleKey('animation-frame', handle), id);
      return handle;
    },
    cancelAnimationFrame: (handle) => {
      window.cancelAnimationFrame(handle);
      const id = scheduledHandles.get(handleKey('animation-frame', handle));
      if (id !== undefined) finishNode(id, 'cancelled', 'animation frame cancelled');
      scheduledHandles.delete(handleKey('animation-frame', handle));
    },
    listen: (target, eventType, name, callback, options) => {
      const parentId = currentParentId();
      const registrationId = addNode('event-listener', name + ' · ' + eventType, {
        parentId, asyncParentId: parentId, status: 'scheduled', queue: 'event dispatch',
        detail: 'Listener attaché ; chaque dispatch crée un enfant callback.'
      });
      const listener: EventListener = function (this: EventTarget, event: Event) {
        const callbackId = addNode('callback', name + ' · ' + event.type, {
          parentId: registrationId, asyncParentId: registrationId, triggerId: registrationId, args: [event]
        });
        const handler = typeof callback === 'function' ? callback : (received: Event) => callback.handleEvent(received);
        runExisting(callbackId, handler, this, [event]);
      };
      target.addEventListener(eventType, listener, options);
      let active = true;
      const remove = () => {
        if (!active) return;
        active = false;
        target.removeEventListener(eventType, listener, options);
        if (findNode(registrationId)?.status === 'scheduled') finishNode(registrationId, 'cancelled', 'listener removed');
        activeListeners.delete(remove);
      };
      activeListeners.add(remove);
      return remove;
    },
    eventLoop: <T>(phase: string, callback: () => T, queue = 'event loop'): T => {
      const parentId = currentParentId();
      const id = addNode('event-loop', phase, {
        parentId, asyncParentId: parentId, queue, phase,
        detail: 'Étape explicite de la boucle d’événements instrumentée par l’application.'
      });
      return runExisting(id, callback, undefined, []);
    },
    runAsync: <T>(name: string, flow: GeneratorFlow<T>, ...args: any[]): Promise<T> => {
      const parentId = currentParentId();
      const rootId = addNode('function', name, {
        parentId, asyncParentId: parentId, args,
        detail: 'Flux asynchrone portable : chaque yield représente un point de suspension.'
      });
      let iterator: Generator<unknown, T, unknown>;
      try {
        iterator = runWithContext(rootId, () => flow(...args));
      } catch (error) {
        finishNode(rootId, 'threw', error);
        return Promise.reject(error);
      }
      return new Promise<T>((resolve, reject) => {
        const advance = (method: 'next' | 'throw', value: unknown, continuationParentId: number, initial = false) => {
          const executionId = initial ? rootId : addNode('continuation', method === 'next' ? 'Reprise après await' : 'Reprise après rejet', {
            parentId: continuationParentId, asyncParentId: continuationParentId, triggerId: continuationParentId,
            phase: 'microtask checkpoint', queue: 'microtask',
            detail: 'Continuation exécutée dans le contexte causal restauré.'
          });
          let step: IteratorResult<unknown, T>;
          try {
            step = runWithContext(executionId, () => iterator[method](value));
          } catch (error) {
            if (!initial) finishNode(executionId, 'threw', error);
            finishNode(rootId, 'threw', error);
            reject(error);
            return;
          }
          if (!initial) finishNode(executionId, 'returned', step.done ? step.value : 'suspended');
          if (step.done) {
            finishNode(rootId, 'returned', step.value);
            resolve(step.value);
            return;
          }
          const yielded = step.value;
          const knownAwaitId = yielded && (typeof yielded === 'object' || typeof yielded === 'function')
            ? promiseNodeIds.get(yielded as object)
            : undefined;
          const awaitId = knownAwaitId ?? addNode('await', 'await · yielded Promise', {
            parentId: executionId, asyncParentId: executionId, status: 'suspended', queue: 'microtask',
            detail: 'Le flux attend la valeur yieldée avant de reprendre.'
          });
          Promise.resolve(yielded).then(
            (resolved) => {
              if (!knownAwaitId) finishNode(awaitId, 'returned', resolved);
              advance('next', resolved, awaitId);
            },
            (error) => {
              if (!knownAwaitId) finishNode(awaitId, 'rejected', error);
              advance('throw', error, awaitId);
            }
          );
        };
        advance('next', undefined, rootId, true);
      });
    },
    snapshot: () => nodes.map((node) => ({ ...node, args: [...node.args] })),
    clear: () => {
      clearSessionMarks();
      Array.from(activeListeners).forEach((remove) => remove());
      scheduledHandles.forEach((id, key) => {
        const [kind, rawHandle] = key.split(':');
        const handle = Number(rawHandle);
        if (kind === 'timer') window.clearTimeout(handle);
        else if (kind === 'interval') window.clearInterval(handle);
        else if (kind === 'animation-frame') window.cancelAnimationFrame(handle);
        void id;
      });
      scheduledHandles.clear();
      nodes = [];
      nextId = 1;
      publish();
    },
    subscribe: (listener) => { listeners.add(listener); return () => listeners.delete(listener); }
  };
  return tracer;
}
