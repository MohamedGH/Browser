export type Es5Category =
  | 'All'
  | 'Scope & Strict Mode'
  | 'Objects & Prototypes'
  | 'Functions & this'
  | 'Arrays, JSON & Coercion';

export interface Es5ConceptEntry {
  id: string;
  name: string;
  category: Exclude<Es5Category, 'All'>;
  specSection: string;
  internalMechanism: string;
  summary: string;
  sloppyOrNaive: string;
  es5Pattern: string;
  steps: {
    phase: string;
    detail: string;
  }[];
  engineNote: string;
  pitfall: string;
  interactiveKind?: 'descriptors' | 'this-binding' | 'coercion' | 'array-sparse';
}

export const ES5_CONCEPTS: Es5ConceptEntry[] = [
  {
    id: 'var-iife-hoisting',
    name: 'var Hoisting, Function Scope & IIFE',
    category: 'Scope & Strict Mode',
    specSection: 'ECMA-262 5.1 §10.5 Declaration Binding Instantiation',
    internalMechanism: 'VariableEnvironment + Activation Record + IIFE',
    summary:
      'In ES5, only functions and `catch` blocks create new variable scopes. `var` declarations hoist to the enclosing function (or global) VariableEnvironment initialized to `undefined`.',
    sloppyOrNaive: `if (false) { var secret = 42; }\nconsole.log(secret); // undefined (not ReferenceError!)`,
    es5Pattern: `var Counter = (function() {\n  var count = 0; // private in closure\n  return { inc: function() { return ++count; } };\n})();`,
    steps: [
      {
        phase: '1. Function Entry (VariableEnvironment)',
        detail:
          'Before executing line 1 of a function, ES5 scans for `function` declarations (bound with full function object) and `var` declarations (bound with `undefined`).'
      },
      {
        phase: '2. No Block Scope Leakage',
        detail:
          'Because `if`, `for`, and `{}` blocks do NOT push a VariableEnvironment in ES5, `var` inside a loop shares one single memory slot across all iterations.'
      },
      {
        phase: '3. IIFE Encapsulation',
        detail:
          'Wrapping code in `(function(){ ... })()` forces the parser to treat `function` as an expression, executing it once to isolate private `var` state before ES6 Modules existed.'
      }
    ],
    engineNote:
      'Function declarations hoist BOTH their name and body reference; `var fn = function(){}` hoists only the `fn` slot as `undefined` until assignment.',
    pitfall:
      'Creating callbacks inside `for (var i = 0; i < 3; i++)` captures the same `i` reference, logging `3, 3, 3` unless wrapped in an IIFE `(function(idx){ ... })(i)`.'
  },
  {
    id: 'strict-mode',
    name: "'use strict' Execution Rules",
    category: 'Scope & Strict Mode',
    specSection: 'ECMA-262 5.1 §10.1.1 Strict Mode Code',
    internalMechanism: 'Compile-Time Strict Flag on Code & Environment',
    summary:
      'Opt-in ES5 pragma (`"use strict";`) that turns silent JavaScript footguns into explicit `SyntaxError` or `TypeError` throws and lets engines optimize without legacy sloppy hooks.',
    sloppyOrNaive: `function f(a) {\n  undeclared = 1;      // creates window.undeclared!\n  return this;         // returns window\n}`,
    es5Pattern: `"use strict";\nfunction f(a) {\n  // undeclared = 1;  -> ReferenceError\n  return this;         // undefined when called bare\n}`,
    steps: [
      {
        phase: '1. No Accidental Global Creation',
        detail:
          'Assigning to an undeclared identifier throws `ReferenceError` instead of silently mutating the global object.'
      },
      {
        phase: '2. Bare Function `this` Is `undefined`',
        detail:
          'Calling `fn()` without a receiver passes `undefined` as `this` instead of boxing primitives or defaulting to `globalThis`.'
      },
      {
        phase: '3. Unlinked `arguments` & `eval` Sandbox',
        detail:
          'Mutating `a = 9` no longer mutates `arguments[0]`, `eval()` gets its own LexicalEnvironment, and `with (...)` statements are banned at parse time.'
      }
    ],
    engineNote:
      'Eliminating `with` and `arguments` aliasing allows V8/SpiderMonkey to resolve variables statically at compile time via fixed Stack/Context offsets.',
    pitfall:
      'Concatenating a strict-mode file at the top of a sloppy third-party script puts the entire bundle into strict mode (wrap per-file in IIFEs).'
  },
  {
    id: 'property-descriptors',
    name: 'Property Descriptors, freeze() & seal()',
    category: 'Objects & Prototypes',
    specSection: 'ECMA-262 5.1 §8.6.1 Property Attributes',
    internalMechanism: 'Data vs Accessor Descriptors + [[Extensible]]',
    summary:
      'ES5 exposed internal property metadata: `writable`, `enumerable`, `configurable`, plus `get`/`set` accessors and object-level immutability locks.',
    sloppyOrNaive: `obj.id = 1; // always writable, enumerable, configurable`,
    es5Pattern: `Object.defineProperty(user, "id", {\n  value: 101,\n  writable: false,\n  enumerable: false,\n  configurable: false\n});`,
    steps: [
      {
        phase: '1. Data vs Accessor Descriptor',
        detail:
          'Every property slot stores EITHER `{ value, writable, enumerable, configurable }` OR `{ get, set, enumerable, configurable }`—never `value` and `get` together.'
      },
      {
        phase: '2. `configurable: false` One-Way Lock',
        detail:
          'Once `configurable` is `false`, the property cannot be deleted (`delete obj.k` returns `false` or throws in strict mode) and attributes cannot be unlocked.'
      },
      {
        phase: '3. preventExtensions -> seal -> freeze',
        detail:
          '`preventExtensions` sets `[[Extensible]] = false` (no new keys). `seal` also sets `configurable: false` on all keys. `freeze` additionally sets `writable: false` (shallow!).'
      }
    ],
    engineNote:
      'Non-enumerable properties (`enumerable: false`) are skipped by `for..in`, `Object.keys()`, and `JSON.stringify()`, which is how built-in prototype methods stay hidden.',
    pitfall:
      '`Object.freeze(obj)` is shallow: nested objects inside `obj.nested` remain mutable unless recursively frozen.',
    interactiveKind: 'descriptors'
  },
  {
    id: 'prototypal-inheritance',
    name: 'Object.create & Prototypal Inheritance',
    category: 'Objects & Prototypes',
    specSection: 'ECMA-262 5.1 §15.2.3.5 Object.create',
    internalMechanism: '[[Prototype]] Delegation Chain & Constructor Wiring',
    summary:
      'Before ES6 `class`/`extends`, ES5 modeled inheritance directly via `Object.create(proto)` and `Parent.call(this)` constructor stealing.',
    sloppyOrNaive: `Child.prototype = new Parent(); // runs Parent() prematurely & shares parent fields!`,
    es5Pattern: `function Child(name) { Parent.call(this, name); }\nChild.prototype = Object.create(Parent.prototype);\nChild.prototype.constructor = Child;`,
    steps: [
      {
        phase: '1. `Object.create(proto)` Allocation',
        detail:
          'Allocates an empty object with its internal `[[Prototype]]` slot pointing directly to `proto`—without invoking any constructor function.'
      },
      {
        phase: '2. Property Lookup Walk (`[[Get]]`)',
        detail:
          'Reading `c.speak()` checks own properties on `c`, then walks `c.[[Prototype]]` (`Child.prototype`), then `Parent.prototype`, then `Object.prototype`, stopping at `null`.'
      },
      {
        phase: '3. Shadowing on Write (`[[Put]]`)',
        detail:
          'Writing `c.x = 5` creates an OWN property on `c` rather than mutating the prototype—unless the prototype defines a read-only `writable: false` data property or setter!'
      }
    ],
    engineNote:
      '`Object.create(null)` creates a pure dictionary object with NO `Object.prototype` (`toString` / `hasOwnProperty` do not exist), avoiding prototype-pollution key collisions.',
    pitfall:
      'Forgetting `Child.prototype.constructor = Child` after `Object.create(Parent.prototype)` leaves `c.constructor === Parent`.'
  },
  {
    id: 'this-call-apply-bind',
    name: 'Dynamic `this`, call(), apply() & bind()',
    category: 'Functions & this',
    specSection: 'ECMA-262 5.1 §15.3.4.5 Function.prototype.bind',
    internalMechanism: 'Call-Site Dispatch + Bound Function Exotic Object',
    summary:
      'In ES5 every regular function resolves `this` dynamically at call time. `call`, `apply`, and ES5\'s `bind` give explicit control over the receiver.',
    sloppyOrNaive: `var fn = user.greet;\nfn(); // loses user -> window (sloppy) or undefined (strict)!`,
    es5Pattern: `var bound = user.greet.bind(user, "Hello");\nbound("!"); // this === user, args = ["Hello", "!"]`,
    steps: [
      {
        phase: '1. `call(ctx, a, b)` vs `apply(ctx, [a, b])`',
        detail:
          'Both invoke the function immediately with `[[ThisBinding]] = ctx`; `call` accepts comma-separated args while `apply` spreads an array/array-like.'
      },
      {
        phase: '2. ES5 `bind()` Exotic Wrapper',
        detail:
          '`fn.bind(ctx, arg1)` does NOT run `fn`. It returns a new BoundFunction holding `[[TargetFunction]] = fn`, `[[BoundThis]] = ctx`, and `[[BoundArgs]] = [arg1]`.'
      },
      {
        phase: '3. `new` Precedence Over `bind()`',
        detail:
          'If a bound function is invoked with `new boundFn()`, `new` overrides `[[BoundThis]]` with the newly allocated instance while preserving `[[BoundArgs]]`!'
      }
    ],
    engineNote:
      'Calling `.bind()` repeatedly (`fn.bind(a).bind(b)`) NEVER overrides the first `a` binding because the outer wrapper still invokes the inner bound function which forces `a`.',
    pitfall:
      'Passing `obj.method` directly to `setTimeout(obj.method, 100)` detaches `this`; use `obj.method.bind(obj)`.',
    interactiveKind: 'this-binding'
  },
  {
    id: 'closures-arguments',
    name: 'Closures & Legacy `arguments` Object',
    category: 'Functions & this',
    specSection: 'ECMA-262 5.1 §10.6 Arguments Object',
    internalMechanism: '[[Scope]] Chain Retention + [[ParameterMap]]',
    summary:
      'ES5 functions capture their outer LexicalEnvironment (`[[Scope]]`) on creation and receive an array-like `arguments` object for variadic calls.',
    sloppyOrNaive: `function sum() {\n  return arguments.slice(1); // TypeError: arguments is NOT an Array!\n}`,
    es5Pattern: `function sum() {\n  var args = Array.prototype.slice.call(arguments);\n  return args.reduce(function(a, b) { return a + b; }, 0);\n}`,
    steps: [
      {
        phase: '1. Array-Like Structure',
        detail:
          '`arguments` has numeric indices `"0"`, `"1"` and `.length`, plus `.callee` in sloppy mode, but its `[[Prototype]]` is `Object.prototype` (not `Array.prototype`).'
      },
      {
        phase: '2. Sloppy `[[ParameterMap]]` Aliasing',
        detail:
          'In sloppy ES5, `arguments[0]` and the first named parameter share a live memory link (`a = 9` mutates `arguments[0]` to `9`). Strict mode severs this link.'
      },
      {
        phase: '3. Closure Heap Escape',
        detail:
          'Returning an inner function retains the outer function\'s Activation/LexicalEnvironment on the Heap until the inner closure becomes unreachable.'
      }
    ],
    engineNote:
      'Leaking `arguments` out of a function (`return arguments`) historically prevented V8 from allocating arguments on the Stack and disabled optimizations.',
    pitfall:
      'In strict mode, accessing `arguments.callee` throws `TypeError`—use named function expressions `var f = function rec(n){ ... }` instead.'
  },
  {
    id: 'es5-array-hof',
    name: 'ES5 Array Methods & Sparse Hole Skipping',
    category: 'Arrays, JSON & Coercion',
    specSection: 'ECMA-262 5.1 §15.4.4 Array Prototype Methods',
    internalMechanism: 'HasProperty(O, Pk) Guarded Index Traversal',
    summary:
      'ES5 standardized `forEach`, `map`, `filter`, `reduce`, `reduceRight`, `every`, `some`, `indexOf`, `lastIndexOf`, and `Array.isArray`.',
    sloppyOrNaive: `new Array(3).map(function() { return 1; }); // [empty x 3] — callback NEVER runs!`,
    es5Pattern: `var total = [10, 20, 30]\n  .filter(function(n) { return n > 10; })\n  .reduce(function(acc, n) { return acc + n; }, 0);`,
    steps: [
      {
        phase: '1. Snapshot Length Before Loop',
        detail:
          'All ES5 Array HOFs read `len = ToUint32(arr.length)` once at the start. Elements pushed during iteration are NOT visited.'
      },
      {
        phase: '2. Sparse Hole Skip (`HasProperty`)',
        detail:
          'For each index `k`, the spec checks `if (k in arr)` before invoking your callback. Empty slots in `new Array(3)` or `[1, , 3]` are skipped!'
      },
      {
        phase: '3. `Array.isArray()` Cross-Realm Check',
        detail:
          'Unlike `x instanceof Array` (which fails across iframes), `Array.isArray(x)` checks the internal `[[Class]] === "Array"` tag directly.'
      }
    ],
    engineNote:
      'Holey arrays (`[1, , 3]`) force V8 to transition from `PACKED_SMI_ELEMENTS` to slower `HOLEY_ELEMENTS` with prototype-chain checks on empty slots.',
    pitfall:
      'Calling `[].reduce(fn)` on an empty array WITHOUT an `initialValue` throws `TypeError: Reduce of empty array with no initial value`.',
    interactiveKind: 'array-sparse'
  },
  {
    id: 'json-native',
    name: 'Native JSON.parse & JSON.stringify',
    category: 'Arrays, JSON & Coercion',
    specSection: 'ECMA-262 5.1 §15.12 The JSON Object',
    internalMechanism: 'Recursive Descent Parser + Serialization Filter',
    summary:
      'ES5 replaced unsafe `eval()` JSON parsing with native C++-backed `JSON.parse(text, reviver)` and `JSON.stringify(val, replacer, space)`.',
    sloppyOrNaive: `var data = eval("(" + rawJson + ")"); // Arbitrary RCE vulnerability!`,
    es5Pattern: `var json = JSON.stringify({ id: 1, fn: function(){}, skip: undefined });\n// '{"id":1}'`,
    steps: [
      {
        phase: '1. `toJSON()` Hook First',
        detail:
          '`JSON.stringify` first checks if `value.toJSON` is a function (how `Date.prototype.toJSON` converts Dates to ISO strings).'
      },
      {
        phase: '2. Value Dropping & Nulling Rules',
        detail:
          'Object properties whose values are `undefined`, `function`, or `Symbol` are omitted; inside Arrays, those same values become `null` to preserve indices.'
      },
      {
        phase: '3. Cycle Detection & `reviver` Walk',
        detail:
          'Circular references throw `TypeError: Converting circular structure to JSON`. `JSON.parse(str, reviver)` parses bottom-up, letting `reviver` hydrate ISO strings back into `Date` objects.'
      }
    ],
    engineNote:
      'V8 uses a dedicated fast-path scanner for `JSON.parse` that allocates flat objects with pre-computed Hidden Classes directly.',
    pitfall:
      '`NaN`, `Infinity`, and `-Infinity` serialize to `null` in JSON without throwing any warning.'
  },
  {
    id: 'coercion-equality',
    name: 'Type Coercion: == vs === & ToPrimitive',
    category: 'Arrays, JSON & Coercion',
    specSection: 'ECMA-262 5.1 §11.9.3 Abstract Equality Comparison',
    internalMechanism: 'ToPrimitive(hint) -> valueOf() -> toString()',
    summary:
      'Understand the exact ECMAScript `==` Abstract Equality algorithm vs `===` Strict Equality, and how objects coerce to primitives.',
    sloppyOrNaive: `[] == ![]; // true! Why does an array equal its own negation?`,
    es5Pattern: `// Always prefer === (Strict Equality: zero coercion)\n// Exception: x == null safely checks both null and undefined`,
    steps: [
      {
        phase: '1. Strict Equality (`===`)',
        detail:
          'If `Type(x) !== Type(y)`, `===` immediately returns `false`. No `ToNumber` or `ToPrimitive` conversions ever occur.'
      },
      {
        phase: '2. `==` Boolean -> Number Rule',
        detail:
          'In `[] == ![]`, `![]` evaluates first to boolean `false`. Whenever `==` compares anything to a Boolean, it converts the Boolean to a Number (`false -> 0`).'
      },
      {
        phase: '3. `ToPrimitive` on Object (`[]`)',
        detail:
          'Comparing Object `[] == 0` invokes `ToPrimitive([])`: `[].valueOf()` returns the array (not primitive), so `[].toString()` returns `""`. Finally `ToNumber("") === 0`, and `0 == 0` is `true`!'
      }
    ],
    engineNote:
      'Only `null == undefined` (and vice versa) is `true`; `null == 0` and `undefined == 0` are both `false` by spec rule.',
    pitfall:
      'Assuming `==` only compares values loosely without realizing it triggers `valueOf()` / `toString()` method calls on Objects.',
    interactiveKind: 'coercion'
  }
];
