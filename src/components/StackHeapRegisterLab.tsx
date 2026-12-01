import React, { useEffect, useRef, useState } from 'react';
import {
  Play,
  Pause,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Cpu,
  ArrowRight
} from 'lucide-react';
import { scrollToStage } from '../utils/scrollIntoStage';

interface RegisterState {
  pc: string;
  sp: string;
  fp: string;
  acc: string;
  r0: string;
  r1: string;
  changed: Array<'pc' | 'sp' | 'fp' | 'acc' | 'r0' | 'r1'>;
}

interface StackSlot {
  offset: string;
  name: string;
  kind: 'primitive' | 'pointer' | 'meta';
  value: string;
  pointsTo?: string;
}

interface StackFrameBlock {
  id: string;
  title: string;
  baseAddr: string;
  active: boolean;
  slots: StackSlot[];
}

interface HeapBlock {
  address: string;
  label: string;
  mapTag: string;
  fields: Record<string, string>;
  highlighted?: boolean;
  unreachable?: boolean;
}

interface ShrStep {
  activeLine: number;
  instruction: string;
  title: string;
  explanation: string;
  registers: RegisterState;
  stackFrames: StackFrameBlock[];
  heapBlocks: HeapBlock[];
}

interface ShrScenario {
  id: string;
  title: string;
  subtitle: string;
  code: string[];
  steps: ShrStep[];
}

const SHR_SCENARIOS: ShrScenario[] = [
  {
    id: 'call-mutate-return',
    title: 'Function Call, Heap Mutation & Stack Unwind',
    subtitle: 'Traces PC, SP, FP, Accumulator, Stack Frames & Heap Pointers',
    code: [
      'function boost(user, delta) {',
      '  let next = user.score + delta;',
      '  user.score = next;',
      '  return next;',
      '}',
      'let pts = 5;',
      'let player = { name: "Ada", score: 10 };',
      'let total = boost(player, pts);'
    ],
    steps: [
      {
        activeLine: 6,
        instruction: 'LdaSmi [5] · Star r0(pts)',
        title: '1. Primitive Value Stored Directly on Stack',
        explanation:
          'Executing `let pts = 5` loads Small Integer 5 into the Accumulator (`ACC`) and stores it inline inside the Global Stack Frame (`0x7FF0`). No Heap allocation is needed for primitives.',
        registers: {
          pc: 'Line 6 (0x0018)',
          sp: '0x7FF0',
          fp: '0x7FF8',
          acc: 'Smi(5)',
          r0: '5 (pts)',
          r1: '<empty>',
          changed: ['pc', 'acc', 'r0']
        },
        stackFrames: [
          {
            id: 'global',
            title: 'Global Frame',
            baseAddr: '0x7FF8',
            active: true,
            slots: [
              { offset: '0x7FF4', name: 'boost', kind: 'pointer', value: 'fn -> 0x2010', pointsTo: '0x2010' },
              { offset: '0x7FF0', name: 'pts', kind: 'primitive', value: 'Smi(5)' }
            ]
          }
        ],
        heapBlocks: [
          {
            address: '0x2010',
            label: 'JSFunction boost',
            mapTag: 'Map(Code)',
            fields: { bytecode: '0x0004..0x0014', params: '2' }
          }
        ]
      },
      {
        activeLine: 7,
        instruction: 'CreateObjectLiteral -> 0x2040 · Star r1(player)',
        title: '2. Object Allocated on Heap; Pointer Stored on Stack',
        explanation:
          'Objects have dynamic size, so `{ name: "Ada", score: 10 }` is allocated on the Managed Heap at `0x2040`. The Stack slot for `player` (`0x7FEC`) stores only the 64-bit memory pointer `-> 0x2040`.',
        registers: {
          pc: 'Line 7 (0x001C)',
          sp: '0x7FEC',
          fp: '0x7FF8',
          acc: 'ptr -> 0x2040',
          r0: '5 (pts)',
          r1: 'ptr -> 0x2040',
          changed: ['pc', 'sp', 'acc', 'r1']
        },
        stackFrames: [
          {
            id: 'global',
            title: 'Global Frame',
            baseAddr: '0x7FF8',
            active: true,
            slots: [
              { offset: '0x7FF4', name: 'boost', kind: 'pointer', value: 'fn -> 0x2010', pointsTo: '0x2010' },
              { offset: '0x7FF0', name: 'pts', kind: 'primitive', value: 'Smi(5)' },
              { offset: '0x7FEC', name: 'player', kind: 'pointer', value: 'ptr -> 0x2040', pointsTo: '0x2040' }
            ]
          }
        ],
        heapBlocks: [
          {
            address: '0x2010',
            label: 'JSFunction boost',
            mapTag: 'Map(Code)',
            fields: { bytecode: '0x0004..0x0014', params: '2' }
          },
          {
            address: '0x2040',
            label: 'Object (player)',
            mapTag: 'Map(M2)',
            fields: { name: '"Ada"', score: '10' },
            highlighted: true
          }
        ]
      },
      {
        activeLine: 8,
        instruction: 'CallUndefinedReceiver2 boost, player, pts',
        title: '3. Stack Frame Push: Return Address, Saved FP & Arguments',
        explanation:
          'Calling `boost(player, pts)` pushes a new Stack Frame! `SP` drops down to `0x7FD4`, `FP` shifts to `0x7FE4`, and the CPU saves Return Address `Line 8` + Caller `FP (0x7FF8)`. `user` receives a copy of the pointer `0x2040` (not a copy of the object).',
        registers: {
          pc: 'Line 1 (0x0004)',
          sp: '0x7FD4',
          fp: '0x7FE4',
          acc: '<undefined>',
          r0: 'ptr -> 0x2040',
          r1: 'Smi(5)',
          changed: ['pc', 'sp', 'fp', 'r0', 'r1']
        },
        stackFrames: [
          {
            id: 'global',
            title: 'Global Frame (Caller)',
            baseAddr: '0x7FF8',
            active: false,
            slots: [
              { offset: '0x7FF0', name: 'pts', kind: 'primitive', value: 'Smi(5)' },
              { offset: '0x7FEC', name: 'player', kind: 'pointer', value: 'ptr -> 0x2040', pointsTo: '0x2040' },
              { offset: '0x7FE8', name: 'total', kind: 'primitive', value: '<uninitialized>' }
            ]
          },
          {
            id: 'boost',
            title: 'boost() Frame (Active)',
            baseAddr: '0x7FE4',
            active: true,
            slots: [
              { offset: '0x7FE4', name: 'Saved FP + RetAddr', kind: 'meta', value: 'FP:0x7FF8 · Ret:Line 8' },
              { offset: '0x7FE0', name: 'arg: user', kind: 'pointer', value: 'ptr -> 0x2040', pointsTo: '0x2040' },
              { offset: '0x7FDC', name: 'arg: delta', kind: 'primitive', value: 'Smi(5)' },
              { offset: '0x7FD4', name: 'local: next', kind: 'primitive', value: '<TDZ>' }
            ]
          }
        ],
        heapBlocks: [
          {
            address: '0x2010',
            label: 'JSFunction boost',
            mapTag: 'Map(Code)',
            fields: { bytecode: '0x0004..0x0014', params: '2' }
          },
          {
            address: '0x2040',
            label: 'Object (player)',
            mapTag: 'Map(M2)',
            fields: { name: '"Ada"', score: '10' }
          }
        ]
      },
      {
        activeLine: 2,
        instruction: 'LdaNamedProperty r0(user), "score" -> ACC',
        title: '4. Dereference Heap Pointer into Accumulator Register',
        explanation:
          'To read `user.score`, the engine follows `r0` (`0x2040`), reads field `score` at Hidden Class offset `+16`, and places `10` into the `ACC` register.',
        registers: {
          pc: 'Line 2 (0x0008)',
          sp: '0x7FD4',
          fp: '0x7FE4',
          acc: 'Smi(10)',
          r0: 'ptr -> 0x2040',
          r1: 'Smi(5)',
          changed: ['pc', 'acc']
        },
        stackFrames: [
          {
            id: 'global',
            title: 'Global Frame (Caller)',
            baseAddr: '0x7FF8',
            active: false,
            slots: [
              { offset: '0x7FF0', name: 'pts', kind: 'primitive', value: 'Smi(5)' },
              { offset: '0x7FEC', name: 'player', kind: 'pointer', value: 'ptr -> 0x2040', pointsTo: '0x2040' },
              { offset: '0x7FE8', name: 'total', kind: 'primitive', value: '<uninitialized>' }
            ]
          },
          {
            id: 'boost',
            title: 'boost() Frame (Active)',
            baseAddr: '0x7FE4',
            active: true,
            slots: [
              { offset: '0x7FE4', name: 'Saved FP + RetAddr', kind: 'meta', value: 'FP:0x7FF8 · Ret:Line 8' },
              { offset: '0x7FE0', name: 'arg: user', kind: 'pointer', value: 'ptr -> 0x2040', pointsTo: '0x2040' },
              { offset: '0x7FDC', name: 'arg: delta', kind: 'primitive', value: 'Smi(5)' },
              { offset: '0x7FD4', name: 'local: next', kind: 'primitive', value: '<TDZ>' }
            ]
          }
        ],
        heapBlocks: [
          {
            address: '0x2040',
            label: 'Object (player)',
            mapTag: 'Map(M2)',
            fields: { name: '"Ada"', score: '10 (read -> ACC)' },
            highlighted: true
          }
        ]
      },
      {
        activeLine: 2,
        instruction: 'Add r1(delta) -> ACC · Star next',
        title: '5. ALU Addition in Accumulator & Store to Stack Local',
        explanation:
          'The ALU adds `ACC (10) + r1 (5)` leaving `15` in `ACC`, then `Star` writes `Smi(15)` into the `next` slot on `boost()`\'s Stack Frame (`0x7FD4`).',
        registers: {
          pc: 'Line 2 (0x000C)',
          sp: '0x7FD4',
          fp: '0x7FE4',
          acc: 'Smi(15)',
          r0: 'ptr -> 0x2040',
          r1: 'Smi(5)',
          changed: ['pc', 'acc']
        },
        stackFrames: [
          {
            id: 'global',
            title: 'Global Frame (Caller)',
            baseAddr: '0x7FF8',
            active: false,
            slots: [
              { offset: '0x7FF0', name: 'pts', kind: 'primitive', value: 'Smi(5)' },
              { offset: '0x7FEC', name: 'player', kind: 'pointer', value: 'ptr -> 0x2040', pointsTo: '0x2040' },
              { offset: '0x7FE8', name: 'total', kind: 'primitive', value: '<uninitialized>' }
            ]
          },
          {
            id: 'boost',
            title: 'boost() Frame (Active)',
            baseAddr: '0x7FE4',
            active: true,
            slots: [
              { offset: '0x7FE4', name: 'Saved FP + RetAddr', kind: 'meta', value: 'FP:0x7FF8 · Ret:Line 8' },
              { offset: '0x7FE0', name: 'arg: user', kind: 'pointer', value: 'ptr -> 0x2040', pointsTo: '0x2040' },
              { offset: '0x7FDC', name: 'arg: delta', kind: 'primitive', value: 'Smi(5)' },
              { offset: '0x7FD4', name: 'local: next', kind: 'primitive', value: 'Smi(15)' }
            ]
          }
        ],
        heapBlocks: [
          {
            address: '0x2040',
            label: 'Object (player)',
            mapTag: 'Map(M2)',
            fields: { name: '"Ada"', score: '10' }
          }
        ]
      },
      {
        activeLine: 3,
        instruction: 'StaNamedProperty r0(user), "score", ACC',
        title: '6. Mutate Shared Heap Object In-Place',
        explanation:
          'Writing `user.score = next` follows `0x2040` and updates `score` on the Heap from `10` to `15`. Because `player` in Global Frame also points to `0x2040`, both frames observe `15`.',
        registers: {
          pc: 'Line 3 (0x0010)',
          sp: '0x7FD4',
          fp: '0x7FE4',
          acc: 'Smi(15)',
          r0: 'ptr -> 0x2040',
          r1: 'Smi(5)',
          changed: ['pc']
        },
        stackFrames: [
          {
            id: 'global',
            title: 'Global Frame (Caller)',
            baseAddr: '0x7FF8',
            active: false,
            slots: [
              { offset: '0x7FF0', name: 'pts', kind: 'primitive', value: 'Smi(5)' },
              { offset: '0x7FEC', name: 'player', kind: 'pointer', value: 'ptr -> 0x2040', pointsTo: '0x2040' },
              { offset: '0x7FE8', name: 'total', kind: 'primitive', value: '<uninitialized>' }
            ]
          },
          {
            id: 'boost',
            title: 'boost() Frame (Active)',
            baseAddr: '0x7FE4',
            active: true,
            slots: [
              { offset: '0x7FE4', name: 'Saved FP + RetAddr', kind: 'meta', value: 'FP:0x7FF8 · Ret:Line 8' },
              { offset: '0x7FE0', name: 'arg: user', kind: 'pointer', value: 'ptr -> 0x2040', pointsTo: '0x2040' },
              { offset: '0x7FDC', name: 'arg: delta', kind: 'primitive', value: 'Smi(5)' },
              { offset: '0x7FD4', name: 'local: next', kind: 'primitive', value: 'Smi(15)' }
            ]
          }
        ],
        heapBlocks: [
          {
            address: '0x2040',
            label: 'Object (player)',
            mapTag: 'Map(M2)',
            fields: { name: '"Ada"', score: '15 (mutated!)' },
            highlighted: true
          }
        ]
      },
      {
        activeLine: 4,
        instruction: 'Ldar next · Return (Pop SP, Restore FP, Jump RetAddr)',
        title: '7. Return Value in ACC & Pop Stack Frame',
        explanation:
          '`return next` places `15` in `ACC`, restores `FP` to `0x7FF8`, resets `SP` to `0x7FE8` (instantly reclaiming `boost()`\'s stack memory in O(1)), and jumps `PC` back to Line 8.',
        registers: {
          pc: 'Line 8 (0x0024)',
          sp: '0x7FE8',
          fp: '0x7FF8',
          acc: 'Smi(15)',
          r0: '5 (pts)',
          r1: 'ptr -> 0x2040',
          changed: ['pc', 'sp', 'fp', 'acc']
        },
        stackFrames: [
          {
            id: 'global',
            title: 'Global Frame (Resumed)',
            baseAddr: '0x7FF8',
            active: true,
            slots: [
              { offset: '0x7FF0', name: 'pts', kind: 'primitive', value: 'Smi(5)' },
              { offset: '0x7FEC', name: 'player', kind: 'pointer', value: 'ptr -> 0x2040', pointsTo: '0x2040' },
              { offset: '0x7FE8', name: 'total', kind: 'primitive', value: 'Smi(15) <- ACC' }
            ]
          }
        ],
        heapBlocks: [
          {
            address: '0x2040',
            label: 'Object (player)',
            mapTag: 'Map(M2)',
            fields: { name: '"Ada"', score: '15' }
          }
        ]
      }
    ]
  },
  {
    id: 'pointer-reassignment-gc',
    title: 'Pointer Reassignment vs Mutation & Heap Orphan',
    subtitle: 'Shows why `b = newObj` moves pointers while `a = null` orphans Heap blocks',
    code: [
      'let a = { x: 1 };',
      'let b = a;',
      'b.x = 2;',
      'b = { x: 9 };',
      'a = null;'
    ],
    steps: [
      {
        activeLine: 1,
        instruction: 'CreateObjectLiteral -> 0x3000 · Star a',
        title: '1. Allocate Object #1 on Heap (0x3000)',
        explanation:
          '`a` on the Stack holds pointer `0x3000` pointing to `{ x: 1 }` on the Heap.',
        registers: {
          pc: 'Line 1 (0x0004)',
          sp: '0x7FF4',
          fp: '0x7FF8',
          acc: 'ptr -> 0x3000',
          r0: 'ptr -> 0x3000',
          r1: '<empty>',
          changed: ['pc', 'acc', 'r0']
        },
        stackFrames: [
          {
            id: 'g',
            title: 'Global Frame',
            baseAddr: '0x7FF8',
            active: true,
            slots: [{ offset: '0x7FF4', name: 'a', kind: 'pointer', value: 'ptr -> 0x3000', pointsTo: '0x3000' }]
          }
        ],
        heapBlocks: [
          {
            address: '0x3000',
            label: 'Object #1',
            mapTag: 'Map(M1)',
            fields: { x: '1' },
            highlighted: true
          }
        ]
      },
      {
        activeLine: 2,
        instruction: 'Ldar a · Star b',
        title: '2. Copy Stack Pointer (Aliasing 0x3000)',
        explanation:
          '`let b = a` copies the 64-bit address `0x3000` into `b`\'s Stack slot. Both Stack slots now alias the exact same Heap block.',
        registers: {
          pc: 'Line 2 (0x0008)',
          sp: '0x7FF0',
          fp: '0x7FF8',
          acc: 'ptr -> 0x3000',
          r0: 'ptr -> 0x3000',
          r1: 'ptr -> 0x3000',
          changed: ['pc', 'sp', 'r1']
        },
        stackFrames: [
          {
            id: 'g',
            title: 'Global Frame',
            baseAddr: '0x7FF8',
            active: true,
            slots: [
              { offset: '0x7FF4', name: 'a', kind: 'pointer', value: 'ptr -> 0x3000', pointsTo: '0x3000' },
              { offset: '0x7FF0', name: 'b', kind: 'pointer', value: 'ptr -> 0x3000', pointsTo: '0x3000' }
            ]
          }
        ],
        heapBlocks: [
          {
            address: '0x3000',
            label: 'Object #1 (Shared)',
            mapTag: 'Map(M1)',
            fields: { x: '1' }
          }
        ]
      },
      {
        activeLine: 3,
        instruction: 'StaNamedProperty r1(b), "x", Smi(2)',
        title: '3. Mutating via b Updates a.x Too',
        explanation:
          'Following `b` (`0x3000`) mutates `0x3000.x` to `2` in-place. `a.x` also reads `2` because both pointers target `0x3000`.',
        registers: {
          pc: 'Line 3 (0x000C)',
          sp: '0x7FF0',
          fp: '0x7FF8',
          acc: 'Smi(2)',
          r0: 'ptr -> 0x3000',
          r1: 'ptr -> 0x3000',
          changed: ['pc', 'acc']
        },
        stackFrames: [
          {
            id: 'g',
            title: 'Global Frame',
            baseAddr: '0x7FF8',
            active: true,
            slots: [
              { offset: '0x7FF4', name: 'a', kind: 'pointer', value: 'ptr -> 0x3000', pointsTo: '0x3000' },
              { offset: '0x7FF0', name: 'b', kind: 'pointer', value: 'ptr -> 0x3000', pointsTo: '0x3000' }
            ]
          }
        ],
        heapBlocks: [
          {
            address: '0x3000',
            label: 'Object #1',
            mapTag: 'Map(M1)',
            fields: { x: '2 (mutated)' },
            highlighted: true
          }
        ]
      },
      {
        activeLine: 4,
        instruction: 'CreateObjectLiteral -> 0x3080 · Star b',
        title: '4. Reassigning b Allocates New Heap Object (0x3080)',
        explanation:
          '`b = { x: 9 }` allocates a fresh Heap block at `0x3080` and overwrites `b`\'s Stack slot with `0x3080`. `a` still points to `0x3000`!',
        registers: {
          pc: 'Line 4 (0x0010)',
          sp: '0x7FF0',
          fp: '0x7FF8',
          acc: 'ptr -> 0x3080',
          r0: 'ptr -> 0x3000',
          r1: 'ptr -> 0x3080',
          changed: ['pc', 'acc', 'r1']
        },
        stackFrames: [
          {
            id: 'g',
            title: 'Global Frame',
            baseAddr: '0x7FF8',
            active: true,
            slots: [
              { offset: '0x7FF4', name: 'a', kind: 'pointer', value: 'ptr -> 0x3000', pointsTo: '0x3000' },
              { offset: '0x7FF0', name: 'b', kind: 'pointer', value: 'ptr -> 0x3080', pointsTo: '0x3080' }
            ]
          }
        ],
        heapBlocks: [
          {
            address: '0x3000',
            label: 'Object #1',
            mapTag: 'Map(M1)',
            fields: { x: '2' }
          },
          {
            address: '0x3080',
            label: 'Object #2',
            mapTag: 'Map(M1)',
            fields: { x: '9' },
            highlighted: true
          }
        ]
      },
      {
        activeLine: 5,
        instruction: 'LdaNull · Star a',
        title: '5. Setting a = null Orphans 0x3000 for GC Sweep',
        explanation:
          'Overwriting `a` with `null` removes the final Stack reference to `0x3000`. On the next GC cycle, `0x3000` is unreachable and swept, while `0x3080` stays live via `b`.',
        registers: {
          pc: 'Line 5 (0x0014)',
          sp: '0x7FF0',
          fp: '0x7FF8',
          acc: 'null (0x0)',
          r0: 'null',
          r1: 'ptr -> 0x3080',
          changed: ['pc', 'acc', 'r0']
        },
        stackFrames: [
          {
            id: 'g',
            title: 'Global Frame',
            baseAddr: '0x7FF8',
            active: true,
            slots: [
              { offset: '0x7FF4', name: 'a', kind: 'primitive', value: 'null' },
              { offset: '0x7FF0', name: 'b', kind: 'pointer', value: 'ptr -> 0x3080', pointsTo: '0x3080' }
            ]
          }
        ],
        heapBlocks: [
          {
            address: '0x3000',
            label: 'Object #1 (Orphaned)',
            mapTag: 'Map(M1)',
            fields: { x: '2' },
            unreachable: true
          },
          {
            address: '0x3080',
            label: 'Object #2 (Live)',
            mapTag: 'Map(M1)',
            fields: { x: '9' }
          }
        ]
      }
    ]
  }
];

export const StackHeapRegisterLab: React.FC = () => {
  const [scenarioId, setScenarioId] = useState<string>(SHR_SCENARIOS[0].id);
  const [stepIdx, setStepIdx] = useState<number>(0);
  const [playing, setPlaying] = useState<boolean>(false);
  const stageRef = useRef<HTMLDivElement>(null);

  const scenario =
    SHR_SCENARIOS.find((s) => s.id === scenarioId) ?? SHR_SCENARIOS[0];
  const step = scenario.steps[Math.min(stepIdx, scenario.steps.length - 1)];

  useEffect(() => {
    if (!playing) return;
    if (stepIdx >= scenario.steps.length - 1) {
      setPlaying(false);
      return;
    }
    const t = window.setTimeout(() => {
      setStepIdx((s) => Math.min(scenario.steps.length - 1, s + 1));
    }, 1500);
    return () => window.clearTimeout(t);
  }, [playing, stepIdx, scenario.steps.length]);

  const registerItems: Array<{
    key: keyof Omit<RegisterState, 'changed'>;
    label: string;
    role: string;
    val: string;
  }> = [
    { key: 'pc', label: 'PC / IP', role: 'Instruction Pointer', val: step.registers.pc },
    { key: 'sp', label: 'SP', role: 'Stack Top Address', val: step.registers.sp },
    { key: 'fp', label: 'FP', role: 'Active Frame Anchor', val: step.registers.fp },
    { key: 'acc', label: 'ACC', role: 'Accumulator / Return', val: step.registers.acc },
    { key: 'r0', label: 'r0', role: 'Virtual Reg 0', val: step.registers.r0 },
    { key: 'r1', label: 'r1', role: 'Virtual Reg 1', val: step.registers.r1 }
  ];

  // Build active pointer mappings for visual indicator badge matching
  const pointerColorMap: Record<string, string> = {
    '0x2010': 'border-amber-300 bg-amber-50/70 text-amber-900',
    '0x2040': 'border-indigo-300 bg-indigo-50/70 text-indigo-900',
    '0x3000': 'border-sky-300 bg-sky-50/70 text-sky-900',
    '0x3080': 'border-emerald-300 bg-emerald-50/70 text-emerald-900'
  };

  return (
    <div className="space-y-5">
      {/* Scenario Selector */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {SHR_SCENARIOS.map((sc) => {
          const active = sc.id === scenario.id;
          return (
            <button
              key={sc.id}
              type="button"
              onClick={() => {
                setPlaying(false);
                setScenarioId(sc.id);
                setStepIdx(0);
                requestAnimationFrame(() => scrollToStage(stageRef.current));
              }}
              className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                active
                  ? 'bg-white border-sky-600 ring-1 ring-sky-600'
                  : 'bg-white border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="font-display text-sm font-bold text-slate-900">
                {sc.title}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">{sc.subtitle}</div>
            </button>
          );
        })}
      </div>

      {/* Main Split: Architectural Diagram (Left 8) + Source & Controls (Right 4) */}
      <div ref={stageRef} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start scroll-mt-20">
        {/* Visual Illustration Stage */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          {/* 1. CPU / VM REGISTERS BANK */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                <Cpu className="w-4 h-4 text-sky-600" />
                <span>1. CPU &amp; Ignition VM Registers (Fastest Silicon / Register File)</span>
              </div>
              <span className="font-mono text-[11px] text-slate-500">
                {step.instruction}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              {registerItems.map((reg) => {
                const isChanged = step.registers.changed.includes(reg.key);
                return (
                  <div
                    key={reg.key}
                    className={`p-3 rounded-lg border transition-colors ${
                      isChanged
                        ? 'bg-sky-50 border-sky-400 ring-1 ring-sky-200'
                        : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-bold text-slate-900">
                        {reg.label}
                      </span>
                      {isChanged && (
                        <span className="font-mono text-[10px] font-semibold text-sky-700">
                          UPDATED
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-xs font-semibold text-sky-900 mt-1.5 truncate tabular-nums">
                      {reg.val}
                    </div>
                    <div className="text-[10px] text-slate-500 mt-0.5 truncate">
                      {reg.role}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 2. STACK <-> POINTER BRIDGE <-> HEAP ILLUSTRATION */}
          <div className="blueprint-grid rounded-xl border border-slate-200 p-4 sm:p-5">
            <div className="grid grid-cols-1 md:grid-cols-11 gap-4 items-start">
              {/* STACK COLUMN (5 cols) */}
              <div className="md:col-span-5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900">
                    2. Call Stack (LIFO · Grows Downward)
                  </span>
                  <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                    SP = {step.registers.sp}
                  </span>
                </div>

                <div className="space-y-3">
                  {step.stackFrames.map((frame) => (
                    <div
                      key={frame.id}
                      className={`rounded-xl border p-3.5 bg-white transition-all ${
                        frame.active
                          ? 'border-sky-500 ring-2 ring-sky-100'
                          : 'border-slate-200 opacity-85'
                      }`}
                    >
                      <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100">
                        <span className="font-mono text-xs font-bold text-slate-900">
                          {frame.title}
                        </span>
                        <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                          FP: {frame.baseAddr}
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        {frame.slots.map((slot) => (
                          <div
                            key={slot.offset + slot.name}
                            className={`px-2.5 py-1.5 rounded-md border font-mono text-[11px] flex items-center justify-between gap-2 ${
                              slot.pointsTo && pointerColorMap[slot.pointsTo]
                                ? pointerColorMap[slot.pointsTo]
                                : slot.kind === 'meta'
                                ? 'bg-slate-100 border-slate-200 text-slate-700'
                                : 'bg-slate-50 border-slate-200 text-slate-900'
                            }`}
                          >
                            <div className="min-w-0">
                              <span className="text-[10px] opacity-65 mr-1.5 tabular-nums">
                                {slot.offset}
                              </span>
                              <span className="font-semibold">{slot.name}</span>
                            </div>
                            <span className="shrink-0 font-semibold tabular-nums">
                              {slot.value}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* POINTER BRIDGE (1 col) */}
              <div className="hidden md:flex md:col-span-1 flex-col items-center justify-center pt-16 space-y-3 text-slate-400">
                <ArrowRight className="w-5 h-5 text-indigo-500" />
                <span className="font-mono text-[10px] text-center text-slate-500 leading-tight">
                  64-bit
                  <br />
                  Ptr Ref
                </span>
                <ArrowRight className="w-5 h-5 text-sky-500" />
              </div>

              {/* HEAP COLUMN (5 cols) */}
              <div className="md:col-span-5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900">
                    3. Managed Heap (Dynamic Objects)
                  </span>
                  <span className="font-mono text-[10px] text-slate-500">
                    GC Traced
                  </span>
                </div>

                <div className="space-y-3">
                  {step.heapBlocks.map((block) => (
                    <div
                      key={block.address}
                      className={`rounded-xl border p-3.5 bg-white transition-all ${
                        block.unreachable
                          ? 'border-dashed border-red-300 bg-red-50/40 opacity-75'
                          : block.highlighted
                          ? 'border-indigo-500 ring-2 ring-indigo-100'
                          : pointerColorMap[block.address]
                          ? pointerColorMap[block.address]
                          : 'border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-200/60 font-mono text-xs">
                        <span className="font-bold text-slate-900">{block.label}</span>
                        <span className="font-semibold tabular-nums">{block.address}</span>
                      </div>

                      <div className="font-mono text-[11px] space-y-1">
                        <div className="text-slate-500">
                          HiddenClass: <span className="text-slate-800">{block.mapTag}</span>
                        </div>
                        {Object.entries(block.fields).map(([k, v]) => (
                          <div
                            key={k}
                            className="flex items-center justify-between bg-white/80 px-2 py-1 rounded border border-slate-200/70"
                          >
                            <span className="text-slate-600">{k}:</span>
                            <span className="font-semibold text-slate-900">{v}</span>
                          </div>
                        ))}
                        {block.unreachable && (
                          <div className="text-[10px] font-bold text-red-700 pt-1">
                            UNREACHABLE FROM STACK -&gt; READY FOR GC SWEEP
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Controls & Code Trace */}
        <div className="lg:col-span-4 lg:sticky lg:top-20 space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
              <span className="font-mono text-xs font-semibold text-slate-700 tabular-nums">
                Step {stepIdx + 1} / {scenario.steps.length}
              </span>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPlaying((p) => !p)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
                >
                  {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  <span>{playing ? 'Pause' : 'Play'}</span>
                </button>
                <button
                  type="button"
                  disabled={stepIdx === 0}
                  onClick={() => {
                    setPlaying(false);
                    setStepIdx((s) => Math.max(0, s - 1));
                  }}
                  aria-label="Previous Step"
                  className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={stepIdx >= scenario.steps.length - 1}
                  onClick={() => {
                    setPlaying(false);
                    setStepIdx((s) => Math.min(scenario.steps.length - 1, s + 1));
                  }}
                  aria-label="Next Step"
                  className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlaying(false);
                    setStepIdx(0);
                  }}
                  aria-label="Reset Trace"
                  className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="bg-slate-900 text-slate-200 p-4 font-mono text-xs overflow-x-auto">
              {scenario.code.map((line, i) => {
                const lineNum = i + 1;
                const active = step.activeLine === lineNum;
                return (
                  <div
                    key={i}
                    className={`flex items-center gap-3 px-2 py-1 rounded ${
                      active ? 'bg-sky-500/30 text-white font-semibold' : 'opacity-80'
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

            <div className="p-5 border-t border-slate-200 space-y-2">
              <h3 className="font-display text-sm font-bold text-slate-900">
                {step.title}
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                {step.explanation}
              </p>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
            <div className="text-xs font-bold text-slate-900">
              Memory Hierarchy Speed Comparison
            </div>
            <div className="space-y-1.5 font-mono text-[11px]">
              <div className="flex justify-between text-slate-700">
                <span>CPU Registers (PC/SP/ACC)</span>
                <span className="font-semibold text-emerald-700 tabular-nums">~0.3 ns (1 cycle)</span>
              </div>
              <div className="flex justify-between text-slate-700">
                <span>Call Stack (L1 Cache hot)</span>
                <span className="font-semibold text-sky-700 tabular-nums">~1 ns (O(1) SP bump)</span>
              </div>
              <div className="flex justify-between text-slate-700">
                <span>Managed Heap (Pointer chase)</span>
                <span className="font-semibold text-indigo-700 tabular-nums">~10–80 ns + GC</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
