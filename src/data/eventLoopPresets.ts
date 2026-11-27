import { EventLoopPreset } from '../types/engine';

export const EVENT_LOOP_PRESETS: EventLoopPreset[] = [
  {
    id: 'sync-micro-macro',
    name: 'Sync vs Microtask vs Macrotask',
    category: 'Task Scheduling',
    summary:
      'Demonstrates why Promise.then reactions always drain completely before the Event Loop picks the next setTimeout macrotask.',
    code: [
      "console.log('1. Sync start');",
      "setTimeout(() => {",
      "  console.log('2. setTimeout (Macrotask)');",
      "}, 0);",
      "Promise.resolve('OK').then((val) => {",
      "  console.log('3. Promise.then (Microtask)');",
      "});",
      "queueMicrotask(() => {",
      "  console.log('4. queueMicrotask');",
      "});",
      "console.log('5. Sync end');"
    ],
    steps: [
      {
        stepNumber: 1,
        activeLine: 1,
        phase: 'execute-stack',
        title: 'Main Script Pushed & Line 1 Executes',
        explanation:
          'The global script executes as the initial Task. console.log runs synchronously on the Call Stack and outputs immediately.',
        callStack: [{ id: 'g', name: 'Global Script', type: 'global' }],
        webApis: [],
        microtaskQueue: [],
        macrotaskQueue: [],
        promises: [],
        consoleOutput: ['1. Sync start']
      },
      {
        stepNumber: 2,
        activeLine: 2,
        phase: 'execute-stack',
        title: 'setTimeout Registered in Host Web APIs',
        explanation:
          'setTimeout(cb, 0) hands the timer off to the browser Host environment. Even with 0ms, HTML spec clamps nested timers or schedules a Task in the Macrotask Queue.',
        callStack: [
          { id: 'g', name: 'Global Script', type: 'global' },
          { id: 'st', name: 'setTimeout(cb, 0)', type: 'macrotask' }
        ],
        webApis: [{ id: 'w1', label: 'Timer (0ms)', source: 'setTimeout', kind: 'webapi', delayMs: 0 }],
        microtaskQueue: [],
        macrotaskQueue: [],
        promises: [],
        consoleOutput: ['1. Sync start']
      },
      {
        stepNumber: 3,
        activeLine: 2,
        phase: 'execute-stack',
        title: 'Timer Completes & Enqueues Macrotask',
        explanation:
          'The host timer finishes immediately and places its callback into the Macrotask Queue. It CANNOT interrupt the currently running Call Stack.',
        callStack: [{ id: 'g', name: 'Global Script', type: 'global' }],
        webApis: [],
        microtaskQueue: [],
        macrotaskQueue: [{ id: 'm1', label: '() => log("2. setTimeout")', source: 'setTimeout', kind: 'macrotask' }],
        promises: [],
        consoleOutput: ['1. Sync start']
      },
      {
        stepNumber: 4,
        activeLine: 5,
        phase: 'execute-stack',
        title: 'Promise.resolve().then() Schedules Microtask',
        explanation:
          'Promise.resolve("OK") creates a fulfilled Promise slot immediately. Calling .then(cb) sees [[PromiseState]] is already "fulfilled", so it wraps cb in a PromiseReactionJob and pushes it to the Microtask Queue.',
        callStack: [
          { id: 'g', name: 'Global Script', type: 'global' },
          { id: 'pr', name: 'Promise.resolve().then()', type: 'microtask' }
        ],
        webApis: [],
        microtaskQueue: [{ id: 'mi1', label: '(val) => log("3. Promise.then")', source: 'Promise.then', kind: 'microtask' }],
        macrotaskQueue: [{ id: 'm1', label: '() => log("2. setTimeout")', source: 'setTimeout', kind: 'macrotask' }],
        promises: [
          {
            id: 'p1',
            name: 'p1 (Promise.resolve)',
            state: 'fulfilled',
            result: '"OK"',
            fulfillReactions: ['cb -> Microtask Queue'],
            rejectReactions: []
          }
        ],
        consoleOutput: ['1. Sync start']
      },
      {
        stepNumber: 5,
        activeLine: 8,
        phase: 'execute-stack',
        title: 'queueMicrotask Enqueues Second Microtask',
        explanation:
          'queueMicrotask() directly appends a job to the Microtask Queue without creating a Promise wrapper.',
        callStack: [
          { id: 'g', name: 'Global Script', type: 'global' },
          { id: 'qm', name: 'queueMicrotask(cb)', type: 'microtask' }
        ],
        webApis: [],
        microtaskQueue: [
          { id: 'mi1', label: '(val) => log("3. Promise.then")', source: 'Promise.then', kind: 'microtask' },
          { id: 'mi2', label: '() => log("4. queueMicrotask")', source: 'queueMicrotask', kind: 'microtask' }
        ],
        macrotaskQueue: [{ id: 'm1', label: '() => log("2. setTimeout")', source: 'setTimeout', kind: 'macrotask' }],
        promises: [
          {
            id: 'p1',
            name: 'p1 (Promise.resolve)',
            state: 'fulfilled',
            result: '"OK"',
            fulfillReactions: ['cb -> Microtask Queue'],
            rejectReactions: []
          }
        ],
        consoleOutput: ['1. Sync start']
      },
      {
        stepNumber: 6,
        activeLine: 11,
        phase: 'execute-stack',
        title: 'Final Synchronous Statement & Stack Clears',
        explanation:
          'Line 11 logs "5. Sync end". Now the Global Script frame finishes and pops off the Call Stack, reaching the Microtask Checkpoint.',
        callStack: [{ id: 'g', name: 'Global Script', type: 'global' }],
        webApis: [],
        microtaskQueue: [
          { id: 'mi1', label: '(val) => log("3. Promise.then")', source: 'Promise.then', kind: 'microtask' },
          { id: 'mi2', label: '() => log("4. queueMicrotask")', source: 'queueMicrotask', kind: 'microtask' }
        ],
        macrotaskQueue: [{ id: 'm1', label: '() => log("2. setTimeout")', source: 'setTimeout', kind: 'macrotask' }],
        promises: [
          {
            id: 'p1',
            name: 'p1 (Promise.resolve)',
            state: 'fulfilled',
            result: '"OK"',
            fulfillReactions: [],
            rejectReactions: []
          }
        ],
        consoleOutput: ['1. Sync start', '5. Sync end']
      },
      {
        stepNumber: 7,
        activeLine: 6,
        phase: 'drain-microtasks',
        title: 'Microtask Checkpoint: Drain First Microtask',
        explanation:
          'Before checking the Macrotask Queue or rendering, the Event Loop drains the entire Microtask Queue FIFO. First, the Promise.then callback runs.',
        callStack: [{ id: 'mi1', name: 'Promise.then callback', type: 'microtask', vars: { val: '"OK"' } }],
        webApis: [],
        microtaskQueue: [{ id: 'mi2', label: '() => log("4. queueMicrotask")', source: 'queueMicrotask', kind: 'microtask' }],
        macrotaskQueue: [{ id: 'm1', label: '() => log("2. setTimeout")', source: 'setTimeout', kind: 'macrotask' }],
        promises: [
          {
            id: 'p1',
            name: 'p1 (Promise.resolve)',
            state: 'fulfilled',
            result: '"OK"',
            fulfillReactions: [],
            rejectReactions: []
          }
        ],
        consoleOutput: ['1. Sync start', '5. Sync end', '3. Promise.then (Microtask)']
      },
      {
        stepNumber: 8,
        activeLine: 9,
        phase: 'drain-microtasks',
        title: 'Microtask Checkpoint: Drain Remaining Microtask',
        explanation:
          'The second microtask runs before any rendering or macrotask occurs. Now the Microtask Queue becomes empty.',
        callStack: [{ id: 'mi2', name: 'queueMicrotask callback', type: 'microtask' }],
        webApis: [],
        microtaskQueue: [],
        macrotaskQueue: [{ id: 'm1', label: '() => log("2. setTimeout")', source: 'setTimeout', kind: 'macrotask' }],
        promises: [
          {
            id: 'p1',
            name: 'p1 (Promise.resolve)',
            state: 'fulfilled',
            result: '"OK"',
            fulfillReactions: [],
            rejectReactions: []
          }
        ],
        consoleOutput: ['1. Sync start', '5. Sync end', '3. Promise.then (Microtask)', '4. queueMicrotask']
      },
      {
        stepNumber: 9,
        activeLine: 9,
        phase: 'render-paint',
        title: 'Render Opportunity (VSync Check)',
        explanation:
          'With Call Stack and Microtask Queue both empty, the browser checks if ~16.6ms has elapsed for a frame paint before moving to the next Macrotask.',
        callStack: [],
        webApis: [],
        microtaskQueue: [],
        macrotaskQueue: [{ id: 'm1', label: '() => log("2. setTimeout")', source: 'setTimeout', kind: 'macrotask' }],
        promises: [],
        consoleOutput: ['1. Sync start', '5. Sync end', '3. Promise.then (Microtask)', '4. queueMicrotask']
      },
      {
        stepNumber: 10,
        activeLine: 3,
        phase: 'pick-macrotask',
        title: 'Event Loop Picks Next Macrotask',
        explanation:
          'The Event Loop dequeues one Macrotask (setTimeout callback) and pushes it onto the Call Stack. It logs "2. setTimeout (Macrotask)" and completes.',
        callStack: [{ id: 'm1', name: 'setTimeout callback', type: 'macrotask' }],
        webApis: [],
        microtaskQueue: [],
        macrotaskQueue: [],
        promises: [],
        consoleOutput: [
          '1. Sync start',
          '5. Sync end',
          '3. Promise.then (Microtask)',
          '4. queueMicrotask',
          '2. setTimeout (Macrotask)'
        ]
      }
    ]
  },
  {
    id: 'async-await-desugar',
    name: 'async / await Internal Desugaring',
    category: 'Coroutines & Microtasks',
    summary:
      'Shows how await suspends an async function execution context onto the Heap and resumes the rest of the function via a Microtask.',
    code: [
      "async function fetchUser() {",
      "  console.log('A: inside fetchUser');",
      "  const data = await Promise.resolve({ id: 7 });",
      "  console.log('B: resumed with id =', data.id);",
      "}",
      "console.log('1: before call');",
      "fetchUser();",
      "Promise.resolve().then(() => console.log('2: sibling microtask'));",
      "console.log('3: after call');"
    ],
    steps: [
      {
        stepNumber: 1,
        activeLine: 6,
        phase: 'execute-stack',
        title: 'Synchronous Execution Begins',
        explanation:
          'fetchUser is hoisted as an AsyncFunction. Execution starts at line 6 and logs "1: before call".',
        callStack: [{ id: 'g', name: 'Global Script', type: 'global' }],
        webApis: [],
        microtaskQueue: [],
        macrotaskQueue: [],
        promises: [],
        consoleOutput: ['1: before call']
      },
      {
        stepNumber: 2,
        activeLine: 2,
        phase: 'execute-stack',
        title: 'fetchUser() Runs Synchronously Until First await',
        explanation:
          'Calling an async function does NOT defer its body! Everything before the first await executes synchronously on the Call Stack.',
        callStack: [
          { id: 'g', name: 'Global Script', type: 'global' },
          { id: 'fu', name: 'fetchUser() [AsyncFrame]', type: 'async', status: 'active' }
        ],
        webApis: [],
        microtaskQueue: [],
        macrotaskQueue: [],
        promises: [
          {
            id: 'ret',
            name: 'fetchUser() return Promise',
            state: 'pending',
            result: 'undefined',
            fulfillReactions: [],
            rejectReactions: []
          }
        ],
        consoleOutput: ['1: before call', 'A: inside fetchUser']
      },
      {
        stepNumber: 3,
        activeLine: 3,
        phase: 'execute-stack',
        title: 'await Suspends Execution Context & Wraps in Promise.resolve',
        explanation:
          'await evaluates Promise.resolve({ id: 7 }), attaches an internal AsyncFunctionAwait reaction to resume fetchUser, suspends fetchUser\'s frame off the Call Stack (saved on the Heap), and returns a pending Promise to the caller!',
        callStack: [{ id: 'g', name: 'Global Script', type: 'global' }],
        webApis: [],
        microtaskQueue: [
          { id: 'res1', label: 'Resume fetchUser() [continuation]', source: 'await', kind: 'microtask' }
        ],
        macrotaskQueue: [],
        promises: [
          {
            id: 'ret',
            name: 'fetchUser() return Promise',
            state: 'pending',
            result: 'undefined',
            fulfillReactions: [],
            rejectReactions: []
          },
          {
            id: 'aw',
            name: 'awaited Promise.resolve',
            state: 'fulfilled',
            result: '{ id: 7 }',
            fulfillReactions: ['Resume fetchUser()'],
            rejectReactions: []
          }
        ],
        consoleOutput: ['1: before call', 'A: inside fetchUser']
      },
      {
        stepNumber: 4,
        activeLine: 8,
        phase: 'execute-stack',
        title: 'Caller Continues Synchronously; Sibling Microtask Queued',
        explanation:
          'Control returned to Global Script right after fetchUser(). Line 8 queues a sibling Promise.then microtask behind the await continuation.',
        callStack: [{ id: 'g', name: 'Global Script', type: 'global' }],
        webApis: [],
        microtaskQueue: [
          { id: 'res1', label: 'Resume fetchUser() [continuation]', source: 'await', kind: 'microtask' },
          { id: 'sib', label: '() => log("2: sibling microtask")', source: 'Promise.then', kind: 'microtask' }
        ],
        macrotaskQueue: [],
        promises: [
          {
            id: 'ret',
            name: 'fetchUser() return Promise',
            state: 'pending',
            result: 'undefined',
            fulfillReactions: [],
            rejectReactions: []
          }
        ],
        consoleOutput: ['1: before call', 'A: inside fetchUser']
      },
      {
        stepNumber: 5,
        activeLine: 9,
        phase: 'execute-stack',
        title: 'Line 9 Logs Synchronously & Global Script Pops',
        explanation:
          '"3: after call" logs while fetchUser is still paused! Now the Call Stack empties and Microtask Queue draining starts.',
        callStack: [{ id: 'g', name: 'Global Script', type: 'global' }],
        webApis: [],
        microtaskQueue: [
          { id: 'res1', label: 'Resume fetchUser() [continuation]', source: 'await', kind: 'microtask' },
          { id: 'sib', label: '() => log("2: sibling microtask")', source: 'Promise.then', kind: 'microtask' }
        ],
        macrotaskQueue: [],
        promises: [
          {
            id: 'ret',
            name: 'fetchUser() return Promise',
            state: 'pending',
            result: 'undefined',
            fulfillReactions: [],
            rejectReactions: []
          }
        ],
        consoleOutput: ['1: before call', 'A: inside fetchUser', '3: after call']
      },
      {
        stepNumber: 6,
        activeLine: 4,
        phase: 'drain-microtasks',
        title: 'Microtask Restores fetchUser Frame Onto Call Stack',
        explanation:
          'The continuation microtask restores fetchUser\'s suspended Execution Context back onto the Call Stack with data = { id: 7 }. Line 4 executes and fetchUser\'s returned Promise transitions to fulfilled!',
        callStack: [
          {
            id: 'fu2',
            name: 'fetchUser() [Resumed]',
            type: 'async',
            status: 'active',
            vars: { data: '{ id: 7 }' }
          }
        ],
        webApis: [],
        microtaskQueue: [
          { id: 'sib', label: '() => log("2: sibling microtask")', source: 'Promise.then', kind: 'microtask' }
        ],
        macrotaskQueue: [],
        promises: [
          {
            id: 'ret',
            name: 'fetchUser() return Promise',
            state: 'fulfilled',
            result: 'undefined',
            fulfillReactions: [],
            rejectReactions: []
          }
        ],
        consoleOutput: ['1: before call', 'A: inside fetchUser', '3: after call', 'B: resumed with id = 7']
      },
      {
        stepNumber: 7,
        activeLine: 8,
        phase: 'drain-microtasks',
        title: 'Sibling Microtask Executes',
        explanation:
          'Notice the exact FIFO order: "B: resumed" printed BEFORE "2: sibling microtask" because the await continuation entered the Microtask Queue earlier.',
        callStack: [{ id: 'sib', name: 'Promise.then callback', type: 'microtask' }],
        webApis: [],
        microtaskQueue: [],
        macrotaskQueue: [],
        promises: [
          {
            id: 'ret',
            name: 'fetchUser() return Promise',
            state: 'fulfilled',
            result: 'undefined',
            fulfillReactions: [],
            rejectReactions: []
          }
        ],
        consoleOutput: [
          '1: before call',
          'A: inside fetchUser',
          '3: after call',
          'B: resumed with id = 7',
          '2: sibling microtask'
        ]
      }
    ]
  },
  {
    id: 'microtask-starvation',
    name: 'Microtask Starvation & Render Blocking',
    category: 'Performance & Rendering',
    summary:
      'Demonstrates why recursive microtasks starve requestAnimationFrame, UI Paint, and setTimeout macrotasks.',
    code: [
      "requestAnimationFrame(() => {",
      "  console.log('Frame Painted (60fps)');",
      "});",
      "setTimeout(() => console.log('Macrotask ran'), 0);",
      "let count = 0;",
      "function floodMicrotasks() {",
      "  if (++count <= 3) {",
      "    console.log('Microtask #' + count);",
      "    queueMicrotask(floodMicrotasks);",
      "  }",
      "}",
      "queueMicrotask(floodMicrotasks);"
    ],
    steps: [
      {
        stepNumber: 1,
        activeLine: 1,
        phase: 'execute-stack',
        title: 'rAF and setTimeout Registered',
        explanation:
          'requestAnimationFrame schedules a callback before the next VSync Paint phase. setTimeout queues a macrotask.',
        callStack: [{ id: 'g', name: 'Global Script', type: 'global' }],
        webApis: [{ id: 'raf', label: 'rAF (Next VSync)', source: 'requestAnimationFrame', kind: 'raf' }],
        microtaskQueue: [],
        macrotaskQueue: [{ id: 'st', label: '() => log("Macrotask ran")', source: 'setTimeout', kind: 'macrotask' }],
        promises: [],
        consoleOutput: []
      },
      {
        stepNumber: 2,
        activeLine: 12,
        phase: 'execute-stack',
        title: 'Initial Microtask Queued & Script Finishes',
        explanation:
          'Line 12 enqueues floodMicrotasks. The Call Stack empties and enters the Microtask Checkpoint.',
        callStack: [{ id: 'g', name: 'Global Script', type: 'global' }],
        webApis: [{ id: 'raf', label: 'rAF (Next VSync)', source: 'requestAnimationFrame', kind: 'raf' }],
        microtaskQueue: [{ id: 'f1', label: 'floodMicrotasks() [1]', source: 'queueMicrotask', kind: 'microtask' }],
        macrotaskQueue: [{ id: 'st', label: '() => log("Macrotask ran")', source: 'setTimeout', kind: 'macrotask' }],
        promises: [],
        consoleOutput: []
      },
      {
        stepNumber: 3,
        activeLine: 9,
        phase: 'drain-microtasks',
        title: 'Microtask #1 Spawns Microtask #2 (Render Blocked)',
        explanation:
          'Unlike macrotasks (which run 1 per loop tick), the Microtask Queue MUST reach zero length before rendering can occur. Adding a microtask during draining extends the current checkpoint!',
        callStack: [{ id: 'f1', name: 'floodMicrotasks()', type: 'microtask', vars: { count: '1' } }],
        webApis: [{ id: 'raf', label: 'rAF (Blocked)', source: 'requestAnimationFrame', kind: 'raf' }],
        microtaskQueue: [{ id: 'f2', label: 'floodMicrotasks() [2]', source: 'queueMicrotask', kind: 'microtask' }],
        macrotaskQueue: [{ id: 'st', label: '() => log("Macrotask ran")', source: 'setTimeout', kind: 'macrotask' }],
        promises: [],
        consoleOutput: ['Microtask #1'],
        renderBlocked: true
      },
      {
        stepNumber: 4,
        activeLine: 9,
        phase: 'drain-microtasks',
        title: 'Microtask #2 Spawns Microtask #3 (Browser Tab Freezes if Infinite)',
        explanation:
          'The Event Loop cannot proceed to Paint or Input Events. In real apps, an infinite Promise chain freezes the entire browser tab UI!',
        callStack: [{ id: 'f2', name: 'floodMicrotasks()', type: 'microtask', vars: { count: '2' } }],
        webApis: [{ id: 'raf', label: 'rAF (Starved)', source: 'requestAnimationFrame', kind: 'raf' }],
        microtaskQueue: [{ id: 'f3', label: 'floodMicrotasks() [3]', source: 'queueMicrotask', kind: 'microtask' }],
        macrotaskQueue: [{ id: 'st', label: '() => log("Macrotask ran")', source: 'setTimeout', kind: 'macrotask' }],
        promises: [],
        consoleOutput: ['Microtask #1', 'Microtask #2'],
        renderBlocked: true
      },
      {
        stepNumber: 5,
        activeLine: 7,
        phase: 'drain-microtasks',
        title: 'Microtask #3 Stops Recursion — Queue Finally Empties',
        explanation:
          'count reaches 4, so no new microtask is queued. The Microtask Queue drains to zero, unblocking the Render Pipeline.',
        callStack: [{ id: 'f3', name: 'floodMicrotasks()', type: 'microtask', vars: { count: '3' } }],
        webApis: [{ id: 'raf', label: 'rAF (Ready)', source: 'requestAnimationFrame', kind: 'raf' }],
        microtaskQueue: [],
        macrotaskQueue: [{ id: 'st', label: '() => log("Macrotask ran")', source: 'setTimeout', kind: 'macrotask' }],
        promises: [],
        consoleOutput: ['Microtask #1', 'Microtask #2', 'Microtask #3'],
        renderBlocked: false
      },
      {
        stepNumber: 6,
        activeLine: 2,
        phase: 'render-paint',
        title: 'rAF & Render Phase Executes',
        explanation:
          'Now that the microtask checkpoint finished, the browser runs requestAnimationFrame callbacks and commits Style -> Layout -> Paint.',
        callStack: [{ id: 'raf', name: 'rAF callback', type: 'macrotask' }],
        webApis: [],
        microtaskQueue: [],
        macrotaskQueue: [{ id: 'st', label: '() => log("Macrotask ran")', source: 'setTimeout', kind: 'macrotask' }],
        promises: [],
        consoleOutput: ['Microtask #1', 'Microtask #2', 'Microtask #3', 'Frame Painted (60fps)']
      },
      {
        stepNumber: 7,
        activeLine: 4,
        phase: 'pick-macrotask',
        title: 'Macrotask Executes After Render',
        explanation:
          'Finally, the Event Loop dequeues setTimeout and executes it in the next turn.',
        callStack: [{ id: 'st', name: 'setTimeout callback', type: 'macrotask' }],
        webApis: [],
        microtaskQueue: [],
        macrotaskQueue: [],
        promises: [],
        consoleOutput: ['Microtask #1', 'Microtask #2', 'Microtask #3', 'Frame Painted (60fps)', 'Macrotask ran']
      }
    ]
  },
  {
    id: 'promise-chain-reactions',
    name: 'Promise Chaining & Error Bubbling',
    category: 'Promise Internals',
    summary:
      'Traces internal [[PromiseState]], [[PromiseFulfillReactions]], and how throwing inside .then() skips directly to .catch().',
    code: [
      "const p1 = new Promise((resolve) => {",
      "  resolve(10);",
      "});",
      "const p2 = p1.then((x) => {",
      "  throw new Error('Boom');",
      "});",
      "const p3 = p2.then((y) => console.log('Skipped:', y));",
      "p3.catch((err) => {",
      "  console.log('Caught:', err.message);",
      "  return 99;",
      "}).then((z) => console.log('Recovered:', z));"
    ],
    steps: [
      {
        stepNumber: 1,
        activeLine: 1,
        phase: 'execute-stack',
        title: 'Promise Executor Runs Synchronously',
        explanation:
          'The executor function passed to new Promise(fn) is invoked SYNCHRONOUSLY! Calling resolve(10) sets p1.[[PromiseState]] = "fulfilled" and [[PromiseResult]] = 10.',
        callStack: [
          { id: 'g', name: 'Global Script', type: 'global' },
          { id: 'ex', name: 'new Promise executor', type: 'function' }
        ],
        webApis: [],
        microtaskQueue: [],
        macrotaskQueue: [],
        promises: [
          {
            id: 'p1',
            name: 'p1',
            state: 'fulfilled',
            result: '10',
            fulfillReactions: [],
            rejectReactions: []
          }
        ],
        consoleOutput: []
      },
      {
        stepNumber: 2,
        activeLine: 4,
        phase: 'execute-stack',
        title: 'Chaining Creates Pending Promises p2, p3, p4',
        explanation:
          'Each .then() / .catch() synchronously allocates a NEW pending Promise. Because p1 is already fulfilled, p1.then() immediately enqueues a microtask for p1\'s handler.',
        callStack: [{ id: 'g', name: 'Global Script', type: 'global' }],
        webApis: [],
        microtaskQueue: [{ id: 't1', label: 'p1.then(x => throw Error)', source: 'Promise.then', kind: 'microtask' }],
        macrotaskQueue: [],
        promises: [
          { id: 'p1', name: 'p1', state: 'fulfilled', result: '10', fulfillReactions: [], rejectReactions: [] },
          { id: 'p2', name: 'p2', state: 'pending', result: 'undefined', fulfillReactions: ['p3 handler'], rejectReactions: ['p3 forwarder'] },
          { id: 'p3', name: 'p3', state: 'pending', result: 'undefined', fulfillReactions: [], rejectReactions: ['catch handler'] },
          { id: 'p4', name: 'p4 (.catch return)', state: 'pending', result: 'undefined', fulfillReactions: ['z => log(z)'], rejectReactions: [] }
        ],
        consoleOutput: []
      },
      {
        stepNumber: 3,
        activeLine: 5,
        phase: 'drain-microtasks',
        title: 'p1.then Throws — Rejects p2!',
        explanation:
          'Inside the microtask, throwing Error("Boom") is caught by the Promise Reaction Job wrapper, which rejects p2 with that Error and schedules p2\'s reject reaction.',
        callStack: [{ id: 't1', name: 'p1.then callback', type: 'microtask', vars: { x: '10' } }],
        webApis: [],
        microtaskQueue: [{ id: 't2', label: 'p2 reject -> forward to p3', source: 'PromiseReaction', kind: 'microtask' }],
        macrotaskQueue: [],
        promises: [
          { id: 'p1', name: 'p1', state: 'fulfilled', result: '10', fulfillReactions: [], rejectReactions: [] },
          { id: 'p2', name: 'p2', state: 'rejected', result: 'Error("Boom")', fulfillReactions: [], rejectReactions: [] },
          { id: 'p3', name: 'p3', state: 'pending', result: 'undefined', fulfillReactions: [], rejectReactions: ['catch handler'] },
          { id: 'p4', name: 'p4 (.catch return)', state: 'pending', result: 'undefined', fulfillReactions: ['z => log(z)'], rejectReactions: [] }
        ],
        consoleOutput: []
      },
      {
        stepNumber: 4,
        activeLine: 7,
        phase: 'drain-microtasks',
        title: 'p2 Rejection Skips p3 Fulfill Callback',
        explanation:
          'p2.then(y => ...) had no rejection handler, so the spec uses ThrowerFunction: it rejects p3 with the same Error("Boom") without running line 7.',
        callStack: [{ id: 't2', name: 'ThrowerFunction(err)', type: 'microtask' }],
        webApis: [],
        microtaskQueue: [{ id: 't3', label: 'p3.catch(err => ...)', source: 'Promise.catch', kind: 'microtask' }],
        macrotaskQueue: [],
        promises: [
          { id: 'p2', name: 'p2', state: 'rejected', result: 'Error("Boom")', fulfillReactions: [], rejectReactions: [] },
          { id: 'p3', name: 'p3', state: 'rejected', result: 'Error("Boom")', fulfillReactions: [], rejectReactions: [] },
          { id: 'p4', name: 'p4 (.catch return)', state: 'pending', result: 'undefined', fulfillReactions: ['z => log(z)'], rejectReactions: [] }
        ],
        consoleOutput: []
      },
      {
        stepNumber: 5,
        activeLine: 9,
        phase: 'drain-microtasks',
        title: '.catch() Handles Error & Fulfills p4 with 99',
        explanation:
          '.catch() is syntactic sugar for .then(undefined, onRejected). Returning 99 normally from .catch() fulfills p4 with 99 and enqueues the final .then().',
        callStack: [{ id: 't3', name: 'p3.catch callback', type: 'microtask', vars: { err: 'Error("Boom")' } }],
        webApis: [],
        microtaskQueue: [{ id: 't4', label: 'p4.then(z => log("Recovered:", z))', source: 'Promise.then', kind: 'microtask' }],
        macrotaskQueue: [],
        promises: [
          { id: 'p3', name: 'p3', state: 'rejected', result: 'Error("Boom")', fulfillReactions: [], rejectReactions: [] },
          { id: 'p4', name: 'p4 (.catch return)', state: 'fulfilled', result: '99', fulfillReactions: [], rejectReactions: [] }
        ],
        consoleOutput: ['Caught: Boom']
      },
      {
        stepNumber: 6,
        activeLine: 11,
        phase: 'drain-microtasks',
        title: 'Final Recovery .then() Runs',
        explanation:
          'The recovery handler receives z = 99 and logs "Recovered: 99". All microtasks are now drained.',
        callStack: [{ id: 't4', name: 'p4.then callback', type: 'microtask', vars: { z: '99' } }],
        webApis: [],
        microtaskQueue: [],
        macrotaskQueue: [],
        promises: [
          { id: 'p4', name: 'p4 (.catch return)', state: 'fulfilled', result: '99', fulfillReactions: [], rejectReactions: [] }
        ],
        consoleOutput: ['Caught: Boom', 'Recovered: 99']
      }
    ]
  }
];
