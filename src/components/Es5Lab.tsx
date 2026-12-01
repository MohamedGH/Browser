import React, { useMemo, useRef, useState } from 'react';
import {
  Search,
  ChevronRight,
  Layers,
  Cpu,
  AlertTriangle,
  Lock,
  Unlock
} from 'lucide-react';
import { ES5_CONCEPTS, Es5Category, Es5ConceptEntry } from '../data/es5ConceptsData';
import { scrollToStage } from '../utils/scrollIntoStage';

const CATEGORIES: Es5Category[] = [
  'All',
  'Scope & Strict Mode',
  'Objects & Prototypes',
  'Functions & this',
  'Arrays, JSON & Coercion'
];

export const Es5Lab: React.FC = () => {
  const [category, setCategory] = useState<Es5Category>('All');
  const [query, setQuery] = useState<string>('');
  const [selectedId, setSelectedId] = useState<string>(ES5_CONCEPTS[0].id);
  const detailRef = useRef<HTMLDivElement>(null);

  const handleSelectConcept = (id: string) => {
    setSelectedId(id);
    requestAnimationFrame(() => scrollToStage(detailRef.current));
  };

  // Interactive 1: Property Descriptors & Freeze/Seal
  const [writable, setWritable] = useState<boolean>(true);
  const [enumerable, setEnumerable] = useState<boolean>(true);
  const [configurable, setConfigurable] = useState<boolean>(true);
  const [extensible, setExtensible] = useState<boolean>(true);
  const [propVal, setPropVal] = useState<number>(100);
  const [descLog, setDescLog] = useState<string>(
    'Adjust descriptor flags or freeze/seal, then test Write, Delete, or Object.keys().'
  );

  // Interactive 2: Dynamic `this` Call-Site Resolver
  const [callSite, setCallSite] = useState<'bare-sloppy' | 'bare-strict' | 'method' | 'bind' | 'new'>('method');

  // Interactive 3: `==` Coercion Stepper
  const [coercionExpr, setCoercionExpr] = useState<'arr-neg' | 'null-zero' | 'str-num'>('arr-neg');

  // Interactive 4: Sparse Array vs Packed Array
  const [arrayKind, setArrayKind] = useState<'packed' | 'sparse'>('sparse');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ES5_CONCEPTS.filter((c) => {
      const catOk = category === 'All' || c.category === category;
      const textOk =
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.summary.toLowerCase().includes(q) ||
        c.internalMechanism.toLowerCase().includes(q);
      return catOk && textOk;
    });
  }, [category, query]);

  const active: Es5ConceptEntry =
    filtered.find((c) => c.id === selectedId) ?? filtered[0] ?? ES5_CONCEPTS[0];

  const applyObjectSeal = () => {
    setExtensible(false);
    setConfigurable(false);
    setDescLog('Object.seal(obj): [[Extensible]] = false, configurable = false (existing values remain writable).');
  };

  const applyObjectFreeze = () => {
    setExtensible(false);
    setConfigurable(false);
    setWritable(false);
    setDescLog('Object.freeze(obj): [[Extensible]] = false, configurable = false, writable = false (fully immutable shallowly).');
  };

  const resetDescriptors = () => {
    setWritable(true);
    setEnumerable(true);
    setConfigurable(true);
    setExtensible(true);
    setPropVal(100);
    setDescLog('Reset descriptor to default object literal flags.');
  };

  const testDescriptorAction = (op: 'write' | 'delete' | 'keys' | 'add') => {
    if (op === 'write') {
      if (!writable) {
        setDescLog('STRICT TypeError: Cannot assign to read-only property "score" (writable: false).');
      } else {
        const next = propVal + 10;
        setPropVal(next);
        setDescLog(`[[Put]] succeeded: obj.score updated to ${next}.`);
      }
    } else if (op === 'delete') {
      if (!configurable) {
        setDescLog('STRICT TypeError: Cannot delete property "score" (configurable: false).');
      } else {
        setDescLog('[[Delete]] succeeded: property "score" removed from object.');
      }
    } else if (op === 'keys') {
      setDescLog(
        enumerable
          ? 'Object.keys(obj) -> ["score"] (enumerable: true)'
          : 'Object.keys(obj) -> [] ("score" hidden because enumerable: false!)'
      );
    } else {
      setDescLog(
        extensible
          ? '[[DefineOwnProperty]]("extra") succeeded ([[Extensible]]: true).'
          : 'STRICT TypeError: Cannot add property "extra", object is not extensible.'
      );
    }
  };

  const thisInfo = {
    'bare-sloppy': {
      code: 'var fn = user.getName; fn(); // Sloppy mode',
      boundTo: 'window / globalThis',
      rule: '4. Default Binding (Sloppy): no receiver -> defaults to Global Object.'
    },
    'bare-strict': {
      code: '"use strict"; var fn = user.getName; fn();',
      boundTo: 'undefined (throws TypeError on this.name)',
      rule: '4. Default Binding (Strict): no receiver -> `this` stays `undefined`.'
    },
    method: {
      code: 'user.getName();',
      boundTo: 'user (Object left of the dot)',
      rule: '3. Implicit Binding: call-site has receiver `user.`.'
    },
    bind: {
      code: 'var bound = user.getName.bind(admin); bound();',
      boundTo: 'admin ([[BoundThis]])',
      rule: '2. Explicit Binding: BoundFunction forces `this = admin`.'
    },
    new: {
      code: 'var bound = User.bind(admin); new bound("Ada");',
      boundTo: 'Newly allocated User instance (overrides .bind!)',
      rule: '1. `new` Binding (Highest Precedence): overrides even `.bind(admin)`.'
    }
  }[callSite];

  return (
    <div className="space-y-5">
      {/* Search & Category Filter */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search ES5 concepts (strict, bind, freeze, Object.create...)"
            className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-sky-600"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => {
                setCategory(cat);
                requestAnimationFrame(() => scrollToStage(detailRef.current));
              }}
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                category === cat
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Main Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left List (Sticky Fixed-Position Section Menu on Desktop) */}
        <aside className="lg:col-span-4 lg:sticky lg:top-20 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
            <span className="text-xs font-bold text-slate-900">
              ECMAScript 5.1 Foundations
            </span>
            <span className="font-mono text-[11px] text-slate-500 tabular-nums">
              {filtered.length} / {ES5_CONCEPTS.length}
            </span>
          </div>

          <div className="divide-y divide-slate-100 max-h-[340px] lg:max-h-[calc(100vh-11rem)] overflow-y-auto">
            {filtered.length === 0 ? (
              <div className="p-5 text-xs text-slate-500">
                No ES5 concepts match &ldquo;{query}&rdquo;.
              </div>
            ) : (
              filtered.map((item, idx) => {
                const isSelected = item.id === active.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectConcept(item.id)}
                    className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer flex items-start justify-between gap-2 ${
                      isSelected ? 'bg-sky-50/75' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-[11px] text-slate-500">
                        <span className="font-mono tabular-nums">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{item.category}</span>
                      </div>
                      <div className="font-display text-sm font-bold text-slate-900 mt-0.5 truncate">
                        {item.name}
                      </div>
                      <div className="font-mono text-[11px] text-sky-700 mt-0.5 truncate">
                        {item.internalMechanism}
                      </div>
                    </div>
                    <ChevronRight
                      className={`w-4 h-4 shrink-0 mt-2 ${
                        isSelected ? 'text-sky-600' : 'text-slate-300'
                      }`}
                    />
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Right Detail Stage */}
        <div ref={detailRef} className="lg:col-span-8 space-y-5 scroll-mt-20">
          <div key={active.id} className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="border-b border-slate-100 pb-4">
              <div className="text-xs text-slate-500">
                {active.category} · {active.specSection}
              </div>
              <h2 className="font-display text-2xl font-bold text-slate-900 mt-1">
                {active.name}
              </h2>
              <p className="text-sm text-slate-700 mt-2 leading-relaxed">
                {active.summary}
              </p>
            </div>

            {/* Pitfall / Naive vs Idiomatic ES5 */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-red-700">
                  Sloppy / Naive Trap
                </div>
                <pre className="p-3.5 rounded-lg bg-red-50/50 border border-red-200 text-red-950 font-mono text-[11px] overflow-x-auto leading-relaxed">
                  <code>{active.sloppyOrNaive}</code>
                </pre>
              </div>
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-sky-800">
                  Canonical ES5 Engine Pattern
                </div>
                <pre className="p-3.5 rounded-lg bg-slate-900 text-emerald-300 font-mono text-[11px] overflow-x-auto leading-relaxed">
                  <code>{active.es5Pattern}</code>
                </pre>
              </div>
            </div>

            {/* Spec Mechanics */}
            <div className="space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                <Layers className="w-4 h-4 text-sky-600" />
                <span>ECMA-262 5.1 Internal Specification Steps</span>
              </div>
              <div className="grid grid-cols-1 gap-2.5">
                {active.steps.map((st) => (
                  <div
                    key={st.phase}
                    className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/70"
                  >
                    <div className="font-mono text-xs font-bold text-slate-900">
                      {st.phase}
                    </div>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      {st.detail}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* Engine Note & Pitfall */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-lg border border-slate-200 bg-white">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 mb-1">
                  <Cpu className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Runtime &amp; Optimization Impact</span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {active.engineNote}
                </p>
              </div>
              <div className="p-4 rounded-lg border border-amber-200 bg-amber-50/60">
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-900 mb-1">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                  <span>Common Bug</span>
                </div>
                <p className="text-xs text-amber-950/85 leading-relaxed">
                  {active.pitfall}
                </p>
              </div>
            </div>
          </div>

          {/* Interactive 1: Property Descriptor Lab */}
          {active.interactiveKind === 'descriptors' && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900">
                    Interactive Property Descriptor &amp; Lock Lab
                  </h3>
                  <p className="text-xs text-slate-500">
                    Toggle internal attribute bits on `obj.score` (current value: {propVal})
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={applyObjectSeal}
                    className="px-2.5 py-1 rounded bg-amber-100 text-amber-900 font-mono text-xs font-semibold hover:bg-amber-200 cursor-pointer"
                  >
                    Object.seal()
                  </button>
                  <button
                    type="button"
                    onClick={applyObjectFreeze}
                    className="px-2.5 py-1 rounded bg-sky-100 text-sky-900 font-mono text-xs font-semibold hover:bg-sky-200 cursor-pointer"
                  >
                    Object.freeze()
                  </button>
                  <button
                    type="button"
                    onClick={resetDescriptors}
                    className="px-2.5 py-1 rounded border border-slate-200 text-slate-700 font-mono text-xs hover:bg-slate-50 cursor-pointer"
                  >
                    Reset
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-xs">
                {[
                  { label: 'writable', val: writable, set: setWritable },
                  { label: 'enumerable', val: enumerable, set: setEnumerable },
                  { label: 'configurable', val: configurable, set: setConfigurable },
                  { label: '[[Extensible]]', val: extensible, set: setExtensible }
                ].map((flag) => (
                  <button
                    key={flag.label}
                    type="button"
                    onClick={() => flag.set((v) => !v)}
                    className={`p-2.5 rounded-lg border flex items-center justify-between cursor-pointer ${
                      flag.val
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                        : 'bg-red-50 border-red-200 text-red-900'
                    }`}
                  >
                    <span>{flag.label}</span>
                    {flag.val ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => testDescriptorAction('write')}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-mono text-xs font-semibold hover:bg-slate-800 cursor-pointer"
                >
                  obj.score += 10
                </button>
                <button
                  type="button"
                  onClick={() => testDescriptorAction('delete')}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-800 font-mono text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  delete obj.score
                </button>
                <button
                  type="button"
                  onClick={() => testDescriptorAction('keys')}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-800 font-mono text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Object.keys(obj)
                </button>
                <button
                  type="button"
                  onClick={() => testDescriptorAction('add')}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-800 font-mono text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  obj.extra = 1
                </button>
              </div>

              <div className="p-3 rounded-lg bg-slate-950 text-emerald-300 font-mono text-xs">
                &gt; {descLog}
              </div>
            </div>
          )}

          {/* Interactive 2: `this` Call-Site Resolver */}
          {active.interactiveKind === 'this-binding' && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  Interactive Call-Site `this` Precedence Tester
                </h3>
                <p className="text-xs text-slate-500">
                  Select an invocation pattern to inspect which binding rule wins
                </p>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'new', label: '1. new bound()' },
                    { id: 'bind', label: '2. fn.bind(admin)()' },
                    { id: 'method', label: '3. user.getName()' },
                    { id: 'bare-strict', label: '4a. fn() [Strict]' },
                    { id: 'bare-sloppy', label: '4b. fn() [Sloppy]' }
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setCallSite(item.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-mono font-semibold cursor-pointer ${
                      callSite === item.id
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div className="p-4 rounded-lg bg-slate-900 text-slate-100 font-mono text-xs space-y-1.5">
                <div className="text-sky-400">{thisInfo.code}</div>
                <div>
                  Resolved <span className="text-emerald-300">this</span>: {thisInfo.boundTo}
                </div>
                <div className="text-slate-400 text-[11px]">{thisInfo.rule}</div>
              </div>
            </div>
          )}

          {/* Interactive 3: Coercion Stepper */}
          {active.interactiveKind === 'coercion' && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-base font-bold text-slate-900">
                  ECMA-262 Abstract Equality (`==`) Trace
                </h3>
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {(
                    [
                      { id: 'arr-neg', label: '[] == ![]' },
                      { id: 'null-zero', label: 'null == 0' },
                      { id: 'str-num', label: '"42" == 42' }
                    ] as const
                  ).map((ex) => (
                    <button
                      key={ex.id}
                      type="button"
                      onClick={() => setCoercionExpr(ex.id)}
                      className={`px-2.5 py-1 text-xs font-mono font-semibold rounded-md cursor-pointer ${
                        coercionExpr === ex.id
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600'
                      }`}
                    >
                      {ex.label}
                    </button>
                  ))}
                </div>
              </div>

              <pre className="p-3.5 rounded-lg bg-slate-900 text-emerald-300 font-mono text-[11px] overflow-x-auto leading-relaxed">
                {coercionExpr === 'arr-neg'
                  ? `Step 1: ![] evaluates to Boolean false ([] is truthy Object)\nStep 2: [] == false -> ToNumber(false) === 0  ->  [] == 0\nStep 3: ToPrimitive([]) -> [].toString() === "" ->  "" == 0\nStep 4: ToNumber("") === 0                      ->  0 == 0  -> TRUE`
                  : coercionExpr === 'null-zero'
                  ? `Step 1: Spec §11.9.3 checks if null == undefined (true)\nStep 2: null is NEVER coerced via ToNumber during ==!\nStep 3: Result -> FALSE (even though Number(null) is 0)`
                  : `Step 1: Type("42") is String, Type(42) is Number\nStep 2: == runs ToNumber("42") === 42\nStep 3: 42 === 42 -> TRUE (whereas "42" === 42 is immediately FALSE)`}
              </pre>
            </div>
          )}

          {/* Interactive 4: Sparse Array vs Packed */}
          {active.interactiveKind === 'array-sparse' && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-base font-bold text-slate-900">
                  Sparse Hole vs Undefined Element Behavior
                </h3>
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setArrayKind('sparse')}
                    className={`px-2.5 py-1 text-xs font-mono font-semibold rounded-md cursor-pointer ${
                      arrayKind === 'sparse' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    new Array(3) [Sparse]
                  </button>
                  <button
                    type="button"
                    onClick={() => setArrayKind('packed')}
                    className={`px-2.5 py-1 text-xs font-mono font-semibold rounded-md cursor-pointer ${
                      arrayKind === 'packed' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    [undefined, undefined, undefined]
                  </button>
                </div>
              </div>

              <pre className="p-3.5 rounded-lg bg-slate-900 text-slate-100 font-mono text-[11px] overflow-x-auto leading-relaxed">
                {arrayKind === 'sparse'
                  ? `var a = new Array(3); // length: 3, NO indices "0","1","2" exist\na.map(function() { return 1; });\n// HasProperty(a, "0") === false -> callback runs 0 times!\n// Result: [ <3 empty items> ]`
                  : `var a = [undefined, undefined, undefined]; // PACKED indices "0","1","2"\na.map(function() { return 1; });\n// HasProperty(a, "0") === true -> callback runs 3 times!\n// Result: [ 1, 1, 1 ]`}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
