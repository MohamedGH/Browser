export type Es6Category =
  | 'All'
  | 'Scope & Syntax'
  | 'Functions & OOP'
  | 'Iterables & Async'
  | 'Collections & Binary'
  | 'Meta & Modules';

export interface Es6ConceptEntry {
  id: string;
  name: string;
  category: Exclude<Es6Category, 'All'>;
  specSection: string;
  internalMechanism: string;
  summary: string;
  beforeEs6: string;
  es6Code: string;
  steps: {
    phase: string;
    detail: string;
  }[];
  memoryAndPerf: string;
  pitfall: string;
  interactiveKind?: 'proxy' | 'iterator' | 'weakmap' | 'destructure';
}

export const ES6_CONCEPTS: Es6ConceptEntry[] = [
  {
    id: 'let-const-tdz',
    name: 'let, const & Block Scope (TDZ)',
    category: 'Scope & Syntax',
    specSection: 'ECMA-262 §13.3.1 Let and Const Declarations',
    internalMechanism: 'LexicalEnvironment + Uninitialized TDZ State',
    summary:
      'Replaces function-scoped `var` with block-level LexicalEnvironments, Temporal Dead Zone guards, and fresh per-iteration bindings in `for` loops.',
    beforeEs6: `for (var i = 0; i < 3; i++) {\n  setTimeout(() => console.log(i), 0); // 3, 3, 3\n}`,
    es6Code: `for (let i = 0; i < 3; i++) {\n  setTimeout(() => console.log(i), 0); // 0, 1, 2\n}`,
    steps: [
      {
        phase: '1. Block Entry (Creation)',
        detail:
          'Entering `{ ... }` pushes a new DeclarativeEnvironmentRecord onto LexicalEnvironment. `let` and `const` bindings are registered in an `<uninitialized>` (TDZ) state.'
      },
      {
        phase: '2. For-Loop Per-Iteration Copy',
        detail:
          'In `for (let i = 0; ...)`, the engine creates a brand-new LexicalEnvironment for each loop body iteration and copies the previous `i` value into it—so each closure captures its own Heap binding.'
      },
      {
        phase: '3. const Immutability Flag',
        detail:
          '`const` sets `CreateImmutableBinding(name, true)`. Reassigning the binding throws TypeError, while mutating properties on the Heap object it points to remains allowed.'
      }
    ],
    memoryAndPerf:
      'Block scopes that do not escape into closures stay flat on the Call Stack Frame with zero Heap allocation.',
    pitfall:
      'Accessing `typeof x` while `x` is in its Temporal Dead Zone throws ReferenceError instead of returning "undefined".'
  },
  {
    id: 'arrow-functions',
    name: 'Arrow Functions (=>) & Lexical this',
    category: 'Functions & OOP',
    specSection: 'ECMA-262 §14.2 Arrow Function Definitions',
    internalMechanism: '[[ThisMode]] = "lexical" · No [[Construct]]',
    summary:
      'Lightweight functions without their own `this`, `arguments`, `super`, or `new.target`—resolving all of them lexically via `[[OuterEnv]]`.',
    beforeEs6: `const self = this;\nbtn.addEventListener('click', function() { self.save(); });`,
    es6Code: `btn.addEventListener('click', () => this.save());`,
    steps: [
      {
        phase: '1. Function Instantiation',
        detail:
          'V8 creates a JSFunction object with `[[ThisMode]] = lexical` and omits creating a `.prototype` property or `[[Construct]]` internal method.'
      },
      {
        phase: '2. Resolution via [[OuterEnv]]',
        detail:
          'When `this` is evaluated inside `() => this.save()`, `ResolveThisBinding()` walks up `OuterEnv` until it hits the nearest non-arrow Function or Global environment.'
      },
      {
        phase: '3. Call/Apply/Bind Immunity',
        detail:
          'Passing a custom `thisArg` to `arrowFn.call(otherObj)` is silently ignored because lexical `this` is fixed at creation time.'
      }
    ],
    memoryAndPerf:
      'Smaller Heap footprint than `function(){}` because no `.prototype` object is allocated.',
    pitfall:
      'Defining object methods or prototype methods as arrows (`obj = { run: () => this.x }`) binds `this` to the enclosing module/window instead of `obj`.'
  },
  {
    id: 'classes-super',
    name: 'class, extends, super & new.target',
    category: 'Functions & OOP',
    specSection: 'ECMA-262 §14.5 Class Definitions',
    internalMechanism: 'Dual [[Prototype]] Chain + [[HomeObject]]',
    summary:
      'Strict-mode syntactic blueprint that wires both instance prototype inheritance AND static constructor inheritance simultaneously.',
    beforeEs6: `function Child(){ Parent.call(this); }\nChild.prototype = Object.create(Parent.prototype);`,
    es6Code: `class Child extends Parent {\n  constructor(v) { super(v); this.v = v; }\n  static info() { return new.target.name; }\n}`,
    steps: [
      {
        phase: '1. Dual Prototype Wiring',
        detail:
          '`class Child extends Parent` sets BOTH `Child.prototype.[[Prototype]] = Parent.prototype` (instance methods) AND `Child.[[Prototype]] = Parent` (static methods).'
      },
      {
        phase: '2. Derived `super()` Allocation',
        detail:
          'In derived constructors, `this` starts uninitialized (TDZ)! Calling `super()` invokes `Parent.[[Construct]](args, newTarget)`, allocates the instance with `new.target.prototype`, and binds `this`.'
      },
      {
        phase: '3. `super.method()` via [[HomeObject]]',
        detail:
          'Class methods store an internal `[[HomeObject]]` pointing to `Child.prototype`. `super.m()` looks up `[[HomeObject]].[[Prototype]].m` and calls it with `this` preserved.'
      }
    ],
    memoryAndPerf:
      'All class methods live once on `Class.prototype` (non-enumerable) and share a single V8 Hidden Class across instances.',
    pitfall:
      'Class declarations are NOT hoisted like `function`—referencing a class before its declaration throws ReferenceError (TDZ).'
  },
  {
    id: 'destructuring-default-rest',
    name: 'Destructuring, Defaults & Rest/Spread (...)',
    category: 'Scope & Syntax',
    specSection: 'ECMA-262 §13.3.3 Destructuring Binding Patterns',
    internalMechanism: 'GetIterator Protocol vs Property Key Lookup',
    summary:
      'Pattern-matches arrays via the Iterator protocol and objects via `[[Get]]`, while Rest/Spread pack or unpack elements cleanly.',
    beforeEs6: `var a = arr[0], rest = arr.slice(1);\nvar port = cfg.port !== undefined ? cfg.port : 3000;`,
    es6Code: `const [head, ...tail] = iterable;\nconst { host, port = 3000 } = cfg ?? {};`,
    steps: [
      {
        phase: '1. Array Pattern = Iterator Protocol',
        detail:
          '`const [a, b] = x` calls `x[Symbol.iterator]()` and invokes `.next()` exactly twice (it works on Sets, Strings, and Generators, not just Arrays!).'
      },
      {
        phase: '2. Object Pattern = [[Get]] + Undefined Check',
        detail:
          'Object destructuring converts primitives via `ToObject` and falls back to the default value ONLY when the property strictly equals `undefined` (not `null` or `0`).'
      },
      {
        phase: '3. Parameter Scope for Defaults',
        detail:
          'Default parameters (`function f(a = 1, b = a)`) evaluate left-to-right in an intermediate Parameter Scope between outer scope and function body scope.'
      }
    ],
    memoryAndPerf:
      'Rest parameters (`...args`) allocate a real `Array` instance unlike legacy array-like `arguments` (which often forced V8 deoptimization).',
    pitfall:
      'Spread (`{ ...a }`) performs a SHALLOW copy—nested object pointers still alias the same Heap addresses.',
    interactiveKind: 'destructure'
  },
  {
    id: 'template-literals',
    name: 'Template & Tagged Literals',
    category: 'Scope & Syntax',
    specSection: 'ECMA-262 §12.2.9 Template Literals',
    internalMechanism: 'Cached Frozen TemplateObject + StringBuilder',
    summary:
      'Interpolates expressions cleanly, supports multi-line strings, and lets tag functions receive immutable parsed string chunks + raw escape sequences.',
    beforeEs6: `var msg = "Hello " + user.name + ",\\nID: " + id;`,
    es6Code: 'const query = sql`SELECT * FROM users WHERE id = ${id}`;',
    steps: [
      {
        phase: '1. Expression Evaluation',
        detail:
          'Interpolated `${expr}` slots evaluate left-to-right and convert via `ToString(expr)`.'
      },
      {
        phase: '2. GetTemplateObject Caching',
        detail:
          'For tagged templates (`tag\`...\``), the engine creates a frozen `strings` array with a `.raw` property ONCE per call-site and caches it in the Realm.'
      },
      {
        phase: '3. Tag Function Invocation',
        detail:
          '`tag(stringsArray, ...values)` receives the cached array as arg 0, enabling safe SQL parameterization, GraphQL AST parsing, or CSS-in-JS caching.'
      }
    ],
    memoryAndPerf:
      'Because `stringsArray` is cached per parse site by identity (`===`), libraries like `lit-html` and `styled-components` skip re-parsing templates across renders.',
    pitfall:
      'Do not mutate the `strings` array passed into a tag function—it is `Object.freeze`d in strict mode and throws TypeError.'
  },
  {
    id: 'enhanced-objects',
    name: 'Enhanced Object Literals',
    category: 'Scope & Syntax',
    specSection: 'ECMA-262 §12.2.6 Object Initializer',
    internalMechanism: 'Shorthand Properties, Computed Keys & [[HomeObject]]',
    summary:
      'Concise property shorthand `{ x }`, dynamic `[expr]` keys evaluated inline, and concise method syntax that enables `super` inside object literals.',
    beforeEs6: `var o = { x: x };\no["prefix_" + k] = val;`,
    es6Code: `const o = { x, ["prefix_" + k]: val, greet() { return super.greet(); } };`,
    steps: [
      {
        phase: '1. Property Evaluation Order',
        detail:
          'Object literal keys are evaluated strictly in source order; `[expr]` runs `ToPropertyKey(expr)` (coercing to String or keeping Symbol).'
      },
      {
        phase: '2. Method Definition vs Function Property',
        detail:
          'Concise `greet() {}` creates a non-constructable method with `[[HomeObject]] = o` (allowing `super`), unlike `greet: function() {}`.'
      }
    ],
    memoryAndPerf:
      'Predictable literal key order lets V8 assign a shared Hidden Class (`Map`) immediately without transition steps.',
    pitfall:
      'Using `{ [dynamicKey]: 1 }` with unpredictable keys across objects degrades Inline Caches to Megamorphic lookups.'
  },
  {
    id: 'symbols',
    name: 'Symbol & Well-Known Symbols',
    category: 'Meta & Modules',
    specSection: 'ECMA-262 §19.4 Symbol Objects',
    internalMechanism: 'Unique Primitive Token + Internal Protocol Hooks',
    summary:
      'Guaranteed-unique primitive keys invisible to `for..in` / `Object.keys` / `JSON.stringify`, plus Well-Known Symbols that customize engine behavior.',
    beforeEs6: `obj.__internalId = 42; // collides with user keys & shows in JSON`,
    es6Code: `const ID = Symbol("id");\nobj[ID] = 42;\nobj[Symbol.toPrimitive] = (hint) => hint === "number" ? 42 : "Obj";`,
    steps: [
      {
        phase: '1. Unique Allocation',
        detail:
          'Every `Symbol("desc")` call produces a globally distinct primitive identity; `Symbol("x") !== Symbol("x")`.'
      },
      {
        phase: '2. Global Symbol Registry',
        detail:
          '`Symbol.for("key")` checks a cross-Realm registry (shared even across iframes/Workers) and returns the same Symbol for `"key"`.'
      },
      {
        phase: '3. Well-Known Engine Hooks',
        detail:
          'Spec hooks like `Symbol.iterator`, `Symbol.toPrimitive`, `Symbol.hasInstance`, and `Symbol.toStringTag` let user objects customize `for..of`, `+`, `instanceof`, and `Object.prototype.toString`.'
      }
    ],
    memoryAndPerf:
      'Stored in a dedicated symbol property table on the object; skipped by `JSON.stringify` and `Object.keys()`.',
    pitfall:
      'Symbols are NOT private security boundaries—`Object.getOwnPropertySymbols(obj)` and `Reflect.ownKeys(obj)` can still read them.'
  },
  {
    id: 'iterators-for-of',
    name: 'Iterators & for..of Protocol',
    category: 'Iterables & Async',
    specSection: 'ECMA-262 §25.1 Iteration Protocols',
    internalMechanism: '[Symbol.iterator]() -> { next(): { value, done } }',
    summary:
      'Unified lazy pull-based traversal protocol powering `for..of`, spread `...`, `Array.from`, `Map`/`Set` constructors, and destructuring.',
    beforeEs6: `for (var i = 0; i < arr.length; i++) { ... } // index-only`,
    es6Code: `const range = {\n  [Symbol.iterator]() {\n    let n = 1;\n    return { next: () => n <= 3 ? { value: n++, done: false } : { value: undefined, done: true } };\n  }\n};`,
    steps: [
      {
        phase: '1. Obtain Iterator',
        detail:
          '`for (const x of target)` executes `GetIterator(target)` by invoking `target[Symbol.iterator]()`.'
      },
      {
        phase: '2. Pull Next Step',
        detail:
          'On each loop tick, the engine calls `iterator.next()` and checks `result.done`.'
      },
      {
        phase: '3. Early Exit Cleanup (`return()`)',
        detail:
          'If you `break`, `return`, or `throw` inside `for..of`, the engine automatically invokes `iterator.return()` so generators/streams can release resources!'
      }
    ],
    memoryAndPerf:
      'Lazy pull evaluation produces values on demand without allocating an intermediate array in memory.',
    pitfall:
      'Plain objects `{ a: 1, b: 2 }` do NOT implement `[Symbol.iterator]`—use `Object.entries(obj)` for `for..of`.',
    interactiveKind: 'iterator'
  },
  {
    id: 'generators',
    name: 'Generators (function*, yield, yield*)',
    category: 'Iterables & Async',
    specSection: 'ECMA-262 §25.5 Generator Objects',
    internalMechanism: 'Heap-Suspended Execution Context State Machine',
    summary:
      'Functions that compile into resumable state machines capable of pausing at `yield`, returning lazy values, and receiving input back via `.next(val)`.',
    beforeEs6: `// Manual closure state machine with switch(step) cases`,
    es6Code: `function* seq() {\n  const x = yield 1;\n  yield* [x, x + 1];\n}`,
    steps: [
      {
        phase: '1. Initial Call (suspendedStart)',
        detail:
          'Calling `seq()` allocates a Generator Object on the Heap storing its LexicalEnvironment and initial PC—zero body lines run yet.'
      },
      {
        phase: '2. Yield & Stack Snapshot',
        detail:
          '`.next()` pushes the Generator context onto the Call Stack until `yield 1`, then saves PC + locals back to the Heap (`suspendedYield`).'
      },
      {
        phase: '3. Two-Way Injection & `yield*`',
        detail:
          'Passing `gen.next(10)` replaces the paused `yield 1` expression with `10`. `yield* iterable` delegates `.next()`/`.return()`/`.throw()` directly to an inner iterable.'
      }
    ],
    memoryAndPerf:
      'Forms the architectural foundation that `async / await` later standardized with automatic Promise wrapping.',
    pitfall:
      'Calling `.next()` on an exhausted (`"completed"`) generator never restarts it—it always returns `{ value: undefined, done: true }`.'
  },
  {
    id: 'map-set-weak',
    name: 'Map, Set, WeakMap & WeakSet',
    category: 'Collections & Binary',
    specSection: 'ECMA-262 §23 Keyed Collections',
    internalMechanism: 'Deterministic Hash Table (SameValueZero) & Ephemerons',
    summary:
      'True key-value maps (any object or primitive as key) with O(1) lookup, ordered iteration, and Weak Ephemeron collections that never leak memory.',
    beforeEs6: `var dict = Object.create(null); // string-only keys, leaks obj keys`,
    es6Code: `const cache = new WeakMap();\ncache.set(domNode, { clicks: 0 }); // freed automatically when domNode is GC'd`,
    steps: [
      {
        phase: '1. SameValueZero Key Hashing',
        detail:
          '`Map` and `Set` compare keys with SameValueZero (`NaN` equals `NaN`, `-0` equals `+0`, objects compare by Heap identity pointer) and maintain insertion order.'
      },
      {
        phase: '2. WeakMap Ephemeron Semantics',
        detail:
          'A `WeakMap` holds a weak reference to its object keys. During Mark-and-Sweep GC, if `domNode` is no longer reachable from any GC Root, both key and value are reclaimed!'
      },
      {
        phase: '3. Why WeakMaps Are Not Iterable',
        detail:
          'Because GC timing is non-deterministic, iterating keys of a `WeakMap` would expose GC implementation state—hence `WeakMap` intentionally omits `.size` and `.keys()`.'
      }
    ],
    memoryAndPerf:
      'V8 implements `Map`/`Set` using deterministic open-addressing hash tables (`OrderedHashTable`) rather than object Hidden Classes—far faster for frequent key add/delete.',
    pitfall:
      'Using a regular `Map` to attach metadata to DOM nodes or request objects prevents Garbage Collection until manually `.delete()`d.',
    interactiveKind: 'weakmap'
  },
  {
    id: 'es6-modules',
    name: 'ES Modules (import / export)',
    category: 'Meta & Modules',
    specSection: 'ECMA-262 §15.2 Modules',
    internalMechanism: '3-Phase Static Graph + Live Read-Only Bindings',
    summary:
      'Static dependency graph resolved before evaluation, always strict-mode, exposing live read-only pointers to the exporter\'s bindings.',
    beforeEs6: `var mod = require('./counter'); // dynamic copy of exports`,
    es6Code: `export let count = 0;\nexport const inc = () => ++count;\n// Importer sees count update live!`,
    steps: [
      {
        phase: '1. Construction (Parse & Fetch)',
        detail:
          'The engine parses static `import`/`export` declarations without running code and recursively downloads the entire module graph.'
      },
      {
        phase: '2. Instantiation (Live Binding Link)',
        detail:
          'Memory slots are allocated for every export and wired directly into importers\' ModuleEnvironmentRecords as read-only live aliases (zero value copying).'
      },
      {
        phase: '3. Evaluation (Bottom-Up)',
        detail:
          'Leaves execute first in strict mode exactly once (singleton cached by URL), populating the shared live bindings.'
      }
    ],
    memoryAndPerf:
      'Static `import`/`export` structure enables bundlers (Vite/Rollup) to perform Dead Code Elimination (Tree Shaking) safely.',
    pitfall:
      'Importers cannot reassign an imported binding (`count = 5` throws TypeError), even if the exporter declared it with `let`.'
  },
  {
    id: 'promises-es6',
    name: 'Promises (ES6 Async Primitive)',
    category: 'Iterables & Async',
    specSection: 'ECMA-262 §25.4 Promise Objects',
    internalMechanism: '[[PromiseState]] + Microtask Reaction Queue',
    summary:
      'Standardized single-settlement state machine (`pending` -> `fulfilled`/`rejected`) whose `.then()` reactions always run asynchronously on the Microtask Queue.',
    beforeEs6: `fetchUser(id, function(err, u) { fetchPosts(u, function(err2, p) { ... }); });`,
    es6Code: `new Promise((res) => res(10))\n  .then((x) => x * 2)\n  .catch((err) => recover(err));`,
    steps: [
      {
        phase: '1. Synchronous Executor',
        detail:
          'The executor `(resolve, reject) => {}` runs immediately on the Call Stack. Only the first call to `resolve` or `reject` transitions `[[PromiseState]]`.'
      },
      {
        phase: '2. Reaction Registration',
        detail:
          'Calling `.then(onFulfilled, onRejected)` allocates a new child Promise and attaches reaction records—never blocking the thread.'
      },
      {
        phase: '3. Microtask Enqueueing',
        detail:
          'Once settled, reactions are wrapped in `PromiseReactionJob` and drained completely on the Microtask Queue before the next render or Macrotask.'
      }
    ],
    memoryAndPerf:
      'Prevents Zalgo (mixed sync/async callbacks) because `.then()` is spec-guaranteed to run asynchronously after the current Call Stack clears.',
    pitfall:
      'Forgetting `return` inside `.then()` passes `undefined` to the next `.then()` instead of chaining the inner Promise.'
  },
  {
    id: 'proxy-reflect',
    name: 'Proxy & Reflect (Meta-Programming)',
    category: 'Meta & Modules',
    specSection: 'ECMA-262 §26.2 Proxy Objects & §26.1 Reflect',
    internalMechanism: 'MOP Trap Interception on Internal [[Methods]]',
    summary:
      'Intercepts fundamental JavaScript engine operations (`[[Get]]`, `[[Set]]`, `[[HasProperty]]`, `[[Construct]]`, `[[Apply]]`) via customizable traps.',
    beforeEs6: `Object.defineProperty(obj, 'a', { get(){...} }); // per-key only`,
    es6Code: `const p = new Proxy(target, {\n  get(t, key, receiver) { return Reflect.get(t, key, receiver); }\n});`,
    steps: [
      {
        phase: '1. Exotic Object Dispatch',
        detail:
          'Accessing `p.foo` invokes `Proxy.[[Get]]("foo", p)` instead of `OrdinaryGet`, checking if `handler.get` is defined.'
      },
      {
        phase: '2. Invariant Enforcement',
        detail:
          'Even inside a trap, the engine enforces ECMAScript invariants (e.g., a non-writable, non-configurable property cannot return a different value from `get`).'
      },
      {
        phase: '3. Receiver Forwarding via Reflect',
        detail:
          '`Reflect.get(target, key, receiver)` forwards the Proxy as `this` so getters on `target` (`get full() { return this.first }`) trigger traps on nested reads too.'
      }
    ],
    memoryAndPerf:
      'Powers Vue 3 reactivity, MobX, and Immer; however, Proxy traps bypass V8 fast Inline Caches on hot tight loops.',
    pitfall:
      'Wrapping objects with ES2022 private `#fields` or built-ins like `Map`/`Date` breaks if `this` inside native methods points to the Proxy instead of `target`.',
    interactiveKind: 'proxy'
  },
  {
    id: 'typed-arrays-builtins',
    name: 'ArrayBuffer, TypedArrays & New Built-ins',
    category: 'Collections & Binary',
    specSection: 'ECMA-262 §24 Structured Data & §19-22 Built-in Methods',
    internalMechanism: 'Contiguous C-Style Binary Buffer + Typed Views',
    summary:
      'Raw contiguous binary memory (`ArrayBuffer` + `Int32Array` / `Float64Array` / `DataView`) plus `Object.assign`, `Array.from`, `String.includes`, `Number.isInteger`.',
    beforeEs6: `var arr = new Array(1024); // boxed JS values on Heap`,
    es6Code: `const buf = new ArrayBuffer(16);\nconst ints = new Int32Array(buf);\nconst bytes = new Uint8Array(buf);`,
    steps: [
      {
        phase: '1. ArrayBuffer Allocation',
        detail:
          '`new ArrayBuffer(16)` reserves 16 raw, zero-initialized contiguous bytes outside boxed JS object layouts (directly transferable to Web Workers / WebGL).'
      },
      {
        phase: '2. Typed Views Over Shared Bytes',
        detail:
          '`Int32Array(buf)` interprets every 4 bytes as a signed 32-bit integer, while `Uint8Array(buf)` views the exact same 16 bytes byte-by-byte.'
      },
      {
        phase: '3. Modern Built-in Helpers',
        detail:
          'ES6 also introduced `Object.assign` (shallow own-enumerable copy), `Object.is` (`NaN` & `-0` exact check), `Array.from` / `.find` / `.findIndex`, `String.startsWith` / `.includes`, and `Number.isNaN` (no coercion!).'
      }
    ],
    memoryAndPerf:
      'TypedArrays eliminate pointer boxing and GC scanning overhead—allowing SIMD/JIT vectorization at near-C throughput.',
    pitfall:
      'TypedArrays use the host CPU endianness (usually Little-Endian on x86/ARM). Use `DataView` when parsing Big-Endian network or binary file formats.'
  }
];
