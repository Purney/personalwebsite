'use client';

import { useState } from 'react';
import { FiArrowRight, FiSearch } from 'react-icons/fi';
import { drawings, searchDrawings } from '@/lib/drawing-search';
import { track } from '@/lib/analytics';

export default function DrawingSearch() {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState(null);
  const [selection, setSelection] = useState(null);

  function search(value) {
    if (!value.trim()) {
      return;
    }

    track('demo_started', 'detail');
    setQuery(value);
    setSelection(null);
    setResults(searchDrawings(value));
  }

  function reset() {
    setQuery('');
    setSelection(null);
    setResults(null);
  }

  function select(record) {
    if (!selection) {
      track('demo_completed', 'detail');
    }

    setSelection(record);
  }

  return (
    <div id="demo" className="min-w-0 border border-cyan-200/25 bg-[#09182b] shadow-2xl">
      <div className="flex items-center justify-between gap-3 border-b border-white/15 px-5 py-2">
        <h2 className="text-kicker">Fictional archive</h2>
        <button className="min-h-11 text-sm underline" onClick={reset}>Reset</button>
      </div>
      <div className="p-5 sm:p-7">
        <form
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            search(query);
          }}
        >
          <label htmlFor="drawing-query" className="block text-xl font-semibold">Which detail do you remember?</label>
          <p id="demo-scope" className="my-3 text-sm text-slate-300">
            Search three sample records in this browser. Use fictional terms only.
          </p>
          <div className="flex gap-2">
            <input
              id="drawing-query"
              className="min-w-0 flex-1 border border-slate-500 bg-slate-950 p-3 text-white"
              placeholder="Try “roof”"
              autoComplete="off"
              aria-describedby="demo-scope"
              maxLength={100}
              required
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setResults(null);
                setSelection(null);
              }}
            />
            <button className="btn-primary px-4" aria-label="Search drawings" disabled={!query.trim()}>
              <FiSearch size={20} aria-hidden="true" />
            </button>
          </div>
        </form>
        <div className="mt-4 flex flex-wrap gap-2">
          {drawings.map((drawing) => (
            <button
              key={drawing.reference}
              onClick={() => search(drawing.title)}
              className="min-h-11 border border-white/20 px-3 py-2 text-left text-sm hover:border-accent-cyan"
            >
              {drawing.title}
            </button>
          ))}
        </div>
        <p aria-live="polite" className="mt-5 text-sm text-slate-300">
          {results === null ? 'Choose an example or enter a keyword.' : results.length
            ? `${results.length} matching ${results.length === 1 ? 'drawing' : 'drawings'}. Select a reference to see the source.`
            : 'No matching drawings. Try a shorter term such as “bay” or “brick”.'}
        </p>
        {results?.map((record) => (
          <button
            className="mt-3 flex w-full items-center justify-between gap-3 border-l-2 border-slate-600 bg-white/5 p-4 text-left aria-pressed:border-accent-cyan aria-pressed:bg-cyan-400/10"
            key={record.reference}
            aria-pressed={selection === record}
            onClick={() => select(record)}
          >
            <span>
              <span className="block font-mono text-sm text-accent-cyan">{record.reference} · Rev {record.revision}</span>
              {record.title}
            </span>
            <FiArrowRight className="shrink-0" aria-hidden="true" />
          </button>
        ))}
        <div aria-live="polite">
          {selection && (
            <div className="mt-5 space-y-3 text-sm leading-6 text-slate-200">
              <h3 className="text-lg font-semibold text-white">{selection.project} · Sample issue sheet</h3>
              <p className="break-words font-mono text-accent-cyan">{selection.project} / Drawings / {selection.reference}-Rev-{selection.revision}.pdf</p>
              <p>{selection.note}</p>
              <p>Check the latest issue and technical suitability before reuse.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
