import { JsMechanismScenario, KeywordSpecEntry } from '../types/engine';

export const JS_MECHANISM_SCENARIOS: JsMechanismScenario[] = [
  {
    id: 'tdz-hoisting',
    title: 'var vs let vs const & Temporal Dead Zone',
    keywordFocus: 'var · let · const · function',
    specConcept: 'LexicalEnvironment vs VariableEnvironment & Creation Phase',
    summary:
      'Watch how the JS Engine allocates bindings during the Creation Phase before line 1 executes, initializing var to undefined while leaving let/const in an uninitialized Temporal Dead Zone (TDZ).',
    code: [
      'console.log(a); // undefined (hoisted var)',
      'console.log(b); // ReferenceError: TDZ!',
      'var a = 10;',
      'let b = 20;',
      'const c = { ok: true };'
    ],
    steps: [
      {
        activeLine: 0,
        title: 'Creation Phase (Before Line 1 Runs)',
        detail:
          'The engine parses the scope and creates bindings in memory BEFORE executing a single statement. var a is initialized to undefined in VariableEnvironment. let b and const c are allocated in LexicalEnvironment marked <uninitialized> (TDZ).',
        contexts: [
          {
            id: 'global',
            label: 'GlobalExecutionContext',
            phase: 'Creation Phase',
            thisBinding: 'window / globalThis',
            variableEnv: [{ name: 'a', kind: 'var', value: 'undefined', tdz: false }],
            lexicalEnv: [
              { name: 'b', kind: 'let', value: '<uninitialized>', tdz: true },
              { name: 'c', kind: 'const', value: '<uninitialized>', tdz: true }
            ],
            outerRef: null
          }
        ],
        heap: [],
        consoleLog: []
      },
      {
        activeLine: 1,
        title: 'Execution Phase: Reading var a Before Declaration',
        detail:
          'Line 1 resolves `a` in VariableEnvironment. Because `var` is initialized to `undefined` at creation time, reading it succeeds and logs `undefined`.',
        contexts: [
          {
            id: 'global',
            label: 'GlobalExecutionContext',
            phase: 'Execution Phase',
            thisBinding: 'window / globalThis',
            variableEnv: [{ name: 'a', kind: 'var', value: 'undefined', tdz: false }],
            lexicalEnv: [
              { name: 'b', kind: 'let', value: '<uninitialized>', tdz: true },
              { name: 'c', kind: 'const', value: '<uninitialized>', tdz: true }
            ],
            outerRef: null
          }
        ],
        heap: [],
        consoleLog: ['undefined']
      },
      {
        activeLine: 2,
        title: 'TDZ Access Violation on let b',
        detail:
          'Line 2 looks up `b` in LexicalEnvironment. The binding EXISTS (it was hoisted!), but its state is <uninitialized>. Per ECMA-262 GetBindingValue, accessing a TDZ binding throws ReferenceError.',
        contexts: [
          {
            id: 'global',
            label: 'GlobalExecutionContext',
            phase: 'Execution Phase',
            thisBinding: 'window / globalThis',
            variableEnv: [{ name: 'a', kind: 'var', value: 'undefined', tdz: false }],
            lexicalEnv: [
              { name: 'b', kind: 'let', value: '<uninitialized> -> ReferenceError', tdz: true },
              { name: 'c', kind: 'const', value: '<uninitialized>', tdz: true }
            ],
            outerRef: null
          }
        ],
        heap: [],
        consoleLog: ['undefined', 'Uncaught ReferenceError: Cannot access "b" before initialization']
      },
      {
        activeLine: 4,
        title: 'Executing Assignments (Assuming Line 2 Guarded)',
        detail:
          'When execution reaches lines 3 and 4, `a` updates to 10 and `b` exits the TDZ with value 20.',
        contexts: [
          {
            id: 'global',
            label: 'GlobalExecutionContext',
            phase: 'Execution Phase',
            thisBinding: 'window / globalThis',
            variableEnv: [{ name: 'a', kind: 'var', value: '10', tdz: false }],
            lexicalEnv: [
              { name: 'b', kind: 'let', value: '20', tdz: false },
              { name: 'c', kind: 'const', value: '<uninitialized>', tdz: true }
            ],
            outerRef: null
          }
        ],
        heap: [],
        consoleLog: ['undefined', 'a = 10, b = 20']
      },
      {
        activeLine: 5,
        title: 'const Holds Immutable Reference to Mutable Heap Object',
        detail:
          '`const c` freezes the binding slot on the Stack/LexicalEnvironment to Heap pointer 0x4A0F. You cannot reassign `c = ...`, but `c.ok = false` mutates the Heap object directly.',
        contexts: [
          {
            id: 'global',
            label: 'GlobalExecutionContext',
            phase: 'Execution Phase',
            thisBinding: 'window / globalThis',
            variableEnv: [{ name: 'a', kind: 'var', value: '10', tdz: false }],
            lexicalEnv: [
              { name: 'b', kind: 'let', value: '20', tdz: false },
              { name: 'c', kind: 'const', value: 'ref -> 0x4A0F (locked)', tdz: false, heapRef: '0x4A0F' }
            ],
            outerRef: null
          }
        ],
        heap: [
          {
            address: '0x4A0F',
            label: 'Object Literal',
            type: 'Object',
            properties: { ok: 'true' },
            reachable: true
          }
        ],
        consoleLog: ['undefined', 'a = 10, b = 20', 'c -> Heap 0x4A0F']
      }
    ]
  },
  {
    id: 'closures-heap',
    title: 'Closures & [[Environment]] Heap Retention',
    keywordFocus: 'function · return · [[Environment]]',
    specConcept: 'Lexical Scoping & Closure Capture',
    summary:
      'See why inner functions still remember outer variables after the outer function pops off the Call Stack: the outer LexicalEnvironment is promoted to the Heap.',
    code: [
      'function createCounter(start) {',
      '  let count = start;',
      '  return function inc() {',
      '    count += 1;',
      '    return count;',
      '  };',
      '}',
      'const counter = createCounter(5);',
      'console.log(counter()); // 6'
    ],
    steps: [
      {
        activeLine: 8,
        title: 'Calling createCounter(5) Pushes New Stack Frame',
        detail:
          'Calling createCounter(5) creates a new Execution Context. `start = 5` and `count = 5` live inside createCounter\'s LexicalEnvironment.',
        contexts: [
          {
            id: 'global',
            label: 'GlobalExecutionContext',
            phase: 'Execution Phase',
            thisBinding: 'window',
            variableEnv: [],
            lexicalEnv: [{ name: 'counter', kind: 'const', value: '<uninitialized>', tdz: true }],
            outerRef: null
          },
          {
            id: 'cc',
            label: 'createCounter(5)',
            phase: 'Execution Phase',
            thisBinding: 'window',
            variableEnv: [],
            lexicalEnv: [
              { name: 'start', kind: 'param', value: '5', tdz: false },
              { name: 'count', kind: 'let', value: '5', tdz: false }
            ],
            outerRef: 'GlobalExecutionContext'
          }
        ],
        heap: [],
        consoleLog: []
      },
      {
        activeLine: 3,
        title: 'Creating inc() Captures [[Environment]] -> 0x7C20',
        detail:
          'When `inc` is instantiated, the engine detects `count` is referenced by `inc`. It allocates createCounter\'s LexicalEnvironment on the Heap (0x7C20) and sets inc.[[Environment]] = 0x7C20.',
        contexts: [
          {
            id: 'global',
            label: 'GlobalExecutionContext',
            phase: 'Execution Phase',
            thisBinding: 'window',
            variableEnv: [],
            lexicalEnv: [{ name: 'counter', kind: 'const', value: '<uninitialized>', tdz: true }],
            outerRef: null
          },
          {
            id: 'cc',
            label: 'createCounter(5) -> Escapes to Heap 0x7C20',
            phase: 'Execution Phase',
            thisBinding: 'window',
            variableEnv: [],
            lexicalEnv: [
              { name: 'start', kind: 'param', value: '5', tdz: false, heapRef: '0x7C20' },
              { name: 'count', kind: 'let', value: '5', tdz: false, heapRef: '0x7C20' }
            ],
            outerRef: 'GlobalExecutionContext'
          }
        ],
        heap: [
          {
            address: '0x7C20',
            label: 'Closure Scope (createCounter)',
            type: 'ClosureEnv',
            properties: { start: '5', count: '5' },
            reachable: true
          },
          {
            address: '0x81B0',
            label: 'Function inc()',
            type: 'Function',
            properties: { name: '"inc"' },
            closureRef: '0x7C20',
            reachable: true
          }
        ],
        consoleLog: []
      },
      {
        activeLine: 8,
        title: 'createCounter Pops, Yet 0x7C20 Survives GC',
        detail:
          'createCounter returns `0x81B0` into `const counter` and its Stack Frame is destroyed. Because `counter.[[Environment]]` points to `0x7C20`, the Garbage Collector keeps `0x7C20` alive!',
        contexts: [
          {
            id: 'global',
            label: 'GlobalExecutionContext',
            phase: 'Execution Phase',
            thisBinding: 'window',
            variableEnv: [],
            lexicalEnv: [{ name: 'counter', kind: 'const', value: 'ref -> 0x81B0', tdz: false, heapRef: '0x81B0' }],
            outerRef: null
          }
        ],
        heap: [
          {
            address: '0x7C20',
            label: 'Closure Scope (createCounter)',
            type: 'ClosureEnv',
            properties: { start: '5', count: '5' },
            reachable: true
          },
          {
            address: '0x81B0',
            label: 'Function inc()',
            type: 'Function',
            properties: { name: '"inc"' },
            closureRef: '0x7C20',
            reachable: true
          }
        ],
        consoleLog: []
      },
      {
        activeLine: 9,
        title: 'Calling counter() Mutates Heap Scope 0x7C20',
        detail:
          'invoking counter() pushes a fresh `inc()` frame whose `outerRef` is `0x7C20`. `count += 1` mutates `0x7C20.count` from 5 to 6 and returns 6.',
        contexts: [
          {
            id: 'global',
            label: 'GlobalExecutionContext',
            phase: 'Execution Phase',
            thisBinding: 'window',
            variableEnv: [],
            lexicalEnv: [{ name: 'counter', kind: 'const', value: 'ref -> 0x81B0', tdz: false, heapRef: '0x81B0' }],
            outerRef: null
          },
          {
            id: 'inc',
            label: 'inc()',
            phase: 'Execution Phase',
            thisBinding: 'window',
            variableEnv: [],
            lexicalEnv: [],
            outerRef: 'Heap 0x7C20 ([[Environment]])'
          }
        ],
        heap: [
          {
            address: '0x7C20',
            label: 'Closure Scope (createCounter)',
            type: 'ClosureEnv',
            properties: { start: '5', count: '6 (mutated)' },
            reachable: true
          },
          {
            address: '0x81B0',
            label: 'Function inc()',
            type: 'Function',
            properties: { name: '"inc"' },
            closureRef: '0x7C20',
            reachable: true
          }
        ],
        consoleLog: ['6']
      }
    ]
  },
  {
    id: 'this-new-prototype',
    title: 'this Binding, new Operator & Prototype Chain',
    keywordFocus: 'this · new · class · prototype · super',
    specConcept: '[[Construct]], [[Prototype]] Lookup & Dynamic this',
    summary:
      'Uncover the 4 exact steps the `new` keyword runs, how `this` is bound at call-site (and lexically in `=>` arrows), and how property lookups walk `[[Prototype]]`.',
    code: [
      'class Engine {',
      '  constructor(name) { this.name = name; }',
      '  start() { return this.name + " running"; }',
      '}',
      'const v8 = new Engine("V8");',
      'const detached = v8.start;',
      'console.log(v8.start());   // "V8 running"',
      'console.log(detached());   // TypeError in strict mode!'
    ],
    steps: [
      {
        activeLine: 1,
        title: 'Class Declaration Creates Constructor + Prototype Object',
        detail:
          '`class Engine` creates the constructor function at 0x2000 and an associated `Engine.prototype` object at 0x2004 containing `start()`.',
        contexts: [
          {
            id: 'global',
            label: 'GlobalExecutionContext',
            phase: 'Execution Phase',
            thisBinding: 'globalThis',
            variableEnv: [],
            lexicalEnv: [
              { name: 'Engine', kind: 'const', value: 'class -> 0x2000', tdz: false, heapRef: '0x2000' }
            ],
            outerRef: null
          }
        ],
        heap: [
          {
            address: '0x2000',
            label: 'class Engine (Constructor)',
            type: 'Function',
            properties: { prototype: '0x2004' },
            reachable: true
          },
          {
            address: '0x2004',
            label: 'Engine.prototype',
            type: 'Prototype',
            properties: { constructor: '0x2000', start: 'fn()' },
            prototypeRef: 'Object.prototype',
            reachable: true
          }
        ],
        consoleLog: []
      },
      {
        activeLine: 5,
        title: 'The 4 Internal Steps of `new Engine("V8")`',
        detail:
          '1) Allocate empty object 0x3010. 2) Set 0x3010.[[Prototype]] = Engine.prototype (0x2004). 3) Call constructor with `this = 0x3010`, setting `name: "V8"`. 4) Return 0x3010 (unless constructor explicitly returns another object).',
        contexts: [
          {
            id: 'global',
            label: 'GlobalExecutionContext',
            phase: 'Execution Phase',
            thisBinding: 'globalThis',
            variableEnv: [],
            lexicalEnv: [
              { name: 'Engine', kind: 'const', value: 'class -> 0x2000', tdz: false, heapRef: '0x2000' },
              { name: 'v8', kind: 'const', value: 'ref -> 0x3010', tdz: false, heapRef: '0x3010' }
            ],
            outerRef: null
          },
          {
            id: 'ctor',
            label: 'new Engine("V8")',
            phase: 'Execution Phase',
            thisBinding: '0x3010 (newly allocated instance)',
            variableEnv: [],
            lexicalEnv: [{ name: 'name', kind: 'param', value: '"V8"', tdz: false }],
            outerRef: 'GlobalExecutionContext'
          }
        ],
        heap: [
          {
            address: '0x3010',
            label: 'v8 Instance',
            type: 'Object',
            properties: { name: '"V8"' },
            prototypeRef: '0x2004',
            reachable: true
          },
          {
            address: '0x2004',
            label: 'Engine.prototype',
            type: 'Prototype',
            properties: { start: 'fn()' },
            prototypeRef: 'Object.prototype',
            reachable: true
          }
        ],
        consoleLog: []
      },
      {
        activeLine: 7,
        title: 'v8.start() — Implicit Binding + Prototype Lookup',
        detail:
          '`start` is not on 0x3010 directly, so JS walks `0x3010.[[Prototype]]` -> `0x2004` and finds `start`. Because it was invoked as `v8.start()`, the call-site binds `this = 0x3010`.',
        contexts: [
          {
            id: 'start1',
            label: 'v8.start()',
            phase: 'Execution Phase',
            thisBinding: '0x3010 (Implicit receiver: v8)',
            variableEnv: [],
            lexicalEnv: [],
            outerRef: 'GlobalExecutionContext'
          }
        ],
        heap: [
          {
            address: '0x3010',
            label: 'v8 Instance',
            type: 'Object',
            properties: { name: '"V8"' },
            prototypeRef: '0x2004',
            reachable: true
          },
          {
            address: '0x2004',
            label: 'Engine.prototype',
            type: 'Prototype',
            properties: { start: 'fn()' },
            reachable: true
          }
        ],
        consoleLog: ['"V8 running"']
      },
      {
        activeLine: 8,
        title: 'detached() — Lost Receiver in Strict Class Mode',
        detail:
          '`detached()` has NO receiver left of the dot. Inside `class` bodies (strict mode), default `this` is `undefined` (not window). Reading `undefined.name` throws TypeError!',
        contexts: [
          {
            id: 'start2',
            label: 'detached()',
            phase: 'Execution Phase',
            thisBinding: 'undefined (Strict mode, no receiver)',
            variableEnv: [],
            lexicalEnv: [],
            outerRef: 'GlobalExecutionContext'
          }
        ],
        heap: [
          {
            address: '0x3010',
            label: 'v8 Instance',
            type: 'Object',
            properties: { name: '"V8"' },
            prototypeRef: '0x2004',
            reachable: true
          }
        ],
        consoleLog: ['"V8 running"', 'TypeError: Cannot read properties of undefined (reading "name")']
      }
    ]
  },
  {
    id: 'generators-yield',
    title: 'Generators (function* & yield) State Machine',
    keywordFocus: 'function* · yield · next()',
    specConcept: 'Generator Object & Suspended Execution Context',
    summary:
      'See how `yield` freezes a stack frame mid-execution onto the Heap without blocking the thread, and `.next(val)` pushes it back onto the Call Stack.',
    code: [
      'function* idGen() {',
      '  let id = 1;',
      '  const reset = yield id;',
      '  if (reset) id = 0;',
      '  yield ++id;',
      '}',
      'const gen = idGen();',
      'console.log(gen.next());     // { value: 1, done: false }',
      'console.log(gen.next(true)); // { value: 1, done: false }'
    ],
    steps: [
      {
        activeLine: 7,
        title: 'Calling idGen() Does NOT Run Line 2',
        detail:
          'Invoking a generator function immediately returns a suspended Generator Object (`0x9010`) storing its execution context, instruction pointer (line 1), and local variables on the Heap.',
        contexts: [
          {
            id: 'global',
            label: 'GlobalExecutionContext',
            phase: 'Execution Phase',
            thisBinding: 'globalThis',
            variableEnv: [],
            lexicalEnv: [{ name: 'gen', kind: 'const', value: 'Generator -> 0x9010', tdz: false, heapRef: '0x9010' }],
            outerRef: null
          }
        ],
        heap: [
          {
            address: '0x9010',
            label: 'Generator Frame (idGen)',
            type: 'GeneratorFrame',
            properties: { '[[GeneratorState]]': '"suspendedStart"', pc: 'Line 1', id: '<uninitialized>' },
            reachable: true
          }
        ],
        consoleLog: []
      },
      {
        activeLine: 3,
        title: 'gen.next() Resumes Until First yield',
        detail:
          'The engine pushes `0x9010` onto the Call Stack, sets `id = 1`, hits `yield id`, freezes the instruction pointer at Line 3, pops the frame back to Heap (`suspendedYield`), and returns `{ value: 1, done: false }`.',
        contexts: [
          {
            id: 'gen-frame',
            label: 'idGen() [Yielding -> Heap]',
            phase: 'Suspended on Heap',
            thisBinding: 'globalThis',
            variableEnv: [],
            lexicalEnv: [
              { name: 'id', kind: 'let', value: '1', tdz: false },
              { name: 'reset', kind: 'const', value: '<awaiting .next(arg)>', tdz: true }
            ],
            outerRef: 'GlobalExecutionContext'
          }
        ],
        heap: [
          {
            address: '0x9010',
            label: 'Generator Frame (idGen)',
            type: 'GeneratorFrame',
            properties: { '[[GeneratorState]]': '"suspendedYield"', pc: 'Line 3 (at yield)', id: '1' },
            reachable: true
          }
        ],
        consoleLog: ['{ value: 1, done: false }']
      },
      {
        activeLine: 5,
        title: 'gen.next(true) Injects `true` as Result of yield',
        detail:
          'The argument `true` passed to `.next(true)` replaces the suspended `yield id` expression! So `reset = true`, `id` resets to `0`, `++id` becomes `1`, and it yields `1` again.',
        contexts: [
          {
            id: 'gen-frame-2',
            label: 'idGen() [Resumed & Yielding]',
            phase: 'Suspended on Heap',
            thisBinding: 'globalThis',
            variableEnv: [],
            lexicalEnv: [
              { name: 'id', kind: 'let', value: '1', tdz: false },
              { name: 'reset', kind: 'const', value: 'true (from .next(true))', tdz: false }
            ],
            outerRef: 'GlobalExecutionContext'
          }
        ],
        heap: [
          {
            address: '0x9010',
            label: 'Generator Frame (idGen)',
            type: 'GeneratorFrame',
            properties: { '[[GeneratorState]]': '"suspendedYield"', pc: 'Line 5 (at yield)', id: '1', reset: 'true' },
            reachable: true
          }
        ],
        consoleLog: ['{ value: 1, done: false }', '{ value: 1, done: false }']
      }
    ]
  }
];

export const KEYWORD_SPEC_ATLAS: KeywordSpecEntry[] = [
  {
    keyword: 'var',
    category: 'Declaration',
    ecmascriptOp: 'CreateMutableBinding + InitializeBinding(undefined)',
    memoryImpact: 'Function-scoped VariableEnvironment; initialized to undefined during Creation Phase.',
    shortDesc: 'Function-scoped variable declaration hoisted with undefined.',
    deepMechanism:
      'Before execution begins, var declarations are registered on the closest function (or global) VariableEnvironment and initialized to undefined. Inside blocks like `if` or `for`, var leaks to the enclosing function scope.',
    snippet: 'for (var i = 0; i < 3; i++) setTimeout(() => log(i)); // logs 3, 3, 3',
    pitfall: 'Single shared binding across loop iterations causes classic closure bugs.'
  },
  {
    keyword: 'let',
    category: 'Declaration',
    ecmascriptOp: 'CreateMutableBinding (Uninitialized -> TDZ)',
    memoryImpact: 'Block-scoped LexicalEnvironment; per-iteration binding in `for` loops.',
    shortDesc: 'Block-scoped mutable binding guarded by Temporal Dead Zone.',
    deepMechanism:
      'let IS hoisted to its block LexicalEnvironment during the Creation Phase, but remains uninitialized until evaluation reaches its declaration statement. Any read or write during the TDZ throws ReferenceError.',
    snippet: 'for (let i = 0; i < 3; i++) setTimeout(() => log(i)); // logs 0, 1, 2',
    pitfall: '`typeof x` is NOT safe on a TDZ variable—it throws ReferenceError instead of returning "undefined".'
  },
  {
    keyword: 'const',
    category: 'Declaration',
    ecmascriptOp: 'CreateImmutableBinding (Uninitialized -> TDZ)',
    memoryImpact: 'Block-scoped immutable slot pointing to primitive value or Heap reference.',
    shortDesc: 'Block-scoped constant reference (binding cannot be reassigned).',
    deepMechanism:
      'Identical scoping and TDZ rules to `let`, except the binding slot is marked immutable in the LexicalEnvironment. Object contents on the Heap remain mutable unless frozen via Object.freeze().',
    snippet: 'const cfg = { port: 3000 }; cfg.port = 8080; // valid Heap mutation',
    pitfall: 'Confusing an immutable binding with an immutable object.'
  },
  {
    keyword: 'this',
    category: 'Object & OOP',
    ecmascriptOp: 'ResolveThisBinding() -> GetThisEnvironment()',
    memoryImpact: 'Stored in ExecutionContext.[[ThisBinding]] (except arrow functions).',
    shortDesc: 'Dynamic receiver reference resolved at call-site (lexical in arrow functions).',
    deepMechanism:
      'Regular functions resolve `this` dynamically by precedence: 1) `new` instance, 2) `call/apply/bind`, 3) object receiver `obj.fn()`, 4) default (`undefined` in strict mode, `globalThis` in sloppy mode). Arrow functions have NO `[[ThisBinding]]` and walk `outerEnv` lexically.',
    snippet: 'const fn = obj.method; fn(); // loses obj receiver -> undefined in strict mode',
    pitfall: 'Passing an object method directly as a callback (`btn.onclick = obj.save`) detaches `this`.'
  },
  {
    keyword: 'new',
    category: 'Object & OOP',
    ecmascriptOp: 'Construct(F, argumentsList)',
    memoryImpact: 'Allocates Heap object, links Hidden Class / [[Prototype]], invokes [[Construct]].',
    shortDesc: 'Instantiates a constructor/class and links its prototype chain.',
    deepMechanism:
      'Creates a fresh object, sets its internal `[[Prototype]]` to `Constructor.prototype`, invokes the constructor body with `this` bound to the new object, and returns the object (unless the constructor explicitly returns a non-null object).',
    snippet: 'function User(n){ this.n = n; } const u = new User("Ada");',
    pitfall: 'Arrow functions lack `[[Construct]]` internal method and throw TypeError if called with `new`.'
  },
  {
    keyword: 'class / extends / super',
    category: 'Object & OOP',
    ecmascriptOp: 'ClassDefinitionEvaluation + MakeClassConstructor',
    memoryImpact: 'Methods placed on Constructor.prototype; private `#fields` use WeakMap-like internal slots.',
    shortDesc: 'Strict-mode syntactic wrapper over prototype inheritance with super linkage.',
    deepMechanism:
      'Classes are non-hoisted (TDZ!) functions whose bodies always run in strict mode. In derived classes (`extends`), `this` is uninitialized until `super()` calls the parent constructor and returns the allocated instance.',
    snippet: 'class Child extends Base { constructor() { super(); this.x = 1; } }',
    pitfall: 'Accessing `this` before `super()` in a subclass constructor throws ReferenceError.'
  },
  {
    keyword: 'async / await',
    category: 'Control & Async',
    ecmascriptOp: 'AsyncFunctionStart + Await(value)',
    memoryImpact: 'Suspends execution frame onto Heap; resumes via PromiseReactionJob in Microtask Queue.',
    shortDesc: 'Coroutine syntax that pauses a function on a Promise without blocking the thread.',
    deepMechanism:
      'Calling an `async` function runs synchronously up to the first `await`. `await x` wraps `x` in `Promise.resolve(x)`, suspends the async frame, returns a pending Promise, and schedules resumption in the Microtask Queue once `x` settles.',
    snippet: 'async function f() { const v = await 42; } // still yields to microtasks!',
    pitfall: 'Sequential `await a(); await b();` serializes independent requests instead of `Promise.all([a(), b()])`.'
  },
  {
    keyword: 'function* / yield',
    category: 'Control & Async',
    ecmascriptOp: 'GeneratorStart + GeneratorYield',
    memoryImpact: 'Allocates Generator object storing PC, locals, and stack slice on Heap.',
    shortDesc: 'Pausable iterator coroutine supporting two-way value passing via .next(val).',
    deepMechanism:
      'A generator compiles into a resumable state machine. Each `yield` saves the current instruction pointer and local LexicalEnvironment in the Heap-allocated Generator object and returns `{ value, done: false }` to the caller.',
    snippet: 'function* seq(){ yield 1; yield 2; }',
    pitfall: 'Calling `seq()` does not execute any body code until the first `.next()` call.'
  },
  {
    keyword: 'typeof / instanceof',
    category: 'Meta & Types',
    ecmascriptOp: 'Type(val) / OrdinaryHasInstance(C, O)',
    memoryImpact: 'Reads V8 Tagged Pointer / Smi bit tag or walks [[Prototype]] chain.',
    shortDesc: 'Inspects primitive type tags (`typeof`) or prototype inheritance (`instanceof`).',
    deepMechanism:
      '`typeof` inspects the low-bit type tag (e.g., V8 Smi vs HeapObject Map). Historical quirk: `typeof null === "object"` because null shared the 0x00 object tag. `instanceof` walks `obj.[[Prototype]]` checking equality against `Constructor.prototype` (or calls `[Symbol.hasInstance]`).',
    snippet: '[] instanceof Array // true (Array.prototype is in [] prototype chain)',
    pitfall: '`instanceof` fails across iframes/realms because each realm has its own Array.prototype.'
  },
  {
    keyword: 'Proxy / Reflect',
    category: 'Meta & Types',
    ecmascriptOp: 'ProxyObject.[[Get]] / [[Set]] / [[Apply]] Traps',
    memoryImpact: 'Wraps target with exotic internal methods; bypasses V8 fast inline caches.',
    shortDesc: 'Intercepts fundamental ECMAScript internal operations (get, set, has, construct).',
    deepMechanism:
      'A Proxy replaces standard object internal methods (`[[Get]]`, `[[Set]]`, `[[OwnPropertyKeys]]`) with user-defined JS traps. `Reflect` exposes the default forwarding internal operations with proper receiver (`this`) forwarding.',
    snippet: 'new Proxy(target, { get(t, k, r) { return Reflect.get(t, k, r); } })',
    pitfall: 'Private `#fields` are bound to the target object identity, not the Proxy wrapper.'
  },
  {
    keyword: 'try / catch / finally',
    category: 'Control & Async',
    ecmascriptOp: 'TryStatement Evaluation + Completion Record',
    memoryImpact: 'Registers exception handler range in bytecode table; zero cost until thrown.',
    shortDesc: 'Intercepts abrupt Throw Completion Records unwinding the Call Stack.',
    deepMechanism:
      'Modern V8 uses zero-cost exception tables mapping bytecode offsets to catch blocks. When `throw` executes, the engine unwinds Call Stack frames until a matching handler is found. `finally` ALWAYS runs, even overwriting `return` values if it returns explicitly.',
    snippet: 'try { return 1; } finally { return 2; } // returns 2!',
    pitfall: '`try/catch` around `fetch()` without `await` never catches asynchronous Promise rejections.'
  },
  {
    keyword: 'import / export',
    category: 'Modules',
    ecmascriptOp: 'SourceTextModuleRecord (Parse -> Instantiate -> Evaluate)',
    memoryImpact: 'Live read-only bindings (immutable views pointing to exporter\'s LexicalEnvironment).',
    shortDesc: 'Static ES Module graph with live bindings, strict mode, and top-level await.',
    deepMechanism:
      'Unlike CommonJS `require()` (which copies values dynamically), ES `import` creates LIVE read-only bindings into the exporting module\'s scope. The engine resolves the entire module graph asynchronously before evaluating bottom-up.',
    snippet: 'export let count = 0; export const inc = () => count++; // importers see live updates',
    pitfall: 'Circular dependencies work via live bindings, but accessing an uninitialized export triggers TDZ.'
  }
];
