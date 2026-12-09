import React, { useMemo, useRef, useState } from 'react';
import {
  Play,
  RotateCcw,
  ArrowRight,
  Layers,
  Cpu,
  Globe,
  ShieldCheck,
  Zap,
  AlertCircle,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';
import { scrollToStage } from '../utils/scrollIntoStage';
import { FrameCalculationLab } from './FrameCalculationLab';

type ScriptMode = 'blocking' | 'async' | 'defer';
type MutationKind = 'none' | 'layout' | 'paint' | 'composite';
type StageId = 'dom' | 'cssom' | 'render-tree' | 'layout' | 'paint' | 'composite';

interface PipelineStep {
  id: StageId;
  label: string;
  thread: string;
  durationMs: number;
  active: boolean;
  description: string;
  inputArtifact: string;
  engineMechanism: string;
  outputArtifact: string;
  deepPoints: string[];
  internalTrace: string[];
  pitfall: string;
}

const PROCESS_STEPS = [
  {
    id: 'url',
    title: '1. URL Input & Browser Process',
    actor: 'Browser Process (UI Thread)',
    detail:
      'Parses input as search query or URL. Triggers Navigation on the Network Service via Mojo IPC before touching any renderer.'
  },
  {
    id: 'net',
    title: '2. DNS + TCP + TLS 1.3 Handshake',
    actor: 'Network Process / Thread',
    detail:
      'Resolves domain IP via DNS, establishes TCP connection, negotiates TLS 1.3 encrypted session, and reads HTTP response headers (Content-Type, CSP, Cross-Origin-Opener-Policy).'
  },
  {
    id: 'ipc',
    title: '3. Site Isolation & Renderer Allocation',
    actor: 'Browser Process -> Renderer Process',
    detail:
      'Browser spawns or reuses an isolated sandboxed Renderer Process for the origin (Site Isolation) and streams HTML bytes directly via Mojo DataPipe.'
  },
  {
    id: 'blink',
    title: '4. Blink Main Thread Parsing',
    actor: 'Renderer Main Thread',
    detail:
      'HTML Tokenizer converts bytes into Tokens -> Nodes -> DOM Tree, while CSS parser builds CSSOM. JS Engine executes scripts according to async/defer rules.'
  },
  {
    id: 'gpu',
    title: '5. Compositor & GPU Rasterization',
    actor: 'Compositor Thread -> GPU Process',
    detail:
      'Layer tiles are rasterized into GPU textures and submitted as a CompositorFrame to the Display Compositor (Viz) for 60/120Hz VSync scanout.'
  }
];

export const BrowserPipelineLab: React.FC = () => {
  const [subView, setSubView] = useState<'crp' | 'frame-calc' | 'processes'>('crp');
  const [scriptMode, setScriptMode] = useState<ScriptMode>('defer');
  const [cssBlocking, setCssBlocking] = useState<boolean>(true);
  const [mutation, setMutation] = useState<MutationKind>('none');
  const [selectedStageId, setSelectedStageId] = useState<StageId>('dom');
  const [processStep, setProcessStep] = useState<number>(0);
  const deepBreakdownRef = useRef<HTMLDivElement>(null);
  const pipelineStageRef = useRef<HTMLDivElement>(null);
  const processDiagramRef = useRef<HTMLDivElement>(null);
  const subViewStageRef = useRef<HTMLDivElement>(null);

  const selectSubView = (next: 'crp' | 'frame-calc' | 'processes') => {
    setSubView(next);
    requestAnimationFrame(() => scrollToStage(subViewStageRef.current));
  };

  const selectPipelineStage = (id: StageId) => {
    setSelectedStageId(id);
    requestAnimationFrame(() => scrollToStage(deepBreakdownRef.current));
  };

  const applyControlChange = (fn: () => void) => {
    fn();
    requestAnimationFrame(() => scrollToStage(pipelineStageRef.current));
  };

  const crpMetrics = useMemo(() => {
    const parseBase = 3.2;
    const scriptPenalty = scriptMode === 'blocking' ? 7.8 : scriptMode === 'async' ? 2.4 : 0.8;
    const cssDelay = cssBlocking ? 2.6 : 0.9;
    const layoutCost = mutation === 'layout' ? 8.4 : 1.4;
    const paintCost = mutation === 'layout' || mutation === 'paint' ? 5.2 : 1.1;
    const compositeCost = 1.2;

    const totalFrameMs =
      mutation === 'none'
        ? Number((parseBase + scriptPenalty + cssDelay + 2.4).toFixed(1))
        : Number(
            (
              (mutation === 'layout' ? layoutCost : 0) +
              (mutation === 'layout' || mutation === 'paint' ? paintCost : 0) +
              compositeCost
            ).toFixed(1)
          );

    const steps: PipelineStep[] = [
      {
        id: 'dom',
        label: 'HTML -> DOM Tree',
        thread: 'Main Thread',
        durationMs: parseBase,
        active: mutation === 'none',
        description:
          scriptMode === 'blocking'
            ? 'Parser PAUSES whenever it encounters <script> until download + V8 execution completes.'
            : scriptMode === 'async'
            ? 'Downloads in parallel; pauses HTML parser immediately when download finishes.'
            : 'Downloads in parallel; parser finishes DOM uninterrupted, script runs before DOMContentLoaded.',
        inputArtifact: 'UTF-8 Byte Stream (3C 64 69 76 ...)',
        engineMechanism: 'HTML5 Tokenizer + Stack of Open Elements + Preload Scanner',
        outputArtifact: 'DOM Node Tree (Document -> Element -> Text)',
        deepPoints: [
          '1. Bytes -> Characters -> Tokens: The Blink HTMLTokenizer reads raw network bytes, decodes UTF-8 characters, and runs a finite-state machine emitting StartTag (<div>), Attributes, Character, and EndTag (</div>) tokens.',
          '2. Incremental Tree Construction: The TreeBuilder pushes elements onto a Stack of Open Elements so partial DOM subtrees can be painted progressively even before the entire HTML file finishes downloading.',
          '3. Speculative Preload Scanner: Even when a blocking <script> pauses the main HTML parser, a lightweight secondary scanner peeks ahead in the byte buffer to discover <link>, <img>, and other <script> URLs and start downloading them early.',
          `4. Script Scheduling (${scriptMode}): ${
            scriptMode === 'blocking'
              ? 'Standard <script> halts DOM construction immediately, waits for network fetch AND V8 execution (because JS could call document.write or query incomplete DOM), then resumes.'
              : scriptMode === 'async'
              ? '<script async> downloads off-thread without blocking HTML parsing, but interrupts the parser as soon as the bytes arrive—execution order across multiple async scripts is non-deterministic.'
              : '<script defer> downloads in parallel and queues execution in document order right after the HTML parser finishes building the DOM, strictly before DOMContentLoaded fires.'
          }`
        ],
        internalTrace: [
          'Bytes: 3C 68 31 3E 48 69 3C 2F 68 31 3E',
          'Chars: "<h1>Hi</h1>"',
          'Tokens: [StartTag("h1"), Char("Hi"), EndTag("h1")]',
          'DOM: Document -> HTMLHtmlElement -> HTMLBodyElement -> HTMLHeadingElement -> Text("Hi")'
        ],
        pitfall:
          'Placing synchronous <script> tags in <head> without defer or async stalls First Contentful Paint because the HTML parser cannot reach <body> until every script downloads and executes.'
      },
      {
        id: 'cssom',
        label: 'CSS -> CSSOM',
        thread: 'Main Thread',
        durationMs: cssDelay,
        active: mutation === 'none',
        description: cssBlocking
          ? 'Render-blocking: Browser waits for CSSOM before constructing Render Tree or executing inline scripts.'
          : 'Non-blocking media query (e.g. print) allows initial render without waiting.',
        inputArtifact: 'CSS Stylesheet Bytes (.card { width: 50%; })',
        engineMechanism: 'CSS Tokenizer + Cascade / Specificity Graph Builder',
        outputArtifact: 'CSSOM Tree (Computed Cascade Rules)',
        deepPoints: [
          '1. Incremental Cascade Is Unsafe: Unlike HTML, later CSS rules can override earlier selectors via specificity or source order. Therefore the browser refuses to paint partial CSSOM to prevent Flash of Unstyled Content (FOUC).',
          '2. Script-Blocking Interaction: CSSOM is also script-blocking! If a <script> (even inline) appears after a <link rel="stylesheet">, the JS engine pauses until CSSOM completes because JS might call getComputedStyle(el) or read el.offsetWidth.',
          '3. Media Attribute Optimization: Stylesheets with non-matching media queries like media="print" or media="(max-width: 600px)" on desktop are still downloaded at low priority, but do NOT block first render.',
          '4. Selector Specificity Matching: Rules are indexed by rightmost key (e.g., .btn, #nav, a) in hash maps so Blink avoids scanning the entire stylesheet for every element.'
        ],
        internalTrace: [
          'Tokens: Ident("body") -> LBrace -> Ident("font-size") -> Colon -> Dim(16, "px")',
          'Cascade: User-Agent Sheet < Author Sheet < Inline style="" < !important',
          'CSSOM Node: body { font-size: 16px } -> inherited by h1, p, span'
        ],
        pitfall:
          'Deep descendant selectors like `.page div ul li a` force the right-to-left matcher to walk upward through ancestor chains on every DOM update; flat class selectors like `.nav-link` match in O(1).'
      },
      {
        id: 'render-tree',
        label: 'Style & Render Tree',
        thread: 'Main Thread',
        durationMs: mutation === 'composite' ? 0 : 1.5,
        active: mutation === 'none' || mutation === 'layout' || mutation === 'paint',
        description:
          'Combines visible DOM nodes with computed CSSOM styles (nodes with display: none are omitted).',
        inputArtifact: 'DOM Tree + CSSOM Tree',
        engineMechanism: 'StyleResolver (Right-to-Left + Bloom Filter Ancestor Check)',
        outputArtifact: 'Render / LayoutObject Tree (Visible Boxes Only)',
        deepPoints: [
          '1. Style Recalculation: For every DOM element, Blink resolves every CSS property from explicit rules, inheritance, or initial spec defaults into a ComputedStyle object.',
          '2. Visibility Filtering: Non-visual elements (<head>, <meta>, <script>, <title>) and any element with `display: none` are completely omitted from the Render Tree—they generate zero LayoutObjects.',
          '3. display: none vs visibility: hidden vs opacity: 0: Only `display: none` leaves the Render Tree. `visibility: hidden` and `opacity: 0` remain in the Render Tree because they still occupy box geometry during Layout!',
          '4. Pseudo-Elements & Anonymous Boxes: CSS `::before` / `::after` content and anonymous block wrappers (when mixing block and inline siblings) are synthesized directly inside the Render Tree without altering the DOM.'
        ],
        internalTrace: [
          'DOM <div class="modal" style="display:none">  --> OMITTED from Render Tree',
          'DOM <span style="visibility:hidden">Hi</span> --> INCLUDED (LayoutBox reserves space)',
          'DOM <button>::before                          --> Synthesized RenderInline node'
        ],
        pitfall:
          'Toggling classes high on <body> invalidates computed styles across thousands of descendant nodes unless selectors are scoped cleanly.'
      },
      {
        id: 'layout',
        label: 'Layout (Reflow)',
        thread: 'Main Thread',
        durationMs: mutation === 'layout' ? layoutCost : mutation === 'none' ? 2.1 : 0,
        active: mutation === 'none' || mutation === 'layout',
        description:
          mutation === 'layout'
            ? 'Geometry invalidated! Changing width/top/font-size recalculates bounding boxes across the tree.'
            : mutation === 'paint' || mutation === 'composite'
            ? 'Skipped! Geometry did not change.'
            : 'Computes exact (x, y, width, height) geometry in viewport coordinates.',
        inputArtifact: 'Render Tree + Viewport Size (e.g. 1440 x 900px)',
        engineMechanism: 'LayoutNG Constraint Solver (Box Model, Flex/Grid, Line Wrapping)',
        outputArtifact: 'Fragment Tree with Exact Pixel Coordinates',
        deepPoints: [
          '1. Relative -> Absolute Resolution: Percentages (`width: 50%`), `vw/vh`, `rem/em`, and `auto` margins are resolved against the containing block and viewport dimensions into exact physical pixel rects.',
          '2. Multi-Pass Flex & Grid Sizing: Flexbox and CSS Grid inspect intrinsic min-content / max-content sizes of children before distributing remaining free space.',
          '3. Reflow Propagation: Mutating `width`, `height`, `font-size`, `margin`, or inserting DOM nodes marks dirty layout flags that can cascade to siblings and parents.',
          '4. Forced Synchronous Layout (Layout Thrashing): Writing `el.style.width = "200px"` and immediately reading `el.offsetHeight` in a loop forces the browser to flush the pending Layout synchronously mid-JavaScript instead of once per frame!'
        ],
        internalTrace: [
          'Viewport: 1440px x 900px',
          'LayoutBox(main): { x: 24, y: 88, width: 1392, height: 640 }',
          'LineBox(h1):     { x: 48, y: 112, baseline: 142, lineCount: 1 }'
        ],
        pitfall:
          'Interleaving DOM writes and layout reads (`offsetWidth`, `getBoundingClientRect()`) inside a `for` loop triggers Layout Thrashing and drops frame rate below 15fps.'
      },
      {
        id: 'paint',
        label: 'Paint & Rasterize',
        thread: 'Main + Raster Pool',
        durationMs:
          mutation === 'layout' || mutation === 'paint'
            ? paintCost
            : mutation === 'none'
            ? 2.2
            : 0,
        active: mutation !== 'composite',
        description:
          mutation === 'composite'
            ? 'Skipped! Existing GPU layer texture is reused.'
            : 'Records draw calls (text, borders, shadows) and rasterizes tiles into bitmaps.',
        inputArtifact: 'Positioned Fragment Tree + Computed Colors/Borders',
        engineMechanism: 'Paint DisplayList Recording -> Tile Splitting -> Skia Rasterization',
        outputArtifact: 'GPU Texture Tiles (RGBA Pixel Bitmaps)',
        deepPoints: [
          '1. Two Separate Steps (Paint vs. Raster): First, the Main Thread records a flat list of drawing instructions (a DisplayItemList) in CSS stacking-context order: background -> border -> children -> outline -> text.',
          '2. Stacking Context Order: Elements with `z-index`, `opacity < 1`, or `transform` form stacking contexts so overlapping elements draw in deterministic back-to-front order.',
          '3. Tiling for Large Pages: Rather than allocating one massive 10,000px bitmap, the Compositor slices layers into small tiles (e.g., 256x256px) prioritizing tiles visible in or near the viewport.',
          '4. Parallel / GPU Rasterization: Dedicated Raster Worker threads (or GPU Skia Graphite/Ganesh) replay the DisplayList commands onto the tiles to produce RGBA textures uploaded to VRAM.'
        ],
        internalTrace: [
          'DisplayList[0]: DrawRect(x:48, y:112, w:400, h:120, fill:#ffffff)',
          'DisplayList[1]: DrawRRectBorder(radius:12px, stroke:#e2e8f0)',
          'DisplayList[2]: DrawTextBlob("Runtime Atlas", font:"Bricolage", color:#0f172a)',
          'Rasterize:      Tile(0,0) [256x256] -> Upload Texture #42 to GPU VRAM'
        ],
        pitfall:
          'Large `box-shadow` blurs and CSS `filter: blur()` over animated elements force expensive fragment shader passes during rasterization on every frame.'
      },
      {
        id: 'composite',
        label: 'Composite Layers',
        thread: 'Compositor & GPU',
        durationMs: compositeCost,
        active: true,
        description:
          mutation === 'composite'
            ? 'Fast path! transform / opacity run directly on Compositor Thread -> GPU without touching Main Thread.'
            : 'Merges promoted GPU layers in correct z-order onto the screen at VSync.',
        inputArtifact: 'Promoted Layer Textures + Property Trees (Transform / Opacity / Clip)',
        engineMechanism: 'Compositor Thread (cc) -> Display Compositor (Viz) -> GPU Quad Draw',
        outputArtifact: 'Final 60Hz / 120Hz Screen Framebuffer',
        deepPoints: [
          '1. Off-Main-Thread Execution: The Compositor Thread maintains its own copy of the Layer Tree and Property Trees (Transform, Clip, Effect, Scroll). Even if JavaScript blocks the Main Thread for 500ms, compositor-driven CSS animations and scrolling keep moving smoothly!',
          '2. Layer Promotion Triggers: Properties like `transform: translate3d(...)`, `opacity` animations, `will-change: transform`, `position: fixed`, `<video>`, and `<canvas>` get promoted onto separate GPU textures.',
          '3. Why transform & opacity Are Cheap: Moving or fading an already-rasterized GPU texture simply updates a 4x4 matrix or alpha scalar in a GPU shader—zero Layout, zero Paint Recording, zero Tile Rasterization.',
          '4. Layer Explosion Risk: Promoting hundreds of elements with `will-change` wastes GPU VRAM and slows down layer-tree management; promote only elements actively animating.'
        ],
        internalTrace: [
          'Layer #0 (Root Document):    Texture #42 @ matrix(1,0,0,1, 0,0)',
          'Layer #1 (Animated Card):    Texture #58 @ translateX(40px), alpha=1.0',
          'Viz SubmitCompositorFrame -> GPU SwapBuffers @ VSync (16.67ms)'
        ],
        pitfall:
          'Applying `will-change: transform` to every list item can exhaust GPU memory on mobile devices ("layer explosion"); promote only actively animated surfaces.'
      }
    ];

    return { steps, totalFrameMs };
  }, [scriptMode, cssBlocking, mutation]);

  const selectedStageIndex = crpMetrics.steps.findIndex((s) => s.id === selectedStageId);
  const selectedStage =
    crpMetrics.steps[selectedStageIndex >= 0 ? selectedStageIndex : 0];
  const budgetExceeded = crpMetrics.totalFrameMs > 16.6;

  return (
    <div className="space-y-6">
      {/* Module Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Browser Internals · Multi-Process Sandbox · Critical Rendering Path
          </p>
          <h1 className="font-display text-2xl md:text-3xl font-bold text-slate-900 mt-1 text-balance">
            How a Browser Turns Bytes Into 60fps Pixels
          </h1>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start overflow-x-auto max-w-full">
          <button
            type="button"
            onClick={() => selectSubView('crp')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              subView === 'crp'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Critical Rendering Path
          </button>
          <button
            type="button"
            onClick={() => selectSubView('frame-calc')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              subView === 'frame-calc'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Frame Calculation
          </button>
          <button
            type="button"
            onClick={() => selectSubView('processes')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              subView === 'processes'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Multi-Process IPC
          </button>
        </div>
      </div>

      <div ref={subViewStageRef} className="scroll-mt-20 space-y-6">
      {subView === 'frame-calc' ? (
        <FrameCalculationLab />
      ) : subView === 'crp' ? (
        <>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Stage: Pipeline, Deep Stage Inspector & Timeline */}
          <div ref={pipelineStageRef} className="lg:col-span-8 space-y-6 scroll-mt-20">
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
              {/* Frame Budget Telemetry Bar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-100">
                <div>
                  <div className="text-xs font-semibold text-slate-500">
                    Simulated Frame Work &amp; VSync Budget (16.6ms = 60fps)
                  </div>
                  <div className="flex items-baseline gap-3 mt-1">
                    <span className="font-mono text-2xl font-bold tabular-nums text-slate-900">
                      {crpMetrics.totalFrameMs.toFixed(1)} ms
                    </span>
                    <span
                      className={`text-xs font-semibold flex items-center gap-1 ${
                        budgetExceeded ? 'text-red-600' : 'text-emerald-700'
                      }`}
                    >
                      {budgetExceeded ? (
                        <>
                          <AlertCircle className="w-3.5 h-3.5" />
                          <span>FRAME DROP (Exceeds 16.6ms budget)</span>
                        </>
                      ) : (
                        <>
                          <Zap className="w-3.5 h-3.5" />
                          <span>SMOOTH 60FPS (Within 16.6ms budget)</span>
                        </>
                      )}
                    </span>
                  </div>
                </div>

                <div className="w-full sm:w-64 space-y-2">
                  <div>
                    <div className="flex justify-between text-[11px] font-mono tabular-nums text-slate-500 mb-1">
                      <span>0ms</span>
                      <span>16.6ms</span>
                      <span>25ms</span>
                    </div>
                    <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden relative">
                      <div
                        className="absolute top-0 bottom-0 w-0.5 bg-slate-900/40 z-10"
                        style={{ left: `${(16.6 / 25) * 100}%` }}
                      />
                      <div
                        className={`h-full transition-all duration-200 ${
                          budgetExceeded ? 'bg-red-500' : 'bg-emerald-600'
                        }`}
                        style={{
                          width: `${Math.min(100, (crpMetrics.totalFrameMs / 25) * 100)}%`
                        }}
                      />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => selectSubView('frame-calc')}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:text-sky-900 cursor-pointer whitespace-nowrap"
                    >
                      <span>Visual Frame Calculation Example</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Clickable Pipeline Stage Cards */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-semibold text-slate-700">
                    Select any pipeline stage below to inspect its internal engine mechanics
                  </span>
                  <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                    Stage 0{selectedStageIndex + 1} / 06 selected
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                  {crpMetrics.steps.map((step, idx) => {
                    const isSelected = step.id === selectedStage.id;
                    return (
                      <button
                        key={step.id}
                        type="button"
                        onClick={() => selectPipelineStage(step.id)}
                        className={`text-left p-4 rounded-lg border transition-all cursor-pointer ${
                          isSelected
                            ? 'ring-2 ring-sky-600 border-sky-600 bg-white shadow-xs'
                            : step.active
                            ? step.id === 'composite'
                              ? 'bg-emerald-50/40 border-emerald-200 hover:border-emerald-300'
                              : 'bg-sky-50/40 border-sky-200 hover:border-sky-300'
                            : 'bg-slate-50 border-slate-200 opacity-60 hover:opacity-85'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                            0{idx + 1} · {step.thread}
                          </span>
                          <span className="font-mono text-xs font-semibold tabular-nums text-slate-900">
                            {step.durationMs.toFixed(1)}ms
                          </span>
                        </div>
                        <h3 className="font-display text-base font-semibold text-slate-900 mt-1.5">
                          {step.label}
                        </h3>
                        <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                          {step.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Deep Stage Explanation Panel */}
              <div
                ref={deepBreakdownRef}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-5 space-y-4 scroll-mt-20"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
                  <div>
                    <div className="font-mono text-[11px] text-sky-700 font-semibold">
                      Stage 0{selectedStageIndex + 1} Deep Breakdown · {selectedStage.thread}
                    </div>
                    <h3 className="font-display text-lg font-bold text-slate-900 mt-0.5">
                      {selectedStage.label}
                    </h3>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={selectedStageIndex === 0}
                      onClick={() =>
                        selectPipelineStage(crpMetrics.steps[selectedStageIndex - 1].id)
                      }
                      aria-label="Previous pipeline stage"
                      className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={selectedStageIndex >= crpMetrics.steps.length - 1}
                      onClick={() =>
                        selectPipelineStage(crpMetrics.steps[selectedStageIndex + 1].id)
                      }
                      aria-label="Next pipeline stage"
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <span>Next Stage</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Input -> Mechanism -> Output Transformation Strip */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="p-3 rounded-lg bg-white border border-slate-200">
                    <div className="text-[11px] font-semibold text-slate-500">Input</div>
                    <div className="font-mono text-xs text-slate-900 mt-1">
                      {selectedStage.inputArtifact}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-white border border-sky-200">
                    <div className="text-[11px] font-semibold text-sky-700">
                      Internal Engine Mechanism
                    </div>
                    <div className="font-mono text-xs text-slate-900 mt-1">
                      {selectedStage.engineMechanism}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-white border border-emerald-200">
                    <div className="text-[11px] font-semibold text-emerald-700">Output</div>
                    <div className="font-mono text-xs text-slate-900 mt-1">
                      {selectedStage.outputArtifact}
                    </div>
                  </div>
                </div>

                {/* Detailed Engineering Points */}
                <div className="space-y-2">
                  {selectedStage.deepPoints.map((pt, i) => (
                    <p
                      key={i}
                      className="text-xs text-slate-700 leading-relaxed bg-white border border-slate-200/80 rounded-lg px-3.5 py-2.5"
                    >
                      {pt}
                    </p>
                  ))}
                </div>

                {/* Internal Data Structure Trace + Performance Pitfall */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                  <div className="md:col-span-7 bg-slate-900 text-slate-100 rounded-lg p-3.5 font-mono text-[11px] space-y-1 overflow-x-auto">
                    <div className="text-sky-400 font-semibold mb-1">
                      Engine Data Representation
                    </div>
                    {selectedStage.internalTrace.map((line, i) => (
                      <div key={i} className="text-slate-300 whitespace-pre">
                        {line}
                      </div>
                    ))}
                  </div>
                  <div className="md:col-span-5 bg-amber-50/70 border border-amber-200 rounded-lg p-3.5">
                    <div className="text-xs font-semibold text-amber-900">
                      Performance Bottleneck
                    </div>
                    <p className="text-xs text-amber-950/85 mt-1 leading-relaxed">
                      {selectedStage.pitfall}
                    </p>
                  </div>
                </div>
              </div>

              {/* HTML Script Parser Timeline Visualization */}
              <div className="pt-4 border-t border-slate-100">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Parser &amp; Script Execution Timeline
                  </h3>
                  <span className="font-mono text-xs text-slate-500">
                    Mode: &lt;script {scriptMode === 'blocking' ? '' : scriptMode}&gt;
                  </span>
                </div>

                <div className="space-y-2.5 bg-slate-50 border border-slate-200 rounded-lg p-4">
                  {/* HTML Parser Row */}
                  <div className="grid grid-cols-12 items-center gap-2">
                    <span className="col-span-3 text-xs font-medium text-slate-700">
                      HTML Parser
                    </span>
                    <div className="col-span-9 h-6 bg-white border border-slate-200 rounded flex overflow-hidden font-mono text-[10px]">
                      {scriptMode === 'blocking' && (
                        <>
                          <div className="w-1/4 bg-emerald-500/85 text-white flex items-center justify-center">
                            Parse
                          </div>
                          <div className="w-2/4 bg-red-500/85 text-white flex items-center justify-center">
                            Blocked (Fetch + Exec)
                          </div>
                          <div className="w-1/4 bg-emerald-500/85 text-white flex items-center justify-center">
                            Resume
                          </div>
                        </>
                      )}
                      {scriptMode === 'async' && (
                        <>
                          <div className="w-2/4 bg-emerald-500/85 text-white flex items-center justify-center">
                            Parse (Parallel Fetch)
                          </div>
                          <div className="w-1/4 bg-amber-500/90 text-white flex items-center justify-center">
                            Exec Pause
                          </div>
                          <div className="w-1/4 bg-emerald-500/85 text-white flex items-center justify-center">
                            Resume
                          </div>
                        </>
                      )}
                      {scriptMode === 'defer' && (
                        <>
                          <div className="w-4/5 bg-emerald-500/85 text-white flex items-center justify-center">
                            Uninterrupted Parse (Parallel Fetch)
                          </div>
                          <div className="w-1/5 bg-sky-600 text-white flex items-center justify-center">
                            DCL
                          </div>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Network / V8 Row */}
                  <div className="grid grid-cols-12 items-center gap-2">
                    <span className="col-span-3 text-xs font-medium text-slate-700">
                      Script Network / V8
                    </span>
                    <div className="col-span-9 h-6 bg-white border border-slate-200 rounded flex overflow-hidden font-mono text-[10px]">
                      {scriptMode === 'blocking' && (
                        <>
                          <div className="w-1/4" />
                          <div className="w-1/4 bg-sky-500 text-white flex items-center justify-center">
                            Fetch JS
                          </div>
                          <div className="w-1/4 bg-indigo-600 text-white flex items-center justify-center">
                            V8 Exec
                          </div>
                          <div className="w-1/4" />
                        </>
                      )}
                      {scriptMode === 'async' && (
                        <>
                          <div className="w-1/6" />
                          <div className="w-2/6 bg-sky-500 text-white flex items-center justify-center">
                            Async Fetch
                          </div>
                          <div className="w-1/4 bg-indigo-600 text-white flex items-center justify-center">
                            V8 Exec (Immediate)
                          </div>
                        </>
                      )}
                      {scriptMode === 'defer' && (
                        <>
                          <div className="w-1/6" />
                          <div className="w-2/5 bg-sky-500 text-white flex items-center justify-center">
                            Async Fetch
                          </div>
                          <div className="w-1/5" />
                          <div className="w-1/5 bg-indigo-600 text-white flex items-center justify-center">
                            Exec Ordered
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right Control Deck (Sticky on Desktop) */}
          <div className="lg:col-span-4 lg:sticky lg:top-20 space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Simulate Parser &amp; Render Triggers
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Manipulate resource loading attributes and DOM style mutations to inspect which browser stages execute.
                </p>
              </div>

              {/* Script Mode */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-2">
                  Script Tag Scheduling
                </label>
                <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
                  {(['blocking', 'async', 'defer'] as ScriptMode[]).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() =>
                        applyControlChange(() => {
                          setMutation('none');
                          setScriptMode(mode);
                          setSelectedStageId('dom');
                        })
                      }
                      className={`py-1.5 px-2 text-xs font-mono font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                        scriptMode === mode
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>

              {/* CSS Render Blocking Toggle */}
              <div className="flex items-center justify-between py-2 border-y border-slate-100">
                <div>
                  <div className="text-xs font-semibold text-slate-800">
                    Render-Blocking CSSOM
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Holds Render Tree &amp; inline scripts
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    applyControlChange(() => {
                      setMutation('none');
                      setCssBlocking((v) => !v);
                      setSelectedStageId('cssom');
                    })
                  }
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    cssBlocking
                      ? 'bg-sky-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {cssBlocking ? 'Blocking' : 'Non-Blocking'}
                </button>
              </div>

              {/* Post-Load Mutation */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-700">
                  Runtime DOM Mutation Path
                </div>
                <div className="grid grid-cols-1 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      applyControlChange(() => {
                        setMutation('none');
                        setSelectedStageId('dom');
                      })
                    }
                    className={`text-left px-3 py-2.5 rounded-lg border text-xs transition-colors cursor-pointer ${
                      mutation === 'none'
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="font-semibold">Initial Page Load</div>
                    <div className="opacity-80 font-mono text-[11px] mt-0.5">
                      DOM + CSSOM -&gt; Layout -&gt; Paint -&gt; Composite
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      applyControlChange(() => {
                        setMutation('layout');
                        setSelectedStageId('layout');
                      })
                    }
                    className={`text-left px-3 py-2.5 rounded-lg border text-xs transition-colors cursor-pointer ${
                      mutation === 'layout'
                        ? 'bg-red-600 text-white border-red-600'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="font-semibold">Mutate Geometry (Reflow)</div>
                    <div className="opacity-80 font-mono text-[11px] mt-0.5">
                      el.style.width = &quot;320px&quot; (Full Layout + Paint)
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      applyControlChange(() => {
                        setMutation('paint');
                        setSelectedStageId('paint');
                      })
                    }
                    className={`text-left px-3 py-2.5 rounded-lg border text-xs transition-colors cursor-pointer ${
                      mutation === 'paint'
                        ? 'bg-amber-600 text-white border-amber-600'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="font-semibold">Mutate Visuals (Repaint Only)</div>
                    <div className="opacity-80 font-mono text-[11px] mt-0.5">
                      el.style.backgroundColor = &quot;#0284c7&quot; (Skips Layout)
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      applyControlChange(() => {
                        setMutation('composite');
                        setSelectedStageId('composite');
                      })
                    }
                    className={`text-left px-3 py-2.5 rounded-lg border text-xs transition-colors cursor-pointer ${
                      mutation === 'composite'
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="font-semibold">Mutate GPU Layer (Compositor Fast Path)</div>
                    <div className="opacity-80 font-mono text-[11px] mt-0.5">
                      el.style.transform = &quot;translateX(40px)&quot; (Skips Main Thread)
                    </div>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
        <FrameCalculationLab />
        </>
      ) : (
        /* Multi-Process Architecture Interactive View */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div
            ref={processDiagramRef}
            className="lg:col-span-8 lg:sticky lg:top-20 bg-white border border-slate-200 rounded-xl p-6 space-y-6 scroll-mt-20"
          >
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Chromium-Style Multi-Process Topology
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Tabs run in OS-sandboxed Renderer processes communicating via Mojo IPC
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setProcessStep((s) => (s + 1) % PROCESS_STEPS.length)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>Next Hop</span>
                </button>
                <button
                  type="button"
                  onClick={() => setProcessStep(0)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-slate-100 text-slate-700 rounded-lg hover:bg-slate-200 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
              </div>
            </div>

            {/* Process Diagram Grid */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 blueprint-grid p-4 rounded-xl border border-slate-200">
              <div
                className={`p-4 rounded-lg border bg-white transition-all ${
                  processStep === 0 || processStep === 2
                    ? 'border-sky-600 ring-2 ring-sky-100'
                    : 'border-slate-200'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-sky-700">
                  <Globe className="w-4 h-4" />
                  <span>Browser Process (Privileged)</span>
                </div>
                <ul className="mt-3 space-y-1.5 text-xs text-slate-600 font-mono">
                  <li>· UI Thread (Address bar, tabs)</li>
                  <li>· Storage &amp; Cookie DB</li>
                  <li>· Mojo IPC Router</li>
                </ul>
              </div>

              <div
                className={`p-4 rounded-lg border bg-white transition-all ${
                  processStep === 1
                    ? 'border-amber-600 ring-2 ring-amber-100'
                    : 'border-slate-200'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-700">
                  <ShieldCheck className="w-4 h-4" />
                  <span>Network Service</span>
                </div>
                <ul className="mt-3 space-y-1.5 text-xs text-slate-600 font-mono">
                  <li>· DNS Cache &amp; Resolver</li>
                  <li>· TCP / QUIC / TLS 1.3</li>
                  <li>· CORB / CSP Enforcement</li>
                </ul>
              </div>

              <div
                className={`p-4 rounded-lg border bg-white transition-all ${
                  processStep === 4
                    ? 'border-emerald-600 ring-2 ring-emerald-100'
                    : 'border-slate-200'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700">
                  <Layers className="w-4 h-4" />
                  <span>GPU &amp; Display (Viz)</span>
                </div>
                <ul className="mt-3 space-y-1.5 text-xs text-slate-600 font-mono">
                  <li>· Tile Texture Upload</li>
                  <li>· Skia / WebGL / WebGPU</li>
                  <li>· VSync Frame Scanout</li>
                </ul>
              </div>

              <div
                className={`md:col-span-3 p-4 rounded-lg border bg-white transition-all ${
                  processStep === 2 || processStep === 3 || processStep === 4
                    ? 'border-indigo-600 ring-2 ring-indigo-100'
                    : 'border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-semibold text-indigo-700">
                    <Cpu className="w-4 h-4" />
                    <span>Sandboxed Renderer Process (Per Origin / Site Isolation)</span>
                  </div>
                  <span className="font-mono text-[11px] text-slate-500">
                    No direct OS disk or raw socket access
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-3">
                  <div className="p-3 rounded bg-slate-50 border border-slate-200">
                    <div className="text-xs font-semibold text-slate-800">Main Thread</div>
                    <div className="text-[11px] text-slate-600 mt-1 font-mono">
                      V8 Isolate · Blink DOM · CSSOM · Event Loop
                    </div>
                  </div>
                  <div className="p-3 rounded bg-slate-50 border border-slate-200">
                    <div className="text-xs font-semibold text-slate-800">Compositor Thread</div>
                    <div className="text-[11px] text-slate-600 mt-1 font-mono">
                      Scroll / Pinch · Layer Tree · Off-main animations
                    </div>
                  </div>
                  <div className="p-3 rounded bg-slate-50 border border-slate-200">
                    <div className="text-xs font-semibold text-slate-800">Worker Pool</div>
                    <div className="text-[11px] text-slate-600 mt-1 font-mono">
                      Raster Threads · Web Workers · AudioWorklet
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="font-display text-base font-bold text-slate-900">
              Navigation Lifecycle Steps
            </h3>
            <div className="space-y-2">
              {PROCESS_STEPS.map((st, idx) => {
                const active = processStep === idx;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => {
                      setProcessStep(idx);
                      requestAnimationFrame(() => scrollToStage(processDiagramRef.current));
                    }}
                    className={`w-full text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                      active
                        ? 'bg-sky-50/70 border-sky-300'
                        : 'bg-white border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900">
                        {st.title}
                      </span>
                      <ArrowRight
                        className={`w-3.5 h-3.5 shrink-0 ${
                          active ? 'text-sky-600' : 'text-slate-300'
                        }`}
                      />
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                      {st.actor}
                    </div>
                    {active && (
                      <p className="text-xs text-slate-700 mt-2 leading-relaxed">
                        {st.detail}
                      </p>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  );
};
