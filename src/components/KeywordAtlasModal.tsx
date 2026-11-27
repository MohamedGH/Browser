import React, { useMemo, useState } from 'react';
import { X, Search, AlertTriangle, Cpu } from 'lucide-react';
import { KEYWORD_SPEC_ATLAS } from '../data/jsKeywordsData';
import { KeywordSpecEntry } from '../types/engine';

interface KeywordAtlasModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const CATEGORIES: Array<'All' | KeywordSpecEntry['category']> = [
  'All',
  'Declaration',
  'Control & Async',
  'Object & OOP',
  'Meta & Types',
  'Modules'
];

export const KeywordAtlasModal: React.FC<KeywordAtlasModalProps> = ({
  isOpen,
  onClose
}) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'All' | KeywordSpecEntry['category']>('All');
  const [selectedKeyword, setSelectedKeyword] = useState<string>(KEYWORD_SPEC_ATLAS[0].keyword);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return KEYWORD_SPEC_ATLAS.filter((entry) => {
      const catMatch = category === 'All' || entry.category === category;
      const textMatch =
        !q ||
        entry.keyword.toLowerCase().includes(q) ||
        entry.shortDesc.toLowerCase().includes(q) ||
        entry.ecmascriptOp.toLowerCase().includes(q);
      return catMatch && textMatch;
    });
  }, [query, category]);

  const activeEntry =
    filtered.find((e) => e.keyword === selectedKeyword) ?? filtered[0] ?? null;

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/40 backdrop-blur-[2px] flex items-center justify-center p-4 md:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="keyword-atlas-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-5xl max-h-[88vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2
              id="keyword-atlas-title"
              className="font-display text-xl font-bold text-slate-900"
            >
              ECMAScript Keyword &amp; Internal Mechanism Atlas
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Abstract operations, memory footprints, and edge cases across JavaScript keywords
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Keyword Atlas"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Search & Category Filter */}
        <div className="px-6 py-3 border-b border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter keywords or spec ops..."
              className="w-full pl-9 pr-3 py-1.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-sky-600"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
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

        {/* Split Content */}
        <div className="flex-1 grid grid-cols-1 md:grid-cols-12 min-h-0 overflow-hidden">
          <div className="md:col-span-4 border-b md:border-b-0 md:border-r border-slate-200 overflow-y-auto divide-y divide-slate-100">
            {filtered.length === 0 ? (
              <div className="p-6 text-sm text-slate-500">
                No keywords matched &ldquo;{query}&rdquo;.
              </div>
            ) : (
              filtered.map((entry) => {
                const selected = activeEntry?.keyword === entry.keyword;
                return (
                  <button
                    key={entry.keyword}
                    type="button"
                    onClick={() => setSelectedKeyword(entry.keyword)}
                    className={`w-full text-left px-5 py-3.5 transition-colors cursor-pointer ${
                      selected ? 'bg-sky-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-mono text-sm font-semibold text-slate-900">
                        {entry.keyword}
                      </span>
                      <span className="text-[11px] text-slate-500 shrink-0">
                        {entry.category}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1 line-clamp-2">
                      {entry.shortDesc}
                    </p>
                  </button>
                );
              })
            )}
          </div>

          <div className="md:col-span-8 p-6 overflow-y-auto bg-white">
            {activeEntry ? (
              <div className="space-y-5">
                <div>
                  <div className="text-xs text-slate-500">
                    {activeEntry.category} · {activeEntry.ecmascriptOp}
                  </div>
                  <h3 className="font-mono text-2xl font-semibold text-slate-900 mt-1">
                    {activeEntry.keyword}
                  </h3>
                  <p className="text-sm text-slate-700 mt-2 leading-relaxed">
                    {activeEntry.deepMechanism}
                  </p>
                </div>

                <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 mb-1.5">
                    <Cpu className="w-3.5 h-3.5 text-sky-600" />
                    <span>Engine &amp; Memory Footprint</span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {activeEntry.memoryImpact}
                  </p>
                </div>

                <div>
                  <div className="text-xs font-semibold text-slate-700 mb-1.5">
                    Minimal Verification Trace
                  </div>
                  <pre className="p-3.5 rounded-lg bg-slate-900 text-slate-100 font-mono text-xs overflow-x-auto leading-relaxed">
                    <code>{activeEntry.snippet}</code>
                  </pre>
                </div>

                <div className="p-4 rounded-lg bg-amber-50/60 border border-amber-200/80">
                  <div className="flex items-center gap-2 text-xs font-semibold text-amber-900 mb-1">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                    <span>Common Spec Pitfall</span>
                  </div>
                  <p className="text-xs text-amber-950/80 leading-relaxed">
                    {activeEntry.pitfall}
                  </p>
                </div>
              </div>
            ) : (
              <div className="text-sm text-slate-500">Select a keyword to inspect.</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
