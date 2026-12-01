import React, { useRef, useState } from 'react';
import {
  ChevronRight,
  ChevronLeft,
  RotateCcw,
  Trash2,
  Cpu,
  AlertTriangle,
  CheckCircle2,
  Layers
} from 'lucide-react';
import { JS_MECHANISM_SCENARIOS } from '../data/jsKeywordsData';
import { StackHeapRegisterLab } from './StackHeapRegisterLab';
import { Es6Lab } from './Es6Lab';
import { Es5Lab } from './Es5Lab';
import { scrollToStage } from '../utils/scrollIntoStage';

type EngineTab = 'es5' | 'es6' | 'shr' | 'keywords' | 'jit' | 'gc';

interface GcNode {
  id: string;
  label: string;
  type: string;
  reachable: boolean;
  note: string;
}

export const JsEngineLab: React.FC = () => {
  const [tab, setTab] = useState<EngineTab>('es5');
  const stageRef = useRef<HTMLDivElement>(null);
  const scenarioStageRef = useRef<HTMLDivElement>(null);

  // Tab 1: Keywords & Execution Contexts
  const [scenarioId, setScenarioId] = useState<string>(JS_MECHANISM_SCENARIOS[0].id);
  const [stepIdx, setStepIdx] = useState<number>(0);

  const scenario =
    JS_MECHANISM_SCENARIOS.find((s) => s.id === scenarioId) ?? JS_MECHANISM_SCENARIOS[0];
  const currentStep = scenario.steps[Math.min(stepIdx, scenario.steps.length - 1)];

  // Tab 2: V8 JIT Pipeline & Hidden Classes
  const [jitStage, setJitStage] = useState<number>(3);
  const [icMode, setIcMode] = useState<'monomorphic' | 'polymorphic' | 'deopt'>('monomorphic');

  // Tab 3: Mark-and-Sweep GC Simulation
  const [rootToUser, setRootToUser] = useState<boolean>(true);
  const [circularIsland, setCircularIsland] = useState<boolean>(true);
  const [gcPhase, setGcPhase] = useState<'idle' | 'marked' | 'swept'>('idle');

  const gcNodes: GcNode[] = [
    {
      id: 'root',
      label: 'GC Root (Global / Stack)',
      type: 'Root',
      reachable: true,
      note: 'Always live'
    },
    {
      id: 'user',
      label: 'userCache (0x1A00)',
      type: 'Object',
      reachable: rootToUser,
      note: rootToUser ? 'Reachable from Root' : 'Reference severed'
    },
    {
      id: 'closure',
      label: 'sessionEnv (0x1B40)',
      type: 'ClosureEnv',
      reachable: rootToUser,
      note: rootToUser ? 'Referenced by userCache.onClick' : 'Orphaned with userCache'
    },
    {
      id: 'cycleA',
      label: 'nodeA (0x2F00)',
      type: 'Cycle Island',
      reachable: false,
      note: circularIsland ? 'Points to nodeB, unreachable from Root' : 'Unlinked'
    },
    {
      id: 'cycleB',
      label: 'nodeB (0x2F40)',
      type: 'Cycle Island',
      reachable: false,
      note: circularIsland ? 'Points to nodeA, unreachable from Root' : 'Unlinked'
    }
  ];

  const handleSelectScenario = (id: string) => {
    setScenarioId(id);
    setStepIdx(0);
    requestAnimationFrame(() => scrollToStage(scenarioStageRef.current));
  };

  const handleSelectTab = (next: EngineTab) => {
    setTab(next);
    requestAnimationFrame(() => scrollToStage(stageRef.current));
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500">
            ECMA-262 &amp; V8 Internals · Execution Contexts · Hidden Classes · Garbage Collection
          </p>
          <h1 className="font-display text-2xl md:text-3xl font-bold text-slate-900 mt-1 text-balance">
            JavaScript Engine, Keywords &amp; Memory Mechanics
          </h1>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start overflow-x-auto max-w-full">
          <button
            type="button"
            onClick={() => handleSelectTab('es5')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'es5'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            ES5 Foundations
          </button>
          <button
            type="button"
            onClick={() => handleSelectTab('es6')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'es6'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            All ES6 Concepts
          </button>
          <button
            type="button"
            onClick={() => handleSelectTab('shr')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'shr'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Stack, Heap &amp; Registers
          </button>
          <button
            type="button"
            onClick={() => handleSelectTab('keywords')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'keywords'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Keywords &amp; Scopes
          </button>
          <button
            type="button"
            onClick={() => handleSelectTab('jit')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'jit'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            V8 JIT &amp; Hidden Classes
          </button>
          <button
            type="button"
            onClick={() => handleSelectTab('gc')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'gc'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Mark-Sweep GC
          </button>
        </div>
      </div>

      <div ref={stageRef} className="scroll-mt-20 space-y-6">
      {/* TAB: ES5 FOUNDATIONS */}
      {tab === 'es5' && <Es5Lab />}

      {/* TAB: ALL ES6 CONCEPTS */}
      {tab === 'es6' && <Es6Lab />}

      {/* TAB 0: STACK, HEAP & REGISTERS */}
      {tab === 'shr' && <StackHeapRegisterLab />}

      {/* TAB 1: KEYWORDS & EXECUTION CONTEXT DEBUGGER */}
      {tab === 'keywords' && (
        <div className="space-y-4">
          {/* Scenario selector strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {JS_MECHANISM_SCENARIOS.map((sc) => {
              const active = sc.id === scenario.id;
              return (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => handleSelectScenario(sc.id)}
                  className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                    active
                      ? 'bg-white border-sky-600 ring-1 ring-sky-600'
                      : 'bg-white border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="font-mono text-[11px] text-sky-700 font-medium">
                    {sc.keywordFocus}
                  </div>
                  <div className="font-display text-sm font-bold text-slate-900 mt-1">
                    {sc.title}
                  </div>
                </button>
              );
            })}
          </div>

          <div ref={scenarioStageRef} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start scroll-mt-20">
            {/* Left Stage: Execution Contexts + Heap */}
            <div className="lg:col-span-7 space-y-4">
              {/* Code + Stepper */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4 bg-slate-50">
                  <div>
                    <div className="text-xs font-semibold text-slate-900">
                      {scenario.specConcept}
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                      Step {stepIdx + 1} of {scenario.steps.length}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={stepIdx === 0}
                      onClick={() => setStepIdx((s) => Math.max(0, s - 1))}
                      className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                      aria-label="Previous Step"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={stepIdx >= scenario.steps.length - 1}
                      onClick={() =>
                        setStepIdx((s) => Math.min(scenario.steps.length - 1, s + 1))
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <span>Step</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setStepIdx(0)}
                      className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
                      aria-label="Reset Scenario"
                    >
                      <RotateCcw className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Source Code with Active Line */}
                <div className="bg-slate-900 text-slate-200 p-4 font-mono text-xs overflow-x-auto">
                  {scenario.code.map((line, i) => {
                    const lineNum = i + 1;
                    const isCurrent = currentStep.activeLine === lineNum;
                    return (
                      <div
                        key={i}
                        className={`flex items-center gap-3 px-2 py-1 rounded ${
                          isCurrent ? 'bg-sky-500/25 text-white font-medium' : 'opacity-80'
                        }`}
                      >
                        <span className="w-5 text-right text-slate-500 select-none tabular-nums">
                          {lineNum}
                        </span>
                        <span className="whitespace-pre">{line}</span>
                      </div>
                    );
                  })}
                </div>

                {/* Step Explanation */}
                <div className="p-5 bg-white border-t border-slate-200">
                  <div className="text-sm font-bold text-slate-900">{currentStep.title}</div>
                  <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                    {currentStep.detail}
                  </p>
                </div>
              </div>

              {/* Console Output */}
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-xs font-semibold text-slate-700 mb-2">
                  Runtime Console Output
                </div>
                <div className="bg-slate-950 text-emerald-400 font-mono text-xs rounded-lg p-3 min-h-[56px] space-y-1">
                  {currentStep.consoleLog.length === 0 ? (
                    <span className="text-slate-500">No output yet at this step</span>
                  ) : (
                    currentStep.consoleLog.map((entry, idx) => (
                      <div
                        key={idx}
                        className={
                          entry.includes('Error') ? 'text-red-400' : 'text-emerald-300'
                        }
                      >
                        &gt; {entry}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            {/* Right Inspector: Call Stack Execution Contexts & Heap */}
            <div className="lg:col-span-5 lg:sticky lg:top-20 space-y-4">
              {/* Execution Contexts */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-base font-bold text-slate-900">
                    Execution Context Stack
                  </h3>
                  <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                    {currentStep.contexts.length} active frame(s)
                  </span>
                </div>

                <div className="space-y-3">
                  {[...currentStep.contexts].reverse().map((ctx) => (
                    <div
                      key={ctx.id}
                      className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/70 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-slate-900">
                          {ctx.label}
                        </span>
                        <span className="font-mono text-[11px] text-sky-700 font-medium">
                          {ctx.phase}
                        </span>
                      </div>

                      <div className="text-[11px] font-mono text-slate-600">
                        [[ThisBinding]]:{' '}
                        <span className="text-slate-900 font-semibold">{ctx.thisBinding}</span>
                      </div>

                      {ctx.variableEnv.length > 0 && (
                        <div>
                          <div className="text-[11px] font-semibold text-slate-500 mb-1">
                            VariableEnvironment (var)
                          </div>
                          <div className="space-y-1">
                            {ctx.variableEnv.map((b) => (
                              <div
                                key={b.name}
                                className="flex items-center justify-between px-2.5 py-1 rounded bg-white border border-slate-200 font-mono text-[11px]"
                              >
                                <span className="text-slate-800">
                                  {b.kind} {b.name}
                                </span>
                                <span className="text-slate-600">{b.value}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {ctx.lexicalEnv.length > 0 && (
                        <div>
                          <div className="text-[11px] font-semibold text-slate-500 mb-1">
                            LexicalEnvironment (let / const / params)
                          </div>
                          <div className="space-y-1">
                            {ctx.lexicalEnv.map((b) => (
                              <div
                                key={b.name}
                                className={`flex items-center justify-between px-2.5 py-1 rounded border font-mono text-[11px] ${
                                  b.tdz
                                    ? 'bg-red-50/60 border-red-200 text-red-800'
                                    : 'bg-white border-slate-200 text-slate-800'
                                }`}
                              >
                                <span>
                                  {b.kind} {b.name}
                                </span>
                                <span>{b.value}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {ctx.outerRef && (
                        <div className="text-[11px] font-mono text-slate-500">
                          [[OuterEnv]] -&gt; {ctx.outerRef}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Heap Objects */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-base font-bold text-slate-900">
                    Managed Heap Allocations
                  </h3>
                  <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                    {currentStep.heap.length} node(s)
                  </span>
                </div>

                {currentStep.heap.length === 0 ? (
                  <p className="text-xs text-slate-500 py-2">
                    Only primitive stack bindings active at this step.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {currentStep.heap.map((node) => (
                      <div
                        key={node.address}
                        className="p-3 rounded-lg border border-indigo-200 bg-indigo-50/30 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2 font-mono text-xs">
                          <span className="font-semibold text-slate-900">
                            {node.label}
                          </span>
                          <span className="text-indigo-700 tabular-nums">{node.address}</span>
                        </div>
                        <div className="font-mono text-[11px] text-slate-600 space-y-0.5">
                          {Object.entries(node.properties).map(([k, v]) => (
                            <div key={k}>
                              {k}: <span className="text-slate-900">{v}</span>
                            </div>
                          ))}
                          {node.prototypeRef && (
                            <div className="text-sky-700">
                              [[Prototype]] -&gt; {node.prototypeRef}
                            </div>
                          )}
                          {node.closureRef && (
                            <div className="text-indigo-700">
                              [[Environment]] -&gt; {node.closureRef}
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: V8 JIT PIPELINE & HIDDEN CLASSES */}
      {tab === 'jit' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                V8 Compilation Tiering: Parser -&gt; Ignition -&gt; TurboFan
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                JavaScript is neither purely interpreted nor purely ahead-of-time compiled; V8 dynamically tiers hot functions into speculative machine code.
              </p>
            </div>

            {/* 5-Stage Pipeline Stepper */}
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
              {[
                { title: '1. Lexer & AST', sub: 'Syntax tokens' },
                { title: '2. Ignition', sub: 'Bytecode + Feedback' },
                { title: '3. Sparkplug', sub: 'Fast baseline JIT' },
                { title: '4. TurboFan', sub: 'Speculative Machine Code' },
                { title: '5. Deopt Bailout', sub: 'Type assumption broke' }
              ].map((s, idx) => (
                <button
                  key={s.title}
                  type="button"
                  onClick={() => setJitStage(idx)}
                  className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                    jitStage === idx
                      ? idx === 4
                        ? 'bg-red-50 border-red-300 text-red-900'
                        : 'bg-sky-50 border-sky-400 text-slate-900'
                      : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <div className="text-xs font-bold">{s.title}</div>
                  <div className="text-[11px] opacity-80 mt-0.5">{s.sub}</div>
                </button>
              ))}
            </div>

            {/* Stage Deep View */}
            <div className="p-5 rounded-xl bg-slate-900 text-slate-100 font-mono text-xs space-y-3">
              {jitStage === 0 && (
                <>
                  <div className="text-sky-400 font-semibold">
                    Source -&gt; Tokens -&gt; Abstract Syntax Tree (Lazy Parse for uninvoked functions)
                  </div>
                  <pre className="leading-relaxed text-slate-300">
{`FunctionDeclaration(id: "sum")
 ├── params: [Identifier("a"), Identifier("b")]
 └── body: ReturnStatement(BinaryExpression("+", a, b))`}
                  </pre>
                </>
              )}
              {jitStage === 1 && (
                <>
                  <div className="text-sky-400 font-semibold">
                    Ignition Register Bytecode + Type Feedback Vector
                  </div>
                  <pre className="leading-relaxed text-slate-300">
{`Ldar a1          // Load argument 'b' into accumulator
Add a0, [0]      // Add 'a' + accumulator, record observed types in Feedback Slot [0]
Return           // Fast startup, low memory footprint`}
                  </pre>
                </>
              )}
              {jitStage === 2 && (
                <>
                  <div className="text-sky-400 font-semibold">
                    Sparkplug (Non-optimizing Baseline JIT)
                  </div>
                  <pre className="leading-relaxed text-slate-300">
{`// Walks Ignition bytecode linearly and emits unoptimized x64/ARM64 machine instructions
// Zero intermediate representation (IR) graph -> compiles in microseconds`}
                  </pre>
                </>
              )}
              {jitStage === 3 && (
                <>
                  <div className="text-emerald-400 font-semibold">
                    TurboFan Speculative Optimization (Observed Feedback: Smi + Smi)
                  </div>
                  <pre className="leading-relaxed text-slate-300">
{`CheckSmi rdi     // Guard: is 'a' a 31-bit Small Integer?
CheckSmi rsi     // Guard: is 'b' a 31-bit Small Integer?
add eax, esi     // Single native CPU ADD instruction! No dynamic type dispatch.`}
                  </pre>
                </>
              )}
              {jitStage === 4 && (
                <>
                  <div className="text-red-400 font-semibold">
                    Deoptimization! sum("hello", 5) Failed CheckSmi Guard
                  </div>
                  <pre className="leading-relaxed text-slate-300">
{`Guard Failed (String != Smi) -> Bailout to Ignition Bytecode Frame!
Reconstructs interpreter stack frame & marks Feedback Slot [0] polymorphic (Smi | String).`}
                  </pre>
                </>
              )}
            </div>

            {/* Inline Caches & Hidden Classes */}
            <div className="pt-4 border-t border-slate-200 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900">
                    Hidden Classes (Maps) &amp; Inline Cache (IC) State
                  </h3>
                  <p className="text-xs text-slate-500">
                    Objects do not use slow hash-map lookups when their property shapes stay predictable.
                  </p>
                </div>
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {(['monomorphic', 'polymorphic', 'deopt'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setIcMode(m)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize cursor-pointer ${
                        icMode === m
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {m === 'deopt' ? 'Megamorphic' : m}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 font-mono text-xs space-y-2">
                  <div className="font-semibold text-slate-900">
                    {icMode === 'monomorphic' && '1 Shape Observed (Fastest — O(1) Memory Offset)'}
                    {icMode === 'polymorphic' && '2–4 Shapes Observed (Linear IC Stub Check)'}
                    {icMode === 'deopt' && '5+ Shapes Observed (Falls back to Dictionary Hash Lookup)'}
                  </div>
                  <pre className="text-[11px] text-slate-700 leading-relaxed">
                    {icMode === 'monomorphic'
                      ? `const p1 = { x: 1, y: 2 }; // Map M2\nconst p2 = { x: 8, y: 9 }; // Map M2 (reused!)\n// p.x compiles directly to [ptr + offset 12]`
                      : icMode === 'polymorphic'
                      ? `const a = { x: 1, y: 2 }; // Map M2\nconst b = { y: 2, x: 1 }; // Map M4 (different order!)\n// IC checks: if Map==M2 -> +12 else if Map==M4 -> +16`
                      : `// Dynamic delete obj.prop or >4 random shapes:\n// V8 transitions object to slow Dictionary Mode\n// Inline Cache invalidated (Megamorphic)`}
                  </pre>
                </div>

                <div className="p-4 rounded-lg border border-slate-200 bg-white space-y-2">
                  <div className="text-xs font-semibold text-slate-900">
                    Shape Transition Chain
                  </div>
                  <div className="flex items-center gap-2 font-mono text-[11px] flex-wrap">
                    <span className="px-2 py-1 rounded bg-slate-100 border border-slate-200">
                      M0: {'{}'}
                    </span>
                    <span className="text-slate-400">-&gt;</span>
                    <span className="px-2 py-1 rounded bg-sky-50 border border-sky-200 text-sky-900">
                      M1: +x (@+12)
                    </span>
                    <span className="text-slate-400">-&gt;</span>
                    <span className="px-2 py-1 rounded bg-emerald-50 border border-emerald-200 text-emerald-900">
                      M2: +y (@+16)
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                    Initialize all object properties in the same order inside constructors and avoid `delete obj.key` (prefer `obj.key = undefined`) to stay Monomorphic.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-4 lg:sticky lg:top-20 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Cpu className="w-4 h-4 text-sky-600" />
              <span>Why Dynamic Languages Can Run Fast</span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Every JavaScript object carries a hidden pointer (`Map` in V8, `Shape` in SpiderMonkey) describing its property layout. Multiple objects created with identical property order share the exact same Hidden Class.
            </p>
            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
              <div className="text-xs font-semibold text-slate-900">Tagged Pointers (Pointer Compression)</div>
              <p className="text-xs text-slate-600 leading-relaxed">
                V8 distinguishes Small Integers (`Smi`) from Heap Object pointers using the lowest bit (`0` = Smi, `1` = HeapObject) so integers avoid Heap allocation altogether.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: HEAP & MARK-AND-SWEEP GC */}
      {tab === 'gc' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Tracing Garbage Collection (Mark-and-Sweep)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Modern engines collect unreachable cyclic islands because reachability starts from GC Roots (Global, Stack, Active Closures).
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setGcPhase('marked')}
                  className="px-3 py-1.5 text-xs font-semibold bg-sky-600 text-white rounded-lg hover:bg-sky-700 cursor-pointer"
                >
                  1. Run Mark
                </button>
                <button
                  type="button"
                  onClick={() => setGcPhase('swept')}
                  className="px-3 py-1.5 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 cursor-pointer"
                >
                  2. Run Sweep
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRootToUser(true);
                    setCircularIsland(true);
                    setGcPhase('idle');
                  }}
                  className="px-3 py-1.5 text-xs font-semibold bg-slate-100 text-slate-700 rounded-lg hover:bg-slate-200 cursor-pointer"
                >
                  Reset
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 blueprint-grid p-4 rounded-xl border border-slate-200">
              {gcNodes.map((node) => {
                const isDead = !node.reachable;
                const isSweptOut = gcPhase === 'swept' && isDead;
                const isMarkedAlive = gcPhase !== 'idle' && node.reachable;
                const isMarkedDead = gcPhase === 'marked' && isDead;

                return (
                  <div
                    key={node.id}
                    className={`p-4 rounded-lg border transition-all ${
                      isSweptOut
                        ? 'opacity-30 border-dashed border-slate-300 bg-slate-50'
                        : isMarkedAlive
                        ? 'bg-emerald-50/70 border-emerald-400'
                        : isMarkedDead
                        ? 'bg-red-50/70 border-red-300'
                        : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-slate-500">{node.type}</span>
                      {isMarkedAlive && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>MARKED</span>
                        </span>
                      )}
                      {isMarkedDead && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-700">
                          <AlertTriangle className="w-3 h-3" />
                          <span>UNREACHABLE</span>
                        </span>
                      )}
                      {isSweptOut && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                          <Trash2 className="w-3 h-3" />
                          <span>FREED</span>
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-xs font-bold text-slate-900 mt-1.5">
                      {node.label}
                    </div>
                    <div className="text-[11px] text-slate-600 mt-1">{node.note}</div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-4 lg:sticky lg:top-20 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h3 className="font-display text-base font-bold text-slate-900">
              Mutate Object References
            </h3>
            <div className="space-y-3">
              <div className="flex items-center justify-between p-3 rounded-lg border border-slate-200 bg-slate-50">
                <div>
                  <div className="font-mono text-xs font-semibold text-slate-900">
                    global.userCache
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Set to null to release cache + closure
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setRootToUser((v) => !v);
                    setGcPhase('idle');
                  }}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                    rootToUser
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-200 text-slate-800'
                  }`}
                >
                  {rootToUser ? 'Linked' : 'null'}
                </button>
              </div>

              <div className="p-3 rounded-lg border border-slate-200 bg-slate-50 space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                  <Layers className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Generational Hypothesis (Scavenger + Major GC)</span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  V8 splits the Heap into <strong>Young Generation (Nursery)</strong>—collected rapidly via Cheney&apos;s copying Scavenger—and <strong>Old Generation</strong>, collected concurrently via incremental Mark-Sweep-Compact.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  );
};
