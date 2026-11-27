export type ModuleId =
  | 'browser'
  | 'js-engine'
  | 'event-loop'
  | 'web-workers'
  | 'webrtc';

export interface StackFrame {
  id: string;
  name: string;
  type: 'global' | 'function' | 'async' | 'microtask' | 'macrotask';
  status?: 'active' | 'suspended';
  vars?: Record<string, string>;
}

export interface QueueItem {
  id: string;
  label: string;
  source: string;
  kind: 'microtask' | 'macrotask' | 'webapi' | 'raf';
  delayMs?: number;
}

export interface PromiseSlotState {
  id: string;
  name: string;
  state: 'pending' | 'fulfilled' | 'rejected';
  result: string;
  fulfillReactions: string[];
  rejectReactions: string[];
}

export type LoopPhase =
  | 'idle'
  | 'execute-stack'
  | 'drain-microtasks'
  | 'raf-callbacks'
  | 'render-paint'
  | 'pick-macrotask';

export interface EventLoopStep {
  stepNumber: number;
  activeLine: number;
  phase: LoopPhase;
  title: string;
  explanation: string;
  callStack: StackFrame[];
  webApis: QueueItem[];
  microtaskQueue: QueueItem[];
  macrotaskQueue: QueueItem[];
  promises: PromiseSlotState[];
  consoleOutput: string[];
  renderBlocked?: boolean;
}

export interface EventLoopPreset {
  id: string;
  name: string;
  category: string;
  summary: string;
  code: string[];
  steps: EventLoopStep[];
}

export interface ScopeBinding {
  name: string;
  kind: 'var' | 'let' | 'const' | 'function' | 'param';
  value: string;
  tdz: boolean;
  heapRef?: string;
}

export interface ExecutionContextSnapshot {
  id: string;
  label: string;
  phase: 'Creation Phase' | 'Execution Phase' | 'Suspended on Heap';
  thisBinding: string;
  lexicalEnv: ScopeBinding[];
  variableEnv: ScopeBinding[];
  outerRef: string | null;
}

export interface HeapObjectNode {
  address: string;
  label: string;
  type: 'Object' | 'Function' | 'ClosureEnv' | 'Prototype' | 'GeneratorFrame';
  properties: Record<string, string>;
  prototypeRef?: string;
  closureRef?: string;
  reachable?: boolean;
}

export interface JsMechanismStep {
  activeLine: number;
  title: string;
  detail: string;
  contexts: ExecutionContextSnapshot[];
  heap: HeapObjectNode[];
  consoleLog: string[];
}

export interface JsMechanismScenario {
  id: string;
  title: string;
  keywordFocus: string;
  specConcept: string;
  summary: string;
  code: string[];
  steps: JsMechanismStep[];
}

export interface KeywordSpecEntry {
  keyword: string;
  category: 'Declaration' | 'Control & Async' | 'Object & OOP' | 'Meta & Types' | 'Modules';
  ecmascriptOp: string;
  memoryImpact: string;
  shortDesc: string;
  deepMechanism: string;
  snippet: string;
  pitfall: string;
}
