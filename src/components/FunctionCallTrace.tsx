import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, ArrowRight, Braces, Bug, GitBranch, Play, Trash2, Zap } from 'lucide-react';
import type { FrameBoundaryMarker, FramePhaseCategory, FramePhaseEvent, FrameTraceOverlay } from '../types/frameTrace';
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
const KIND_BAR: Record<TraceNodeKind, string> = {
  function: 'bg-indigo-500', promise: 'bg-blue-500', await: 'bg-violet-500',
  'promise-reaction': 'bg-sky-500', continuation: 'bg-violet-600',
  'callback-registration': 'bg-slate-400', callback: 'bg-cyan-500',
  microtask: 'bg-purple-500', timer: 'bg-amber-500', interval: 'bg-orange-500',
  'animation-frame': 'bg-emerald-500', 'event-listener': 'bg-teal-500',
  'event-loop': 'bg-orange-600'
};
type Filter = 'all' | 'functions' | 'async' | 'loop';
type ViewMode = 'graph' | 'timeline' | 'loop' | 'frame';
type SynchronizedCall = { node: TraceNode; startTimeMs: number; endTimeMs: number };
type UnifiedFrameEntry = { id: string; label: string; start: number; end: number; row: number; color: string; node?: TraceNode; phase?: FramePhaseEvent };
type UnifiedFrameLane = { id: string; label: string; items: UnifiedFrameEntry[]; rows: number };
type FrameWindow = { id: string; index: number; marker: FrameBoundaryMarker; start: number; end: number; endReason: 'presented' | 'draw' | 'submitted' | 'next-frame' | 'unobserved'; durationMs: number; phaseEvents: FramePhaseEvent[]; calls: SynchronizedCall[] };
type PositionedNode = { node: TraceNode; x: number; y: number; depth: number };
type GraphEdge = { from: number; to: number; x1: number; y1: number; x2: number; y2: number; relation: 'parent' | 'async' | 'trigger' };
type TimelineItem = { node: TraceNode; lane: string; row: number; start: number; end: number };
type TimelineLane = { id: string; label: string; items: TimelineItem[]; rows: number };

const FRAME_PHASES: { id: FramePhaseCategory; label: string; color: string }[] = [
  { id: 'style', label: 'Style · recalcul des styles', color: 'bg-fuchsia-500' },
  { id: 'layout', label: 'Layout · géométrie', color: 'bg-sky-500' },
  { id: 'paint', label: 'Paint · enregistrement graphique', color: 'bg-amber-500' },
  { id: 'raster', label: 'Raster · tuiles en pixels', color: 'bg-teal-500' },
  { id: 'compositing', label: 'Compositing · commit / composition', color: 'bg-emerald-600' }
];

const TIMELINE_LANES = [
  { id: 'stack', label: 'Call Stack' },
  { id: 'microtasks', label: 'Promises & microtasks' },
  { id: 'tasks', label: 'Tasks & timers' },
  { id: 'events', label: 'Événements & callbacks' },
  { id: 'render', label: 'Rendu & animation' },
  { id: 'loop', label: 'Event Loop' }
];

function statusLabel(status: TraceNode['status']): string {
  return ({ scheduled: 'Planifié', running: 'En cours', suspended: 'Suspendu', returned: 'Terminé', rejected: 'Rejeté', threw: 'Exception', cancelled: 'Annulé' })[status];
}
function statusStyle(status: TraceNode['status']): string {
  if (status === 'returned') return 'text-emerald-700 bg-emerald-50';
  if (status === 'rejected' || status === 'threw') return 'text-rose-700 bg-rose-50';
  if (status === 'suspended' || status === 'scheduled' || status === 'running') return 'text-amber-700 bg-amber-50';
  return 'text-slate-600 bg-slate-100';
}
function timelineLane(node: TraceNode): string {
  if (node.kind === 'function') return 'stack';
  if (['promise', 'await', 'promise-reaction', 'continuation', 'microtask'].includes(node.kind)) return 'microtasks';
  if (node.kind === 'timer' || node.kind === 'interval') return 'tasks';
  if (node.kind === 'callback-registration' || node.kind === 'callback' || node.kind === 'event-listener') return 'events';
  if (node.kind === 'animation-frame') return 'render';
  return 'loop';
}
function getParentName(node: TraceNode, nodes: TraceNode[]): string {
  return nodes.find((item) => item.id === node.parentId)?.name || 'Appel racine';
}
function formatMs(value: number): string {
  return value.toFixed(value < 10 ? 3 : 2) + ' ms';
}
function nodeTime(node: TraceNode): number {
  return node.startedAt ?? node.scheduledAt ?? node.endedAt ?? 0;
}

type FunctionCallTraceProps = { frameTrace?: FrameTraceOverlay | null };

export const FunctionCallTrace: React.FC<FunctionCallTraceProps> = ({ frameTrace = null }) => {
  const [nodes, setNodes] = useState<TraceNode[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [view, setView] = useState<ViewMode>('graph');
  const [query, setQuery] = useState('');
  const [zoom, setZoom] = useState(1);
  const [selectedPhaseId, setSelectedPhaseId] = useState<string | null>(null);
  const [selectedFrameMarkerId, setSelectedFrameMarkerId] = useState<string | null>(null);
  const frameDemoRef = useRef<HTMLDivElement | null>(null);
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
  const selectedPhase = useMemo(() => frameTrace?.phaseEvents.find((event) => event.id === selectedPhaseId) || null, [frameTrace, selectedPhaseId]);
  const selectedFrameMarker = useMemo(() => frameTrace?.frameMarkers.find((event) => event.id === selectedFrameMarkerId) || null, [frameTrace, selectedFrameMarkerId]);
  const selectNode = (id: number | null) => { setSelectedId(id); setSelectedPhaseId(null); setSelectedFrameMarkerId(null); };
  const selectPhase = (id: string) => { setSelectedId(null); setSelectedPhaseId(id); setSelectedFrameMarkerId(null); };
  const selectFrameMarker = (id: string) => { setSelectedId(null); setSelectedPhaseId(null); setSelectedFrameMarkerId(id); };
  const filteredNodes = useMemo(() => nodes.filter((node) => {
    const matchesFilter = filter === 'all'
      || (filter === 'functions' && node.kind === 'function')
      || (filter === 'async' && ['promise', 'await', 'promise-reaction', 'continuation'].includes(node.kind))
      || (filter === 'loop' && ['callback-registration', 'callback', 'microtask', 'timer', 'interval', 'animation-frame', 'event-listener', 'event-loop'].includes(node.kind));
    if (!matchesFilter) return false;
    if (!query.trim()) return true;
    const search = query.trim().toLowerCase();
    return [node.name, KIND_LABEL[node.kind], node.queue, node.phase, node.detail, ...node.args].join(' ').toLowerCase().includes(search);
  }), [nodes, filter, query]);

  const graphNodes = useMemo(() => {
    const keep = new Set(filteredNodes.map((node) => node.id));
    const byId = new Map(nodes.map((node) => [node.id, node]));
    filteredNodes.forEach((node) => {
      let parentId = node.parentId;
      let guard = 0;
      while (parentId !== null && guard++ < nodes.length) {
        if (keep.has(parentId)) break;
        keep.add(parentId);
        parentId = byId.get(parentId)?.parentId ?? null;
      }
    });
    return nodes.filter((node) => keep.has(node.id));
  }, [nodes, filteredNodes]);

  const graph = useMemo(() => {
    const byId = new Map(graphNodes.map((node) => [node.id, node]));
    const childMap = new Map<number, TraceNode[]>();
    graphNodes.forEach((node) => {
      if (node.parentId !== null && byId.has(node.parentId)) {
        const children = childMap.get(node.parentId) || [];
        children.push(node);
        childMap.set(node.parentId, children);
      }
    });
    childMap.forEach((children) => children.sort((a, b) => a.id - b.id));
    const roots = graphNodes.filter((node) => node.parentId === null || !byId.has(node.parentId)).sort((a, b) => a.id - b.id);
    const positions = new Map<number, PositionedNode>();
    let cursorY = 58;
    const nodeWidth = 224 * zoom;
    const nodeHeight = 82 * zoom;
    const xStep = 270 * zoom;
    const yStep = 112 * zoom;
    const visit = (node: TraceNode, depth: number): number => {
      const children = childMap.get(node.id) || [];
      let y: number;
      if (children.length) {
        const childYs = children.map((child) => visit(child, depth + 1));
        y = childYs.reduce((sum, value) => sum + value, 0) / childYs.length;
      } else {
        y = cursorY;
        cursorY += yStep;
      }
      positions.set(node.id, { node, x: 34 + depth * xStep, y, depth });
      return y;
    };
    roots.forEach((root) => {
      if (!positions.has(root.id)) {
        visit(root, 0);
        cursorY += 34 * zoom;
      }
    });
    graphNodes.forEach((node) => {
      if (!positions.has(node.id)) visit(node, 0);
    });
    const laidOut = Array.from(positions.values());
    const maxX = laidOut.reduce((max, item) => Math.max(max, item.x), 0);
    const maxY = laidOut.reduce((max, item) => Math.max(max, item.y), 0);
    const edges: GraphEdge[] = [];
    laidOut.forEach((item) => {
      const parent = item.node.parentId === null ? undefined : positions.get(item.node.parentId);
      if (parent) edges.push({
        from: parent.node.id, to: item.node.id,
        x1: parent.x + nodeWidth, y1: parent.y, x2: item.x, y2: item.y, relation: 'parent'
      });
      const asyncParent = item.node.asyncParentId === null ? undefined : positions.get(item.node.asyncParentId);
      if (asyncParent && item.node.asyncParentId !== item.node.parentId && item.node.asyncParentId !== item.node.triggerId) edges.push({
        from: asyncParent.node.id, to: item.node.id,
        x1: asyncParent.x + nodeWidth, y1: asyncParent.y, x2: item.x, y2: item.y, relation: 'async'
      });
      const trigger = item.node.triggerId === null ? undefined : positions.get(item.node.triggerId);
      if (trigger && item.node.triggerId !== item.node.parentId) edges.push({
        from: trigger.node.id, to: item.node.id,
        x1: trigger.x + nodeWidth, y1: trigger.y, x2: item.x, y2: item.y, relation: 'trigger'
      });
    });
    return {
      nodes: laidOut, edges, nodeWidth, nodeHeight,
      width: Math.max(920, maxX + nodeWidth + 82),
      height: Math.max(390, maxY + nodeHeight / 2 + 54)
    };
  }, [graphNodes, zoom]);

  const relatedIds = useMemo(() => {
    const result = new Set<number>();
    if (selectedId === null) return result;
    const byId = new Map(nodes.map((node) => [node.id, node]));
    let cursor = byId.get(selectedId);
    let guard = 0;
    while (cursor && guard++ < nodes.length) {
      result.add(cursor.id);
      cursor = cursor.parentId === null ? undefined : byId.get(cursor.parentId);
    }
    const queue = [selectedId];
    while (queue.length) {
      const id = queue.shift()!;
      nodes.filter((node) => node.parentId === id).forEach((child) => {
        if (!result.has(child.id)) {
          result.add(child.id);
          queue.push(child.id);
        }
      });
    }
    return result;
  }, [nodes, selectedId]);

  const counts = useMemo(() => ({
    pending: nodes.filter((node) => ['scheduled', 'running', 'suspended'].includes(node.status)).length,
    async: nodes.filter((node) => ['promise', 'await', 'promise-reaction', 'continuation'].includes(node.kind)).length,
    callbacks: nodes.filter((node) => ['callback', 'microtask', 'timer', 'interval', 'animation-frame', 'event-listener'].includes(node.kind)).length,
    errors: nodes.filter((node) => node.status === 'threw' || node.status === 'rejected').length,
    roots: nodes.filter((node) => node.parentId === null).length
  }), [nodes]);

  const allTimes = nodes.flatMap((node) => [node.scheduledAt, node.startedAt, node.endedAt].filter((value): value is number => value !== null));
  const firstTime = allTimes.length ? Math.min(...allTimes) : 0;
  const lastTime = allTimes.length ? Math.max(...allTimes) : firstTime + 1;
  const timelineDuration = Math.max(1, lastTime - firstTime);

  const timeline = useMemo(() => {
    const grouped = new Map<string, TimelineItem[]>();
    TIMELINE_LANES.forEach((lane) => grouped.set(lane.id, []));
    filteredNodes.forEach((node) => {
      const lane = timelineLane(node);
      const list = grouped.get(lane)!;
      const start = nodeTime(node);
      const end = node.endedAt ?? node.startedAt ?? start;
      list.push({ node, lane, row: 0, start, end });
    });
    const lanes: TimelineLane[] = [];
    TIMELINE_LANES.forEach((lane) => {
      const items = (grouped.get(lane.id) || []).sort((a, b) => a.start - b.start || a.node.id - b.node.id);
      if (!items.length) return;
      const rowEnds: number[] = [];
      items.forEach((item) => {
        let row = rowEnds.findIndex((end) => item.start >= end);
        if (row === -1) row = rowEnds.length;
        item.row = row;
        rowEnds[row] = Math.max(item.end, item.start + timelineDuration * 0.008);
      });
      lanes.push({ id: lane.id, label: lane.label, items, rows: Math.max(1, rowEnds.length) });
    });
    return lanes;
  }, [filteredNodes, timelineDuration]);

  const frameSync = useMemo(() => {
    if (!frameTrace || !tracer) return { sessionMatches: false, matchedMarkerCount: 0, calls: [] as SynchronizedCall[] };
    const matchingMarkers = frameTrace.runtimeMarkers.filter((marker) => marker.sessionId === tracer.sessionId);
    const byNode = new Map<number, { scheduled?: number; start?: number; end?: number }>();
    matchingMarkers.forEach((marker) => {
      const entry = byNode.get(marker.nodeId) || {};
      if (marker.phase === 'scheduled') entry.scheduled = entry.scheduled === undefined ? marker.timeMs : Math.min(entry.scheduled, marker.timeMs);
      if (marker.phase === 'start') entry.start = entry.start === undefined ? marker.timeMs : Math.min(entry.start, marker.timeMs);
      if (marker.phase === 'end') entry.end = entry.end === undefined ? marker.timeMs : Math.max(entry.end, marker.timeMs);
      byNode.set(marker.nodeId, entry);
    });
    const calls = nodes.flatMap((node) => {
      const markers = byNode.get(node.id);
      if (!markers) return [];
      const startTimeMs = markers.start ?? markers.scheduled ?? markers.end;
      if (startTimeMs === undefined) return [];
      const endTimeMs = Math.max(startTimeMs, markers.end ?? startTimeMs);
      return [{ node, startTimeMs, endTimeMs }];
    });
    return {
      sessionMatches: frameTrace.runtimeSessionIds.includes(tracer.sessionId) && matchingMarkers.length > 0,
      matchedMarkerCount: calls.length,
      calls
    };
  }, [frameTrace, tracer, nodes]);

  const frameTimeline = useMemo(() => {
    if (!frameTrace || !frameSync.sessionMatches) return null;
    const grouped = new Map<string, UnifiedFrameEntry[]>();
    grouped.set('js', []);
    grouped.set('async', []);
    const phaseLaneDefinitions = new Map<string, { id: string; label: string; order: number }>();
    const phaseOrder = new Map<FramePhaseCategory, number>(FRAME_PHASES.map((phase, index) => [phase.id, index] as const));
    const syncedById = new Map(frameSync.calls.map((call) => [call.node.id, call]));
    filteredNodes.forEach((node) => {
      const call = syncedById.get(node.id);
      if (!call) return;
      const lane = node.kind === 'function' ? 'js' : 'async';
      grouped.get(lane)!.push({
        id: 'node-' + node.id, label: node.name,
        start: call.startTimeMs, end: call.endTimeMs, row: 0,
        color: KIND_BAR[node.kind], node
      });
    });
    frameTrace.phaseEvents.forEach((phase) => {
      if (query.trim() && ![phase.name, phase.category, phase.thread, phase.detail].join(' ').toLowerCase().includes(query.trim().toLowerCase())) return;
      const phaseMeta = FRAME_PHASES.find((item) => item.id === phase.category);
      if (!phaseMeta) return;
      const threadKey = String(phase.processId ?? 'p?') + ':' + String(phase.threadId ?? phase.thread);
      const laneId = 'phase-' + phase.category + '-' + threadKey;
      if (!grouped.has(laneId)) grouped.set(laneId, []);
      phaseLaneDefinitions.set(laneId, {
        id: laneId,
        label: phaseMeta.label + ' · ' + phase.thread,
        order: phaseOrder.get(phase.category) ?? 99
      });
      grouped.get(laneId)!.push({
        id: 'phase-' + phase.id, label: phase.name,
        start: phase.startTimeMs, end: phase.startTimeMs + phase.durationMs,
        row: 0, color: phaseMeta.color, phase
      });
    });
    const definitions = [
      { id: 'js', label: 'JavaScript · fonctions instrumentées', order: -2 },
      { id: 'async', label: 'JavaScript · Promises, callbacks & tâches', order: -1 },
      ...Array.from(phaseLaneDefinitions.values()).sort((a, b) => a.order - b.order || a.label.localeCompare(b.label))
    ];
    const allEntries = Array.from(grouped.values()).flat();
    const markerTimes = frameTrace.frameMarkers.map((marker) => marker.timeMs);
    const allTimes = [...allEntries.flatMap((item) => [item.start, item.end]), ...markerTimes];
    if (!allTimes.length) return { lanes: [] as UnifiedFrameLane[], start: 0, duration: 1, markers: [] as FrameBoundaryMarker[] };
    const start = Math.min(...allTimes);
    const end = Math.max(...allTimes);
    const duration = Math.max(0.1, end - start);
    const lanes: UnifiedFrameLane[] = [];
    definitions.forEach((definition) => {
      const items = (grouped.get(definition.id) || []).sort((a, b) => a.start - b.start || a.end - b.end);
      if (!items.length) return;
      const rowEnds: number[] = [];
      items.forEach((item) => {
        let row = rowEnds.findIndex((previousEnd) => item.start >= previousEnd);
        if (row === -1) row = rowEnds.length;
        item.row = row;
        rowEnds[row] = Math.max(item.end, item.start + duration * 0.003);
      });
      lanes.push({ id: definition.id, label: definition.label, items, rows: Math.max(1, rowEnds.length) });
    });
    return { lanes, start, duration, markers: frameTrace.frameMarkers.filter((marker) => marker.timeMs >= start && marker.timeMs <= end) };
  }, [frameTrace, frameSync, filteredNodes, query]);

  const frameWindows = useMemo(() => {
    if (!frameTrace) return [] as FrameWindow[];
    const begins = frameTrace.frameMarkers.filter((marker) => marker.kind === 'begin').sort((a, b) => a.timeMs - b.timeMs);
    return begins.map((marker, index) => {
      const nextBegin = begins[index + 1]?.timeMs;
      const limit = nextBegin ?? frameTrace.durationMs;
      const candidates = frameTrace.frameMarkers.filter((item) =>
        item.timeMs > marker.timeMs && item.timeMs <= limit && ['present', 'draw', 'submit'].includes(item.kind)
      );
      const endMarker = candidates.find((item) => item.kind === 'present')
        || candidates.find((item) => item.kind === 'draw')
        || candidates.find((item) => item.kind === 'submit')
        || null;
      const endReason: FrameWindow['endReason'] = endMarker
        ? endMarker.kind === 'present' ? 'presented' : endMarker.kind === 'draw' ? 'draw' : 'submitted'
        : nextBegin !== undefined ? 'next-frame' : 'unobserved';
      const end = endMarker?.timeMs ?? nextBegin ?? marker.timeMs;
      const phaseEvents = frameTrace.phaseEvents.filter((phase) =>
        phase.startTimeMs <= end && phase.startTimeMs + phase.durationMs >= marker.timeMs
      );
      const calls = frameSync.calls.filter((call) =>
        call.startTimeMs <= end && call.endTimeMs >= marker.timeMs
      );
      return {
        id: marker.id,
        index: index + 1,
        marker,
        start: marker.timeMs,
        end,
        endReason,
        durationMs: Math.max(0, end - marker.timeMs),
        phaseEvents,
        calls
      };
    });
  }, [frameTrace, frameSync]);
  const selectedFrameWindow = useMemo(() => {
    if (!selectedFrameMarker) return null;
    return frameWindows.filter((frame) => frame.start <= selectedFrameMarker.timeMs)
      .sort((a, b) => b.start - a.start)[0] || null;
  }, [frameWindows, selectedFrameMarker]);
  const frameBuildSteps = useMemo(() => {
    if (!frameTrace) return [];
    const phases = selectedFrameWindow?.phaseEvents ?? frameTrace.phaseEvents;
    const calls = selectedFrameWindow?.calls ?? frameSync.calls;
    const markers = selectedFrameWindow ? frameTrace.frameMarkers.filter((m) => m.timeMs >= selectedFrameWindow.start && m.timeMs <= selectedFrameWindow.end) : frameTrace.frameMarkers;
    const count = (category: FramePhaseCategory) => phases.filter((event) => event.category === category).length;
    const sample = (category: FramePhaseCategory) => phases.find((event) => event.category === category);
    const boundary = (kind: FrameBoundaryMarker['kind']) => markers.find((marker) => marker.kind === kind);
    return [
      { id: 'dom', title: '1. DOM & JavaScript', desc: 'Le script modifie le DOM et les styles', count: calls.length, observed: calls.length > 0, evidence: calls[0]?.node.name ?? 'Aucun appel aligné', thread: 'JavaScript', visual: 'dom' },
      { id: 'style', title: '2. Calcul des styles', desc: 'Cascade CSS, héritage et styles calculés', count: count('style'), observed: count('style') > 0, evidence: sample('style')?.name ?? 'Style non observé', thread: sample('style')?.thread ?? 'Thread non observé', visual: 'style' },
      { id: 'layout', title: '3. Layout', desc: 'Positions et dimensions des boîtes', count: count('layout'), observed: count('layout') > 0, evidence: sample('layout')?.name ?? 'Layout non observé', thread: sample('layout')?.thread ?? 'Thread non observé', visual: 'layout' },
      { id: 'paint', title: '4. Paint', desc: 'Commandes de dessin et zones à repeindre', count: count('paint'), observed: count('paint') > 0, evidence: sample('paint')?.name ?? 'Paint non observé', thread: sample('paint')?.thread ?? 'Thread non observé', visual: 'paint' },
      { id: 'raster', title: '5. Rasterisation', desc: 'Conversion des commandes en pixels / tuiles', count: count('raster'), observed: count('raster') > 0, evidence: sample('raster')?.name ?? 'Raster non observé', thread: sample('raster')?.thread ?? 'Thread non observé', visual: 'raster' },
      { id: 'compositing', title: '6. Composition', desc: 'Assemblage des surfaces et couches', count: count('compositing'), observed: count('compositing') > 0, evidence: sample('compositing')?.name ?? 'Composition non observée', thread: sample('compositing')?.thread ?? 'Thread non observé', visual: 'compositing' },
      { id: 'present', title: '7. Présentation', desc: 'La frame est présentée à l’écran', count: boundary('present') ? 1 : 0, observed: !!boundary('present'), evidence: boundary('present')?.name ?? boundary('draw')?.name ?? boundary('submit')?.name ?? 'FramePresented non observé', thread: boundary('present')?.thread ?? boundary('draw')?.thread ?? boundary('submit')?.thread ?? 'Borne non observée', visual: 'present' }
    ];
  }, [frameTrace, frameSync, selectedFrameWindow]);
  const frameListStart = selectedFrameWindow ? Math.max(0, Math.min(Math.max(0, frameWindows.length - 24), selectedFrameWindow.index - 12)) : 0;
  const navigateFrame = (offset: number) => {
    if (!frameWindows.length) return;
    const currentIndex = selectedFrameWindow?.index ?? 1;
    const target = frameWindows[Math.max(0, Math.min(frameWindows.length - 1, currentIndex - 1 + offset))];
    if (target) selectFrameMarker(target.marker.id);
  };

  const selectedCall = useMemo(() => frameSync.calls.find((call) => call.node.id === selectedId) || null, [frameSync, selectedId]);
  const nearbyPhases = useMemo(() => {
    if (!selectedCall || !frameTrace) return [] as { phase: FramePhaseEvent; deltaMs: number }[];
    return frameTrace.phaseEvents.map((phase) => {
      const phaseEnd = phase.startTimeMs + phase.durationMs;
      const overlaps = phase.startTimeMs <= selectedCall.endTimeMs && phaseEnd >= selectedCall.startTimeMs;
      const deltaMs = overlaps ? 0 : phase.startTimeMs > selectedCall.endTimeMs
        ? phase.startTimeMs - selectedCall.endTimeMs
        : selectedCall.startTimeMs - phaseEnd;
      return { phase, deltaMs };
    }).filter((item) => item.deltaMs <= 50)
      .sort((a, b) => a.deltaMs - b.deltaMs || a.phase.startTimeMs - b.phase.startTimeMs)
      .slice(0, 8);
  }, [selectedCall, frameTrace]);
  const nearbyCall = useMemo(() => {
    if (!selectedPhase) return null;
    return frameSync.calls.map((call) => {
      const overlaps = call.startTimeMs <= selectedPhase.startTimeMs + selectedPhase.durationMs && call.endTimeMs >= selectedPhase.startTimeMs;
      const deltaMs = overlaps ? 0 : selectedPhase.startTimeMs > call.endTimeMs
        ? selectedPhase.startTimeMs - call.endTimeMs
        : call.startTimeMs - (selectedPhase.startTimeMs + selectedPhase.durationMs);
      return { call, deltaMs };
    }).filter((item) => item.deltaMs <= 50)
      .sort((a, b) => a.deltaMs - b.deltaMs || b.call.endTimeMs - a.call.endTimeMs)[0] || null;
  }, [frameSync, selectedPhase]);
  const markerContext = useMemo(() => {
    if (!selectedFrameMarker || !frameTrace) return { phases: [] as FramePhaseEvent[], calls: [] as SynchronizedCall[] };
    const phases = frameTrace.phaseEvents.filter((phase) => Math.abs(phase.startTimeMs - selectedFrameMarker.timeMs) <= 50)
      .sort((a, b) => Math.abs(a.startTimeMs - selectedFrameMarker.timeMs) - Math.abs(b.startTimeMs - selectedFrameMarker.timeMs))
      .slice(0, 6);
    const calls = frameSync.calls.filter((call) => call.startTimeMs <= selectedFrameMarker.timeMs && call.endTimeMs <= selectedFrameMarker.timeMs && selectedFrameMarker.timeMs - call.endTimeMs <= 50)
      .sort((a, b) => b.endTimeMs - a.endTimeMs).slice(0, 4);
    return { phases, calls };
  }, [selectedFrameMarker, frameTrace, frameSync]);

  const runFrameDemo = () => {
    if (!tracer || !frameDemoRef.current) return;
    setSelectedId(null);
    setSelectedPhaseId(null);
    setSelectedFrameMarkerId(null);
    const target = frameDemoRef.current;
    const start = tracer.bind('frameDemo: interaction utilisateur', () => {
      const expanded = target.dataset.expanded !== 'true';
      const updatePreview = tracer.wrap('frameDemo: modifier style, géométrie et pixels', (element: HTMLDivElement, isExpanded: boolean) => {
        element.dataset.expanded = String(isExpanded);
        element.style.width = isExpanded ? 'min(100%, 360px)' : 'min(100%, 250px)';
        element.style.minHeight = isExpanded ? '112px' : '72px';
        element.style.backgroundColor = isExpanded ? '#ddd6fe' : '#cffafe';
        element.style.borderRadius = isExpanded ? '28px' : '12px';
        element.style.boxShadow = isExpanded ? '0 16px 36px rgba(76, 29, 149, .20)' : '0 4px 12px rgba(8, 145, 178, .12)';
        element.style.transform = isExpanded ? 'translate3d(12px, 0, 0)' : 'translate3d(0, 0, 0)';
        element.style.willChange = isExpanded ? 'transform' : 'auto';
        element.textContent = isExpanded ? 'Frame modifiée · géométrie + dessin + transformation' : 'Frame initiale · relancer pour modifier';
      });
      updatePreview(target, expanded);
      const scheduleFrame = tracer.wrap('frameDemo: demander la prochaine frame', () => {
        tracer.requestAnimationFrame('frameDemo: callback requestAnimationFrame', (timestamp) => {
          tracer.eventLoop('frameDemo: callback avant mise à jour visuelle', () => Number(timestamp.toFixed(2)), 'Animation frame callbacks');
        });
      });
      scheduleFrame();
    });
    start();
  };

  const runDemo = () => {
    if (!tracer) return;
    tracer.clear();
    setSelectedId(null);
    setSelectedPhaseId(null);
    setSelectedFrameMarkerId(null);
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
    setSelectedId(1);
    void flow.catch(() => undefined);
  };

  const clear = () => {
    tracer?.clear();
    setSelectedId(null);
    setSelectedPhaseId(null);
    setSelectedFrameMarkerId(null);
    setQuery('');
  };

  const codeSample = [
    "const trace = window.__RUNTIME_ATLAS_TRACE__;",
    "",
    "const flow = trace.runAsync('loadFlow', function* (id) {",
    "  const user = yield trace.await('fetch user', fetchUser(id));",
    "  return trace.wrap('buildView', buildView)(user);",
    "});",
    "",
    "trace.then('normalize response', request, normalize);",
    "trace.catch('fallback', request, recover);",
    "trace.queueMicrotask('flush state', flushState);",
    "trace.timeout('refresh timer', refresh, 50);",
    "trace.requestAnimationFrame('render frame', render);",
    "trace.listen(button, 'click', 'onClick', handleClick);"
  ].join('\n');

  const viewOptions: { id: ViewMode; label: string; helper: string }[] = [
    { id: 'graph', label: 'Graphe causal', helper: 'Qui déclenche quoi ?' },
    { id: 'timeline', label: 'Chronologie', helper: 'Quand chaque tâche s’exécute ?' },
    { id: 'loop', label: 'Event Loop', helper: 'Dans quelle file passe-t-elle ?' },
    { id: 'frame', label: 'Frame synchronisée', helper: 'Appels JS + Style / Layout / Paint / GPU' }
  ];

  const eventColumns = [
    { id: 'stack', title: '1 · Pile d’exécution', subtitle: 'Le JavaScript actuellement exécuté', nodes: filteredNodes.filter((node) => node.kind === 'function') },
    { id: 'tasks', title: '2 · File des tâches', subtitle: 'Timers et événements à distribuer', nodes: filteredNodes.filter((node) => ['timer', 'interval', 'callback-registration', 'callback', 'event-listener'].includes(node.kind)) },
    { id: 'microtasks', title: '3 · File des microtasks', subtitle: 'Réactions Promise et continuations', nodes: filteredNodes.filter((node) => ['promise', 'await', 'promise-reaction', 'continuation', 'microtask'].includes(node.kind)) },
    { id: 'render', title: '4 · Opportunité de rendu', subtitle: 'requestAnimationFrame et rendu annoté', nodes: filteredNodes.filter((node) => node.kind === 'animation-frame' || (node.kind === 'event-loop' && /render/i.test((node.phase || '') + ' ' + (node.queue || '')))) }
  ];

  return (
    <section data-frame-capture-ui="true" className="rounded-2xl border border-slate-200 bg-white p-4 md:p-6 space-y-5">
      <div className="flex flex-col xl:flex-row xl:items-end xl:justify-between gap-4">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-violet-700"><GitBranch className="h-3.5 w-3.5"/>JavaScript · Async causality</div>
          <h3 className="font-display text-xl md:text-2xl font-bold text-slate-950 mt-1">Visualiseur d’exécution asynchrone</h3>
          <p className="text-sm text-slate-500 mt-1 max-w-3xl">Suivez le parcours d’un appel, ses Promises, ses suspensions, ses callbacks et les files de l’Event Loop. Sélectionnez un nœud pour isoler toute sa chaîne causale.</p>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          <button type="button" onClick={runDemo} disabled={!tracer} className="inline-flex items-center gap-2 rounded-lg bg-violet-700 px-3.5 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-violet-800 disabled:opacity-50"><Play className="h-3.5 w-3.5"/>Lancer la démo complète</button>
          <button type="button" onClick={clear} disabled={!nodes.length} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-40"><Trash2 className="h-3.5 w-3.5"/>Effacer</button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-[10px] font-bold text-slate-700"><Activity className="h-3.5 w-3.5"/>Contexte asynchrone</span>
          {tracer?.contextMode === 'native-async-context'
            ? <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-[10px] font-semibold text-emerald-800">AsyncContext natif détecté</span>
            : <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[10px] font-semibold text-amber-800">Fallback explicite</span>}
          <span className="text-[10px] text-slate-500">Aucune modification globale de Promise ou des API natives.</span>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[10px] text-slate-500">
          <span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-indigo-500"/>Synchrone</span>
          <span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-violet-500"/>Promise / await</span>
          <span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-amber-500"/>Tâche</span>
          <span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-emerald-500"/>Rendu</span>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2">
        <div className="rounded-xl border border-slate-100 bg-slate-50 p-3"><div className="text-[10px] text-slate-500">Événements</div><div className="font-mono text-2xl font-bold text-slate-950">{nodes.length}</div></div>
        <div className="rounded-xl border border-slate-100 bg-slate-50 p-3"><div className="text-[10px] text-slate-500">Racines</div><div className="font-mono text-2xl font-bold text-slate-950">{counts.roots}</div></div>
        <div className="rounded-xl border border-slate-100 bg-slate-50 p-3"><div className="text-[10px] text-slate-500">Promises / await</div><div className="font-mono text-2xl font-bold text-slate-950">{counts.async}</div></div>
        <div className="rounded-xl border border-slate-100 bg-slate-50 p-3"><div className="text-[10px] text-slate-500">Tâches / callbacks</div><div className="font-mono text-2xl font-bold text-slate-950">{counts.callbacks}</div></div>
        <div className="rounded-xl border border-slate-100 bg-slate-50 p-3"><div className="text-[10px] text-slate-500">En attente / erreurs</div><div className="font-mono text-2xl font-bold text-slate-950">{counts.pending} / {counts.errors}</div></div>
      </div>

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {viewOptions.map((item) => (
            <button key={item.id} type="button" onClick={() => setView(item.id)} aria-pressed={view === item.id}
              className={'rounded-xl border px-3.5 py-2 text-left transition-colors ' + (view === item.id ? 'border-violet-300 bg-violet-50 text-violet-950 shadow-sm' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50')}>
              <span className="block text-xs font-bold">{item.label}</span>
              <span className="block text-[9px] opacity-70 mt-0.5">{item.helper}</span>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative">
            <span className="sr-only">Rechercher un événement</span>
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Rechercher un appel…" className="w-full sm:w-56 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 outline-none focus:border-violet-400 focus:ring-2 focus:ring-violet-100"/>
          </label>
          <div className="flex flex-wrap gap-1">
            {([{id:'all',label:'Tout'},{id:'functions',label:'Fonctions'},{id:'async',label:'Promises'},{id:'loop',label:'Tâches'}] as {id:Filter;label:string}[]).map((item) => (
              <button key={item.id} type="button" onClick={() => setFilter(item.id)} aria-pressed={filter === item.id} className={'rounded-lg px-2.5 py-2 text-[10px] font-semibold ' + (filter === item.id ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200')}>{item.label}</button>
            ))}
          </div>
        </div>
      </div>

      {view === 'frame' && (
        <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div><p className="text-xs font-bold text-slate-900">Déclencher une vraie mise à jour visuelle</p><p className="mt-1 text-[10px] leading-relaxed text-slate-600">Cette carte modifie le DOM réel : largeur et hauteur (Layout), fond et ombre (Paint), transformation (candidat Compositing). Chrome DevTools enregistrera les phases effectivement exécutées.</p></div>
            <button type="button" onClick={runFrameDemo} disabled={!tracer} className="shrink-0 rounded-lg bg-sky-700 px-3 py-2.5 text-xs font-semibold text-white hover:bg-sky-800 disabled:opacity-50">Générer une frame réelle</button>
          </div>
          <div className="mt-3 rounded-xl border border-slate-200 bg-white p-3">
            <div ref={frameDemoRef} data-expanded="false" className="flex max-w-full items-center justify-center rounded-xl border border-sky-200 px-4 py-4 text-center text-xs font-semibold text-sky-950 shadow-sm transition-none" style={{ width: 'min(100%, 250px)', minHeight: '72px', backgroundColor: '#cffafe', boxShadow: '0 4px 12px rgba(8, 145, 178, .12)', transform: 'translate3d(0, 0, 0)', willChange: 'auto' }}>Frame initiale · relancer pour modifier</div>
          </div>
        </div>
      )}

      {nodes.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-10 text-center space-y-3">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-violet-100 text-violet-700"><Braces className="h-6 w-6"/></div>
          <p className="text-base font-bold text-slate-900">Le visualiseur est prêt</p>
          <p className="text-sm text-slate-500 max-w-2xl mx-auto">Lancez la démo pour construire un graphe réel avec embranchements, attentes, reprises, rejets, microtasks, timer, événement et requestAnimationFrame. Vous pourrez ensuite tracer vos propres fonctions avec l’API Runtime Atlas.</p>
          <button type="button" onClick={runDemo} disabled={!tracer} className="inline-flex items-center gap-2 rounded-lg bg-violet-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-violet-800 disabled:opacity-50"><Play className="h-3.5 w-3.5"/>Voir un exemple d’exécution</button>
        </div>
      ) : filteredNodes.length === 0 && view !== 'frame' ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
          <p className="text-sm font-bold text-slate-800">Aucun événement ne correspond à cette recherche</p>
          <p className="mt-1 text-xs text-slate-500">Modifiez le texte ou réinitialisez les filtres pour retrouver les appels tracés.</p>
          <button type="button" onClick={() => { setQuery(''); setFilter('all'); }} className="mt-3 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100">Réinitialiser la recherche</button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 2xl:grid-cols-12 gap-4 items-start">
            <div className="2xl:col-span-9 min-w-0 rounded-2xl border border-slate-200 bg-white overflow-hidden">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
                <div>
                  <h4 className="text-sm font-bold text-slate-900">
                    {view === 'graph' ? 'Graphe des dépendances et de la causalité' : view === 'timeline' ? 'Chronologie multi-files' : view === 'loop' ? 'Parcours dans la boucle d’événements' : 'Construction réelle d’une frame · chronologie unifiée'}
                  </h4>
                  <p className="text-[10px] text-slate-500 mt-0.5">
                    {view === 'graph' ? 'Liens pleins : parent causal · pointillés bleus : contexte asynchrone · tirets orange : déclencheur.' : view === 'timeline' ? 'Chaque ligne représente une famille d’exécution ; les barres sont positionnées selon les horodatages mesurés.' : view === 'loop' ? 'Vue pédagogique des files concernées par les événements effectivement tracés.' : 'Les appels sont réalignés avec les événements internes du navigateur grâce aux marqueurs User Timing de la même session.'}
                  </p>
                </div>
                {view !== 'loop' && <div className="flex items-center gap-1.5 self-end sm:self-auto">
                  <button type="button" onClick={() => setZoom((value) => Math.max(0.7, Number((value - 0.1).toFixed(1))))} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50" aria-label="Dézoomer">−</button>
                  <span className="min-w-12 text-center font-mono text-[10px] text-slate-500">{Math.round(zoom * 100)}%</span>
                  <button type="button" onClick={() => setZoom((value) => Math.min(1.6, Number((value + 0.1).toFixed(1))))} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50" aria-label="Zoomer">+</button>
                  <button type="button" onClick={() => setZoom(1)} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[10px] text-slate-500 hover:bg-slate-50">100 %</button>
                </div>}
              </div>

              {view === 'graph' && (
                <div className="p-3">
                  <div className="flex flex-wrap gap-x-4 gap-y-1 px-1 pb-3 text-[10px] text-slate-500">
                    <span><i className="inline-block h-2 w-2 rounded-full bg-indigo-500 mr-1.5"/>Fonction</span>
                    <span><i className="inline-block h-2 w-2 rounded-full bg-violet-500 mr-1.5"/>Promise / await</span>
                    <span><i className="inline-block h-2 w-2 rounded-full bg-cyan-500 mr-1.5"/>Callback</span>
                    <span><i className="inline-block h-2 w-2 rounded-full bg-amber-500 mr-1.5"/>Timer / tâche</span>
                    <span><i className="inline-block h-2 w-2 rounded-full bg-emerald-500 mr-1.5"/>Rendu</span>
                  </div>
                  <div className="max-h-[720px] min-h-[420px] overflow-auto rounded-xl border border-slate-200 bg-slate-50 blueprint-grid">
                    <div className="relative" style={{ width: graph.width, height: graph.height }}>
                      <svg className="absolute inset-0 pointer-events-none" width={graph.width} height={graph.height} viewBox={'0 0 ' + graph.width + ' ' + graph.height} aria-label="Liens de causalité entre les appels">
                        <defs>
                          <marker id="trace-arrow" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6" fill="none" stroke="#94a3b8" strokeWidth="1.2"/></marker>
                          <marker id="trace-arrow-active" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6" fill="none" stroke="#7c3aed" strokeWidth="1.4"/></marker>
                        </defs>
                        {graph.edges.map((edge) => {
                          const active = selectedId !== null && relatedIds.has(edge.from) && relatedIds.has(edge.to);
                          const middle = (edge.x1 + edge.x2) / 2;
                          return <path key={edge.relation + '-' + edge.from + '-' + edge.to}
                            d={'M ' + edge.x1 + ' ' + edge.y1 + ' C ' + middle + ' ' + edge.y1 + ', ' + middle + ' ' + edge.y2 + ', ' + edge.x2 + ' ' + edge.y2}
                            fill="none" stroke={active ? '#7c3aed' : edge.relation === 'trigger' ? '#d97706' : edge.relation === 'async' ? '#0284c7' : '#a8b4c5'}
                            strokeWidth={active ? 2.4 : 1.5} strokeDasharray={edge.relation === 'trigger' ? '5 5' : edge.relation === 'async' ? '2 4' : undefined}
                            opacity={selectedId !== null && !active ? 0.22 : 0.9} markerEnd={active ? 'url(#trace-arrow-active)' : 'url(#trace-arrow)'}/>;
                        })}
                      </svg>
                      {graph.nodes.map(({ node, x, y }) => {
                        const isSelected = selectedId === node.id;
                        const isRelated = selectedId === null || relatedIds.has(node.id);
                        const parent = nodes.find((item) => item.id === node.parentId);
                        const left = x;
                        const top = y - graph.nodeHeight / 2;
                        return <button key={node.id} type="button" onClick={() => selectNode(node.id)} aria-pressed={isSelected}
                          title={node.name + ' · ' + KIND_LABEL[node.kind] + ' · ' + statusLabel(node.status)}
                          className={'absolute z-10 rounded-xl border bg-white p-2.5 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md ' + (isSelected ? 'border-violet-500 ring-2 ring-violet-200 shadow-md' : 'border-slate-200 hover:border-violet-300') + (isRelated ? '' : ' opacity-25')}
                          style={{ left, top, width: graph.nodeWidth, minHeight: graph.nodeHeight }}>
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span className="shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[9px] text-slate-500">#{node.id}</span>
                            <span className={'min-w-0 truncate rounded-md border px-1.5 py-0.5 text-[9px] font-bold ' + KIND_STYLE[node.kind]}>{KIND_LABEL[node.kind]}</span>
                            <span className={'ml-auto shrink-0 rounded-full px-1.5 py-0.5 text-[8px] font-bold ' + statusStyle(node.status)}>{statusLabel(node.status)}</span>
                          </div>
                          <div className="mt-2 truncate text-[11px] font-bold text-slate-900">{node.name}</div>
                          <div className="mt-1 flex min-w-0 items-center justify-between gap-2 text-[9px] text-slate-500">
                            <span className="truncate">{node.queue || (parent ? 'Enfant de #' + parent.id : 'Point de départ')}</span>
                            <span className="shrink-0 font-mono">{node.durationMs === null ? '—' : node.durationMs.toFixed(2) + ' ms'}</span>
                          </div>
                        </button>;
                      })}
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500">
                    <span>{graph.nodes.length} nœuds affichés · {graph.edges.filter((edge) => edge.relation === 'parent').length} relations parent-enfant · {graph.edges.filter((edge) => edge.relation === 'async').length} contextes async · {graph.edges.filter((edge) => edge.relation === 'trigger').length} déclencheurs</span>
                    <span>Survolez un nœud pour son résumé ; cliquez pour isoler sa chaîne causale.</span>
                  </div>
                </div>
              )}

              {view === 'timeline' && (
                <div className="p-3">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500">
                    <span>Origine : premier événement tracé · durée couverte : <strong className="font-mono text-slate-700">{formatMs(timelineDuration)}</strong></span>
                    <span>{filteredNodes.length} événements dans la chronologie</span>
                  </div>
                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <div style={{ minWidth: Math.round(1040 * zoom) }}>
                      <div className="flex bg-slate-50">
                        <div className="w-40 shrink-0 border-r border-slate-200 px-3 py-2 text-[9px] font-bold uppercase tracking-wide text-slate-500">File / contexte</div>
                        <div className="relative h-9 flex-1 border-b border-slate-200">
                          {[0, 1, 2, 3, 4].map((tick) => <div key={tick} className="absolute top-0 h-full border-l border-slate-200" style={{ left: (tick * 25) + '%' }}>
                            <span className="absolute left-1 top-2 whitespace-nowrap font-mono text-[9px] text-slate-500">+{(timelineDuration * tick / 4).toFixed(2)} ms</span>
                          </div>)}
                        </div>
                      </div>
                      {timeline.map((lane) => (
                        <div key={lane.id} className="border-b border-slate-100 last:border-b-0">
                          <div className="flex bg-white">
                            <div className="w-40 shrink-0 border-r border-slate-100 px-3 py-2.5">
                              <p className="text-[10px] font-bold text-slate-800">{lane.label}</p>
                              <p className="mt-0.5 text-[9px] text-slate-400">{lane.items.length} événement(s)</p>
                            </div>
                            <div className="min-w-0 flex-1">
                              {Array.from({ length: lane.rows }, (_, row) => <div key={row} className="relative h-9 border-b border-slate-50 last:border-b-0" style={{ backgroundImage: 'linear-gradient(to right, rgba(148,163,184,.16) 1px, transparent 1px)', backgroundSize: '25% 100%' }}>
                                {lane.items.filter((item) => item.row === row).map((item) => {
                                  const start = Math.max(0, item.start - firstTime);
                                  const end = Math.max(start, item.end - firstTime);
                                  const left = Math.min(99.5, (start / timelineDuration) * 100);
                                  const width = Math.max(0.7, ((end - start) / timelineDuration) * 100);
                                  const active = selectedId === item.node.id;
                                  return <button key={item.node.id} type="button" onClick={() => selectNode(item.node.id)} title={'#' + item.node.id + ' ' + item.node.name + ' · ' + formatMs(item.end - item.start)}
                                    className={'absolute top-1.5 h-6 overflow-hidden rounded-md px-1.5 text-left text-[9px] font-semibold text-white shadow-sm transition-all hover:brightness-110 ' + KIND_BAR[item.node.kind] + (active ? ' ring-2 ring-violet-900 ring-offset-1 z-10' : '')}
                                    style={{ left: left + '%', width: width + '%', minWidth: '7px' }}>
                                    <span className="block truncate leading-6">{item.node.name}</span>
                                  </button>;
                                })}
                              </div>)}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-3 text-[10px] text-slate-500">
                    <span>Les barres sont positionnées avec les timestamps réellement enregistrés.</span>
                    <span>Une tâche planifiée sans callback exécuté apparaît comme un marqueur très court.</span>
                    <span>Les durées de Promise en attente ne correspondent pas au temps CPU du Call Stack.</span>
                  </div>
                </div>
              )}

              {view === 'frame' && (
                <div className="p-3 space-y-3">
                  {!frameTrace && <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
                    <p className="text-sm font-bold text-slate-900">Aucune trace de construction de frame importée</p>
                    <p className="mx-auto mt-1 max-w-2xl text-xs leading-relaxed text-slate-500">Dans ce même onglet, ouvrez Chrome DevTools → Performance et démarrez Record. Cliquez sur « Générer une frame réelle » (ou lancez la démo asynchrone), arrêtez l’enregistrement puis importez le JSON dans « Capture réelle du rendu ».</p>
                  </div>}
                  {frameTrace && !frameSync.sessionMatches && <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                    <p className="text-xs font-bold text-amber-950">Les deux traces ne sont pas synchronisées</p>
                    <p className="mt-1 text-[11px] leading-relaxed text-amber-900">{frameTrace.phaseEvents.length} événements de rendu ont été décodés dans « {frameTrace.sourceName} », mais aucun marqueur Runtime Atlas de la session actuelle n’a été retrouvé. Aucune superposition temporelle approximative n’est affichée. Refaites l’enregistrement dans ce même onglet, avec la démo lancée pendant que DevTools enregistre.</p>
                  </div>}
                  {frameTrace && frameSync.sessionMatches && frameTrace.phaseEvents.length === 0 && <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-[11px] text-amber-900">Les appels JavaScript sont synchronisés ({frameSync.matchedMarkerCount} nœuds), mais cette trace ne contient aucun événement Style, Layout, Paint, Raster ou Compositing exploitable. Vérifiez les catégories capturées dans DevTools Performance.</div>}
                  {frameTrace && frameSync.sessionMatches && frameTrace.phaseEvents.length > 0 && frameTimeline && <>
                  {frameTrace && frameSync.sessionMatches && frameBuildSteps.length > 0 && (
                    <section className="rounded-2xl border border-sky-200 bg-white p-3 sm:p-4 space-y-3" aria-label="Étapes visuelles de construction d'une frame">
                      <div className="flex flex-wrap items-start justify-between gap-2"><div><h4 className="text-sm font-bold text-slate-950">Anatomie visuelle d’une frame</h4><p className="mt-1 text-[10px] text-slate-500">Schéma de chaque étape ; les compteurs et états proviennent de la trace importée.</p></div><span className="rounded-full bg-slate-100 px-2.5 py-1 text-[9px] font-semibold text-slate-600">{selectedFrameWindow ? 'Frame #' + selectedFrameWindow.index : 'Toute la trace'}</span></div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2">
                        {frameBuildSteps.map((step, index) => <article key={step.id} className={'min-w-0 overflow-hidden rounded-xl border p-3 ' + (step.observed ? 'border-emerald-200 bg-emerald-50/30' : 'border-slate-200 bg-slate-50/70')}>
                          <div className="flex items-start justify-between gap-2"><p className="text-[11px] font-bold text-slate-900">{step.title}</p><span className={'shrink-0 rounded-full px-1.5 py-0.5 text-[8px] font-bold ' + (step.observed ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600')}>{step.observed ? 'Observé' : 'Non observé'}</span></div>
                          <div className="my-3 flex h-24 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white p-2" role="img" aria-label={'Schéma : ' + step.title}>
                            {step.visual === 'dom' && <><div className="flex flex-col items-center gap-1"><span className="rounded border border-violet-300 bg-violet-50 px-3 py-1 text-[8px]">document</span><span className="h-2 border-l border-slate-400"/><div className="flex gap-1"><span className="rounded border bg-sky-50 px-2 py-2 text-[8px]">div</span><span className="rounded border-2 border-cyan-500 bg-cyan-50 px-2 py-2 text-[8px]">élément</span><span className="rounded border bg-slate-50 px-2 py-2 text-[8px]">div</span></div></div></>}
                            {step.visual === 'style' && <><div className="space-y-1 rounded border bg-slate-50 p-2 text-[8px]"><p>CSS rules</p><p className="text-pink-600">color: blue;</p><p className="text-pink-600">padding: 12px;</p></div><span className="text-slate-400">→</span><div className="rounded-lg border-2 border-pink-400 bg-pink-100 px-4 py-4 text-[8px]">computed</div></>}
                            {step.visual === 'layout' && <div className="rounded border-2 border-sky-500 bg-sky-100 p-2"><div className="flex h-12 w-28 items-center justify-center border border-dashed border-sky-700 bg-white text-[8px] text-sky-900">width × height</div><div className="mt-1 flex justify-between text-[7px] text-sky-700"><span>x: 120</span><span>y: 48</span></div></div>}
                            {step.visual === 'paint' && <div className="relative h-16 w-32 rounded border border-amber-400 bg-amber-50"><div className="absolute left-3 top-3 h-7 w-10 rounded bg-amber-300"/><div className="absolute right-3 top-3 h-7 w-7 rounded-full bg-orange-400"/><div className="absolute bottom-1 left-3 right-3 h-1 rounded bg-amber-600"/></div>}
                            {step.visual === 'raster' && <div className="grid grid-cols-4 gap-1">{Array.from({length:12},(_,i)=><span key={i} className={'h-5 w-5 rounded-sm border border-teal-600 ' + ([1,5,6,10].includes(i)?'bg-teal-500':'bg-teal-100')}/>)}</div>}
                            {step.visual === 'compositing' && <div className="relative h-16 w-36"><div className="absolute bottom-0 left-1 h-10 w-24 rounded border border-emerald-700 bg-emerald-100"/><div className="absolute bottom-2 left-5 h-10 w-24 rounded border border-emerald-700 bg-emerald-200"/><div className="absolute bottom-4 left-9 h-10 w-24 rounded border-2 border-emerald-700 bg-emerald-300"/></div>}
                            {step.visual === 'present' && <div className="rounded-lg border-2 border-emerald-600 bg-emerald-50 p-2"><div className="flex h-12 w-28 items-center justify-center rounded bg-emerald-200 text-lg font-bold text-emerald-800">✓</div><div className="mx-auto mt-1 h-1 w-10 rounded bg-slate-400"/></div>}
                          </div>
                          <p className="min-h-8 text-[9px] leading-relaxed text-slate-600">{step.desc}</p><div className="mt-2 flex items-center justify-between gap-2"><span className="font-mono text-[10px] font-bold text-slate-900">{step.count} événement(s)</span><span className="text-[8px] text-slate-400">{index + 1}/7</span></div><p className="mt-1 truncate text-[9px] font-semibold text-slate-700" title={step.evidence}>{step.evidence}</p><p className="mt-0.5 truncate text-[8px] text-slate-400" title={step.thread}>{step.thread}</p>
                        </article>)}
                      </div>
                      <p className="text-[9px] leading-relaxed text-slate-500">Les vignettes sont des schémas pédagogiques, pas des captures internes du GPU. « Non observé » signifie que l’événement manque dans l’export ou la fenêtre sélectionnée ; certaines étapes peuvent être regroupées, omises ou exécutées en parallèle.</p>
                    </section>
                  )}
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                      <div className="rounded-lg border border-slate-100 bg-slate-50 p-3"><p className="text-[9px] text-slate-500">Appels JavaScript alignés</p><p className="mt-1 font-mono text-xl font-bold text-slate-950">{frameSync.matchedMarkerCount}</p></div>
                      <div className="rounded-lg border border-slate-100 bg-slate-50 p-3"><p className="text-[9px] text-slate-500">Événements de rendu</p><p className="mt-1 font-mono text-xl font-bold text-slate-950">{frameTrace.phaseEvents.length}</p></div>
                      <div className="rounded-lg border border-slate-100 bg-slate-50 p-3"><p className="text-[9px] text-slate-500">Durée de la chronologie</p><p className="mt-1 font-mono text-xl font-bold text-slate-950">{formatMs(frameTimeline.duration)}</p></div>
                      <div className="rounded-lg border border-slate-100 bg-slate-50 p-3"><p className="text-[9px] text-slate-500">Threads Chromium</p><p className="mt-1 font-mono text-xl font-bold text-slate-950">{new Set(frameTrace.phaseEvents.map((phase) => String(phase.processId) + ':' + String(phase.threadId))).size}</p></div>
                      <div className="rounded-lg border border-slate-100 bg-slate-50 p-3"><p className="text-[9px] text-slate-500">Frames délimitées</p><p className="mt-1 font-mono text-xl font-bold text-slate-950">{frameWindows.length}</p></div>
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 px-1 text-[10px] text-slate-500">
                      <span><i className="mr-1.5 inline-block h-2 w-2 rounded-full bg-indigo-500"/>JavaScript</span>
                      <span><i className="mr-1.5 inline-block h-2 w-2 rounded-full bg-fuchsia-500"/>Style</span>
                      <span><i className="mr-1.5 inline-block h-2 w-2 rounded-full bg-sky-500"/>Layout</span>
                      <span><i className="mr-1.5 inline-block h-2 w-2 rounded-full bg-amber-500"/>Paint</span>
                      <span><i className="mr-1.5 inline-block h-2 w-2 rounded-full bg-teal-500"/>Raster</span>
                      <span><i className="mr-1.5 inline-block h-2 w-2 rounded-full bg-emerald-600"/>Compositing</span>
                    </div>
                    {frameWindows.length > 0 && <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[10px] font-semibold text-slate-600">Cycles BeginFrame détectés · {frameWindows.length}</span>
                        <div className="flex items-center gap-1.5">
                          <button type="button" onClick={() => navigateFrame(-1)} disabled={!selectedFrameWindow || selectedFrameWindow.index <= 1} className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[9px] font-semibold text-slate-600 disabled:opacity-40">Frame précédente</button>
                          <button type="button" onClick={() => navigateFrame(1)} disabled={!selectedFrameWindow || selectedFrameWindow.index >= frameWindows.length} className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[9px] font-semibold text-slate-600 disabled:opacity-40">Frame suivante</button>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                      {frameWindows.slice(frameListStart, frameListStart + 24).map((frame) => <button key={frame.id} type="button" onClick={() => selectFrameMarker(frame.marker.id)} className={'rounded-md border px-2.5 py-1.5 text-left ' + (selectedFrameWindow?.id === frame.id ? 'border-violet-400 bg-violet-50 text-violet-950' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50')}><span className="block text-[10px] font-bold">Frame #{frame.index}</span><span className="font-mono text-[9px]">{frame.endReason === 'unobserved' ? 'borne absente' : formatMs(frame.durationMs)} · {frame.phaseEvents.length} phases</span></button>)}
                      {frameWindows.length > 24 && <span className="self-center text-[9px] text-slate-400">Affichage {frameListStart + 1}–{Math.min(frameListStart + 24, frameWindows.length)} sur {frameWindows.length}</span>}
                      </div>
                    </div>}
                    <div className="flex flex-wrap gap-1.5">
                      {frameTimeline.markers.slice(0, 40).map((marker) => <button key={marker.id} type="button" onClick={() => selectFrameMarker(marker.id)} title={marker.thread + ' · ' + formatMs(marker.timeMs)} className={'rounded-md border px-2 py-1 text-[9px] font-semibold transition-colors ' + (selectedFrameMarkerId === marker.id ? 'border-violet-400 bg-violet-50 text-violet-900' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50')}><span className="font-mono">+{marker.timeMs.toFixed(2)} ms</span> · {marker.name}</button>)}
                      {frameTimeline.markers.length > 40 && <span className="self-center text-[9px] text-slate-400">+ {frameTimeline.markers.length - 40} marqueurs supplémentaires</span>}
                    </div>
                    <div className="overflow-x-auto rounded-xl border border-slate-200">
                      <div style={{ minWidth: Math.round(1120 * zoom) }}>
                        <div className="flex bg-slate-50">
                          <div className="w-56 shrink-0 border-r border-slate-200 px-3 py-2 text-[9px] font-bold uppercase tracking-wide text-slate-500">Thread / étape</div>
                          <div className="relative h-9 flex-1 border-b border-slate-200">
                            {[0, 1, 2, 3, 4].map((tick) => <div key={tick} className="absolute top-0 h-full border-l border-slate-200" style={{ left: (tick * 25) + '%' }}><span className="absolute left-1 top-2 whitespace-nowrap font-mono text-[9px] text-slate-500">+{(frameTimeline.duration * tick / 4).toFixed(2)} ms</span></div>)}
                          </div>
                        </div>
                        {frameTimeline.lanes.map((lane) => <div key={lane.id} className="flex border-b border-slate-100 last:border-b-0">
                          <div className="w-56 shrink-0 border-r border-slate-100 bg-white px-3 py-2.5"><p className="text-[10px] font-bold text-slate-800">{lane.label}</p><p className="mt-0.5 text-[9px] text-slate-400">{lane.items.length} événement(s)</p></div>
                          <div className="min-w-0 flex-1">
                            {Array.from({ length: lane.rows }, (_, row) => <div key={row} className="relative h-9 border-b border-slate-50 last:border-b-0" style={{ backgroundImage: 'linear-gradient(to right, rgba(148,163,184,.16) 1px, transparent 1px)', backgroundSize: '25% 100%' }}>
                              {selectedFrameWindow && <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 z-0 border-x border-violet-300 bg-violet-100/35" style={{ left: Math.max(0, ((selectedFrameWindow.start - frameTimeline.start) / frameTimeline.duration) * 100) + '%', width: Math.max(0, ((selectedFrameWindow.end - selectedFrameWindow.start) / frameTimeline.duration) * 100) + '%' }} />}
                              {row === 0 && frameTimeline.markers.map((marker) => <div key={marker.id} aria-hidden="true" title={marker.name + ' · ' + formatMs(marker.timeMs)} className={'pointer-events-none absolute inset-y-0 z-0 border-l ' + (selectedFrameMarkerId === marker.id ? 'border-violet-600 border-l-2' : marker.kind === 'begin' ? 'border-slate-400 border-dashed' : marker.kind === 'present' ? 'border-emerald-500' : 'border-slate-300')} style={{ left: Math.max(0, Math.min(99.9, ((marker.timeMs - frameTimeline.start) / frameTimeline.duration) * 100)) + '%' }} />)}
                              {lane.items.filter((item) => item.row === row).map((item) => {
                                const left = Math.max(0, Math.min(99.5, ((item.start - frameTimeline.start) / frameTimeline.duration) * 100));
                                const width = Math.max(0.45, ((Math.max(item.end, item.start) - item.start) / frameTimeline.duration) * 100);
                                return <button key={item.id} type="button" onClick={() => {
                                  if (item.node) selectNode(item.node.id);
                                  if (item.phase) selectPhase(item.phase.id);
                                }} title={item.phase ? item.phase.name + ' · ' + item.phase.thread + ' · ' + formatMs(item.phase.durationMs) : item.label + ' · ' + formatMs(item.end - item.start)}
                                  className={'absolute top-1.5 h-6 overflow-hidden rounded-md px-1.5 text-left text-[9px] font-semibold text-white shadow-sm transition-all hover:brightness-110 ' + item.color + ((item.node && selectedId === item.node.id) || (item.phase && selectedPhaseId === item.phase.id) ? ' z-10 ring-2 ring-violet-900 ring-offset-1' : '')}
                                  style={{ left: left + '%', width: width + '%', minWidth: '7px' }}>
                                  <span className="block truncate leading-6">{item.label}</span>
                                </button>;
                              })}
                            </div>)}
                          </div>
                        </div>)}
                      </div>
                    </div>
                    <p className="text-[10px] leading-relaxed text-slate-500">Les appels JS et les phases du navigateur utilisent les timestamps du même fichier Chrome Trace. Chaque groupe de phase est séparé par thread Chromium : raster et compositing peuvent s’exécuter en parallèle. Les traits verticaux indiquent les marqueurs BeginFrame, DrawFrame, SubmitCompositorFrame ou FramePresented.</p>
                    {selectedCall && nearbyPhases.length > 0 && <div className="rounded-xl border border-violet-200 bg-violet-50/60 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-[11px] font-bold text-violet-950">Phases de rendu proches de « {selectedCall.node.name} »</p><span className="text-[9px] text-violet-700">proximité temporelle, pas attribution causale</span></div>
                      <div className="mt-2 flex flex-wrap gap-1.5">{nearbyPhases.map(({ phase, deltaMs }) => <button key={phase.id} type="button" onClick={() => selectPhase(phase.id)} className="rounded-lg border border-violet-100 bg-white px-2.5 py-1.5 text-left hover:border-violet-400"><span className="block text-[10px] font-semibold text-slate-800">{phase.name}</span><span className="mt-0.5 block text-[9px] text-slate-500">{phase.thread} · {deltaMs === 0 ? 'chevauchement' : '+' + deltaMs.toFixed(2) + ' ms'}</span></button>)}</div>
                    </div>}
                  </>}
                </div>
              )}

              {view === 'loop' && (
                <div className="p-4 space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-4 gap-3">
                    {eventColumns.map((column, index) => (
                      <div key={column.id} className="relative min-w-0 rounded-xl border border-slate-200 bg-slate-50 p-3">
                        {index < eventColumns.length - 1 && <div className="absolute -right-3 top-8 z-20 hidden 2xl:block rounded-full border border-slate-200 bg-white p-1 text-slate-400"><ArrowRight className="h-3 w-3"/></div>}
                        <div className="min-h-14">
                          <p className="text-xs font-bold text-slate-900">{column.title}</p>
                          <p className="mt-1 text-[9px] leading-relaxed text-slate-500">{column.subtitle}</p>
                        </div>
                        <div className="mt-2 space-y-1.5">
                          {column.nodes.length ? column.nodes.slice(0, 10).map((node) => (
                            <button key={node.id} type="button" onClick={() => selectNode(node.id)} className={'block w-full rounded-lg border bg-white p-2 text-left transition-colors ' + (selectedId === node.id ? 'border-violet-400 ring-1 ring-violet-100' : 'border-slate-200 hover:border-violet-300')}>
                              <div className="flex items-center justify-between gap-1"><span className="truncate text-[10px] font-bold text-slate-800">{node.name}</span><span className={'shrink-0 rounded px-1 py-0.5 text-[8px] font-semibold ' + statusStyle(node.status)}>{statusLabel(node.status)}</span></div>
                              <div className="mt-1 flex justify-between gap-1 text-[9px] text-slate-400"><span>{KIND_LABEL[node.kind]}</span><span>#{node.id}</span></div>
                            </button>
                          )) : <p className="rounded-lg border border-dashed border-slate-200 bg-white/70 p-3 text-[10px] text-slate-400">Aucun événement de cette famille.</p>}
                          {column.nodes.length > 10 && <p className="text-[9px] text-slate-400">+ {column.nodes.length - 10} autres événements dans le graphe.</p>}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="rounded-xl border border-orange-200 bg-orange-50/70 p-3">
                    <div className="flex items-center justify-between gap-2"><p className="text-xs font-bold text-orange-950">Points de contrôle Event Loop instrumentés</p><span className="text-[10px] text-orange-700">{filteredNodes.filter((node) => node.kind === 'event-loop').length} marqueur(s)</span></div>
                    {filteredNodes.some((node) => node.kind === 'event-loop') ? <div className="mt-2 flex flex-wrap gap-2">{filteredNodes.filter((node) => node.kind === 'event-loop').map((node) => <button key={node.id} type="button" onClick={() => selectNode(node.id)} className={'rounded-lg border bg-white px-3 py-2 text-left ' + (selectedId === node.id ? 'border-orange-500 ring-1 ring-orange-200' : 'border-orange-100 hover:border-orange-300')}><span className="block text-[10px] font-bold text-slate-800">{node.phase || node.name}</span><span className="mt-0.5 block text-[9px] text-slate-500">{node.queue || 'Phase non précisée'} · #{node.id}</span></button>)}</div> : <p className="mt-1 text-[10px] text-orange-800">Aucun marqueur Event Loop explicite n’a été ajouté par le code instrumenté. Les callbacks tracés restent visibles dans les files ci-dessus.</p>}
                  </div>
                  <p className="text-[10px] leading-relaxed text-slate-500">Après chaque tâche, le navigateur vide la file des microtasks avant une éventuelle opportunité de rendu. Le rendu n’est pas garanti après chaque microtask checkpoint : il dépend du cycle de rendu du navigateur.</p>
                </div>
              )}
            </div>

            <aside className="2xl:col-span-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3 2xl:sticky 2xl:top-4">
              <div className="flex items-center gap-2"><Bug className="h-4 w-4 text-violet-700"/><h4 className="text-sm font-bold text-slate-900">Inspecteur du nœud / frame</h4></div>
              {selectedFrameWindow ? (
                <>
                  <div><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Fenêtre de frame · {selectedFrameWindow.marker.name}</p><code className="mt-1 block break-all text-sm font-bold text-slate-950">Frame #{selectedFrameWindow.index}</code></div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-lg border border-slate-200 bg-white p-2"><p className="text-[9px] text-slate-400">Début / fin</p><p className="mt-1 font-mono text-[10px] text-slate-900">{formatMs(selectedFrameWindow.start)} → {formatMs(selectedFrameWindow.end)}</p><p className="mt-1 text-[9px] text-slate-500">Fin : {selectedFrameWindow.endReason === 'presented' ? 'FramePresented' : selectedFrameWindow.endReason === 'draw' ? 'DrawFrame' : selectedFrameWindow.endReason === 'submitted' ? 'SubmitCompositorFrame' : selectedFrameWindow.endReason === 'next-frame' ? 'BeginFrame suivant' : 'non observée'}</p></div>
                    <div className="rounded-lg border border-slate-200 bg-white p-2"><p className="text-[9px] text-slate-400">Durée / appels / phases</p><p className="mt-1 font-mono text-[10px] text-slate-900">{selectedFrameWindow.endReason === 'unobserved' ? 'Non mesurée' : formatMs(selectedFrameWindow.durationMs)} · {selectedFrameWindow.calls.length} / {selectedFrameWindow.phaseEvents.length}</p></div>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-white p-2.5"><p className="text-[9px] font-bold uppercase tracking-wide text-slate-500">Répartition des phases</p><div className="mt-2 flex flex-wrap gap-1.5">{FRAME_PHASES.map((phase) => <span key={phase.id} className="rounded-md bg-slate-100 px-2 py-1 text-[9px] text-slate-700">{phase.label.split(' · ')[0]} · {selectedFrameWindow.phaseEvents.filter((event) => event.category === phase.id).length}</span>)}</div></div>
                  {selectedFrameWindow.calls.length > 0 && <div><p className="mb-1 text-[10px] font-bold text-slate-700">Appels dans cette fenêtre</p>{selectedFrameWindow.calls.slice(0, 8).map((call) => <button key={call.node.id} type="button" onClick={() => selectNode(call.node.id)} className="mb-1 block w-full rounded-lg border border-slate-200 bg-white p-2 text-left hover:border-violet-300"><span className="block truncate text-[10px] font-semibold text-slate-800">{call.node.name}</span><span className="font-mono text-[9px] text-slate-500">{formatMs(call.endTimeMs - call.startTimeMs)}</span></button>)}</div>}
                  {selectedFrameWindow.phaseEvents.length > 0 && <div><p className="mb-1 text-[10px] font-bold text-slate-700">Phases dans cette fenêtre</p>{selectedFrameWindow.phaseEvents.slice(0, 10).map((phase) => <button key={phase.id} type="button" onClick={() => selectPhase(phase.id)} className="mb-1 block w-full rounded-lg border border-slate-200 bg-white p-2 text-left hover:border-violet-300"><span className="block truncate text-[10px] font-semibold text-slate-800">{phase.name}</span><span className="text-[9px] text-slate-500">{phase.thread} · {formatMs(phase.durationMs)}</span></button>)}</div>}
                  <p className="text-[9px] leading-relaxed text-slate-500">Fenêtre mesurée entre BeginFrame et la borne observée (FramePresented, DrawFrame, SubmitCompositorFrame ou BeginFrame suivant). Si aucune borne n’est disponible, sa durée n’est pas inventée. Les opérations multi-threads peuvent se chevaucher.</p>
                  <button type="button" onClick={() => setSelectedFrameMarkerId(null)} className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-[10px] font-semibold text-slate-600 hover:bg-slate-100">Désélectionner la frame</button>
                </>
              ) : selectedFrameMarker ? (
                <>
                  <div><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Frontière de frame · {selectedFrameMarker.kind}</p><code className="mt-1 block break-all text-sm font-bold text-slate-950">{selectedFrameMarker.name}</code></div>
                  <div className="rounded-lg border border-slate-200 bg-white p-2"><p className="text-[9px] text-slate-400">Position dans la trace</p><p className="mt-1 font-mono text-[11px] text-slate-900">{formatMs(selectedFrameMarker.timeMs)}</p><p className="mt-1 text-[10px] text-slate-600">{selectedFrameMarker.thread}</p></div>
                  {markerContext.calls.length > 0 && <div><p className="mb-1 text-[10px] font-bold text-slate-700">Appels précédents dans les 50 ms</p>{markerContext.calls.map(({ node, startTimeMs, endTimeMs }) => <button key={node.id} type="button" onClick={() => selectNode(node.id)} className="mb-1 block w-full rounded-lg border border-slate-200 bg-white p-2 text-left hover:border-violet-300"><span className="block truncate text-[10px] font-semibold text-slate-800">{node.name}</span><span className="font-mono text-[9px] text-slate-500">{formatMs(endTimeMs - startTimeMs)}</span></button>)}</div>}
                  {markerContext.phases.length > 0 && <div><p className="mb-1 text-[10px] font-bold text-slate-700">Phases proches</p>{markerContext.phases.map((phase) => <button key={phase.id} type="button" onClick={() => selectPhase(phase.id)} className="mb-1 block w-full rounded-lg border border-slate-200 bg-white p-2 text-left hover:border-violet-300"><span className="block truncate text-[10px] font-semibold text-slate-800">{phase.name}</span><span className="text-[9px] text-slate-500">{phase.thread} · {formatMs(phase.durationMs)}</span></button>)}</div>}
                  <button type="button" onClick={() => setSelectedFrameMarkerId(null)} className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-[10px] font-semibold text-slate-600 hover:bg-slate-100">Retour à l’inspecteur JavaScript</button>
                </>
              ) : selectedPhase ? (
                <>
                  <div><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{FRAME_PHASES.find((phase) => phase.id === selectedPhase.category)?.label || selectedPhase.category}</p><code className="mt-1 block break-all text-sm font-bold text-slate-950">{selectedPhase.name}</code></div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-lg border border-slate-200 bg-white p-2"><p className="text-[9px] text-slate-400">Début dans la trace</p><p className="mt-1 font-mono text-[10px] text-slate-900">{formatMs(selectedPhase.startTimeMs)}</p></div>
                    <div className="rounded-lg border border-slate-200 bg-white p-2"><p className="text-[9px] text-slate-400">Durée mesurée</p><p className="mt-1 font-mono text-[10px] text-slate-900">{formatMs(selectedPhase.durationMs)}</p></div>
                    <div className="col-span-2 rounded-lg border border-slate-200 bg-white p-2"><p className="text-[9px] text-slate-400">Thread Chromium</p><p className="mt-1 break-all text-[10px] text-slate-900">{selectedPhase.thread}</p></div>
                    <div className="col-span-2 rounded-lg border border-slate-200 bg-white p-2"><p className="text-[9px] text-slate-400">Process / thread ID</p><p className="mt-1 font-mono text-[10px] text-slate-700">{selectedPhase.processId ?? '—'} / {selectedPhase.threadId ?? '—'}</p></div>
                    {selectedPhase.detail && <div className="col-span-2 rounded-lg border border-slate-200 bg-white p-2"><p className="text-[9px] text-slate-400">Détail de l’événement</p><p className="mt-1 break-all text-[10px] text-slate-700">{selectedPhase.detail}</p></div>}
                  </div>
                  {nearbyCall && <div className="rounded-lg border border-violet-200 bg-violet-50 p-2.5"><p className="text-[9px] font-bold uppercase tracking-wide text-violet-800">Appel JavaScript proche</p><button type="button" onClick={() => selectNode(nearbyCall.call.node.id)} className="mt-1 block w-full text-left text-[11px] font-semibold text-violet-950 hover:underline">{nearbyCall.call.node.name}</button><p className="mt-0.5 text-[9px] text-violet-700">{nearbyCall.deltaMs === 0 ? 'Intervalles superposés' : nearbyCall.deltaMs.toFixed(2) + ' ms de distance temporelle'}</p><p className="mt-1 text-[9px] text-violet-700">Une proximité temporelle ne prouve pas à elle seule un lien causal.</p></div>}
                  <button type="button" onClick={() => { setSelectedPhaseId(null); }} className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-[10px] font-semibold text-slate-600 hover:bg-slate-100">Retour à l’inspecteur JavaScript</button>
                </>
              ) : selected ? (
                <>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0"><p className="text-[10px] text-slate-500">{KIND_LABEL[selected.kind]} · #{selected.id}</p><code className="mt-1 block break-all text-sm font-bold text-slate-950">{selected.name}</code></div>
                    <span className={'shrink-0 rounded px-2 py-1 text-[9px] font-bold ' + statusStyle(selected.status)}>{statusLabel(selected.status)}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-lg border border-slate-200 bg-white p-2"><p className="text-[9px] text-slate-400">Planifié / début</p><p className="mt-1 font-mono text-[10px] text-slate-900">{formatMs(selected.startedAt ?? selected.scheduledAt ?? 0)}</p></div>
                    <div className="rounded-lg border border-slate-200 bg-white p-2"><p className="text-[9px] text-slate-400">Durée observée</p><p className="mt-1 font-mono text-[10px] text-slate-900">{selected.durationMs === null ? 'En attente' : formatMs(selected.durationMs)}</p></div>
                  </div>
                  <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-3">
                    <div><p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">Parent causal</p><p className="mt-0.5 break-words text-[11px] font-semibold text-slate-800">{getParentName(selected, nodes)}</p></div>
                    <div><p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">Contexte asynchrone</p><p className="mt-0.5 break-words text-[11px] text-slate-700">{nodes.find((item) => item.id === selected.asyncParentId)?.name || 'Non renseigné'}</p></div>
                    <div><p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">Déclencheur</p><p className="mt-0.5 break-words text-[11px] text-slate-700">{nodes.find((item) => item.id === selected.triggerId)?.name || 'Non renseigné'}</p></div>
                    <div><p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">Enfants directs</p><p className="mt-0.5 text-[11px] text-slate-700">{nodes.filter((item) => item.parentId === selected.id).length} appel(s)</p></div>
                  </div>
                  {(selected.queue || selected.phase) && <div className="rounded-lg border border-orange-100 bg-orange-50 p-2.5"><p className="text-[9px] font-bold uppercase tracking-wide text-orange-700">File / phase</p><p className="mt-1 text-[11px] font-semibold text-orange-950">{selected.queue || 'File non précisée'}{selected.phase ? ' · ' + selected.phase : ''}</p></div>}
                  {selected.args.length > 0 && <div><p className="mb-1.5 text-[10px] font-bold text-slate-700">Arguments ({selected.args.length})</p>{selected.args.map((arg, index) => <pre key={index} className="mb-1.5 overflow-x-auto rounded-lg border border-slate-200 bg-white p-2 whitespace-pre-wrap break-all text-[10px] text-slate-800">arg {index + 1}: {arg}</pre>)}</div>}
                  {selected.result && <div><p className="mb-1 text-[10px] font-bold text-emerald-700">Valeur retournée</p><pre className="overflow-x-auto rounded-lg border border-emerald-200 bg-white p-2 whitespace-pre-wrap break-all text-[10px] text-slate-800">{selected.result}</pre></div>}
                  {selected.error && <div><p className="mb-1 text-[10px] font-bold text-rose-700">Erreur / rejet</p><pre className="overflow-x-auto rounded-lg border border-rose-200 bg-white p-2 whitespace-pre-wrap break-all text-[10px] text-slate-800">{selected.error}</pre></div>}
                  {selected.detail && <p className="rounded-lg border border-slate-200 bg-white p-2.5 text-[10px] leading-relaxed text-slate-600">{selected.detail}</p>}
                  {nearbyPhases.length > 0 && <div className="rounded-lg border border-violet-200 bg-violet-50 p-2.5"><p className="text-[9px] font-bold uppercase tracking-wide text-violet-800">Phases de rendu proches · ± 50 ms</p><p className="mt-1 text-[9px] text-violet-700">Corrélation temporelle, pas causalité démontrée.</p>{nearbyPhases.map(({ phase, deltaMs }) => <button key={phase.id} type="button" onClick={() => selectPhase(phase.id)} className="mt-1 block w-full rounded-md bg-white px-2 py-1.5 text-left hover:ring-1 hover:ring-violet-300"><span className="block truncate text-[10px] font-semibold text-slate-800">{phase.name}</span><span className="text-[9px] text-slate-500">{phase.thread} · {deltaMs === 0 ? 'chevauche' : '+' + deltaMs.toFixed(2) + ' ms'}</span></button>)}</div>}
                  <button type="button" onClick={() => setSelectedId(null)} className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-[10px] font-semibold text-slate-600 hover:bg-slate-100">Désélectionner · afficher tout</button>
                </>
              ) : <p className="text-xs leading-relaxed text-slate-500">Cliquez sur un appel JavaScript ou une phase de frame pour inspecter les arguments, résultats, durées et threads.</p>}
            </aside>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-[10px] text-slate-500">
            <span>{filteredNodes.length} événement(s) correspondant au filtre{graphNodes.length > filteredNodes.length ? ' · les ancêtres nécessaires sont conservés dans le graphe' : ''}</span>
            {selected && <span className="font-semibold text-violet-700">{relatedIds.size} nœuds dans la chaîne causale sélectionnée</span>}
            <span>La sélection est synchronisée entre les trois vues.</span>
          </div>
        </>
      )}

      <details className="rounded-xl border border-slate-200 bg-slate-50 p-3">
        <summary className="cursor-pointer text-xs font-bold text-slate-800">API de traçage asynchrone et exemples</summary>
        <p className="mt-2 text-[11px] text-slate-600">Le tracer ne remplace pas globalement Promise, setTimeout ou addEventListener. Utilisez ses wrappers aux points où vous voulez une attribution fiable.</p>
        <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-950 p-3 text-[10px] leading-relaxed text-emerald-200">{codeSample}</pre>
        <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2 text-[10px] text-slate-600">
          <div className="rounded-lg border border-slate-200 bg-white p-2"><strong className="text-slate-800">Propagation native</strong><p className="mt-1">Si AsyncContext est disponible, wrap() garde le contexte causal à travers await et les API qui propagent ce contexte.</p></div>
          <div className="rounded-lg border border-slate-200 bg-white p-2"><strong className="text-slate-800">Fallback portable</strong><p className="mt-1">runAsync() exécute un générateur et rétablit explicitement le parent à chaque reprise après yield. Utilisez bind(), listen(), then(), timeout(), queueMicrotask() et requestAnimationFrame() aux frontières de tâches.</p></div>
        </div>
      </details>

      <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-[10px] leading-relaxed text-amber-900"><Zap className="mt-0.5 h-3.5 w-3.5 shrink-0"/>Les fonctions natives ou tierces non enveloppées ne sont pas toutes visibles. En fallback, les continuations internes d’une fonction async native après await ne peuvent pas être rattachées automatiquement sans AsyncContext ; utilisez runAsync() ou les wrappers explicites pour conserver le parent.</div>
    </section>
  );
};
