export type FramePhaseCategory = 'style' | 'layout' | 'paint' | 'raster' | 'compositing';

export type FramePhaseEvent = {
  id: string;
  name: string;
  category: FramePhaseCategory;
  startTimeMs: number;
  durationMs: number;
  thread: string;
  processId: number | null;
  threadId: number | null;
  detail: string;
};

export type RuntimeNodeTraceMarker = {
  sessionId: string;
  nodeId: number;
  phase: 'scheduled' | 'start' | 'end';
  timeMs: number;
};

export type FrameBoundaryMarker = {
  id: string;
  name: string;
  timeMs: number;
  thread: string;
  processId: number | null;
  threadId: number | null;
  kind: 'begin' | 'main-begin' | 'draw' | 'submit' | 'present' | 'other';
};

export type FrameTraceOverlay = {
  sourceName: string;
  eventCount: number;
  durationMs: number;
  phaseEvents: FramePhaseEvent[];
  frameMarkers: FrameBoundaryMarker[];
  runtimeMarkers: RuntimeNodeTraceMarker[];
  runtimeSessionIds: string[];
  frameEventCount: number;
};
