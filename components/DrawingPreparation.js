'use client';

import { useState } from 'react';
import DrawingPath from './DrawingPath';
import { estimates, questions } from '@/lib/drawing-questions';

const input = 'mt-2 block w-full min-w-0 rounded border border-white/25 bg-slate-950 px-3 py-3 text-base text-white focus:border-accent-cyan';

export default function DrawingPreparation({ sending }) {
  const [storage, setStorage] = useState('');
  const [format, setFormat] = useState('');

  return (
    <>
      <fieldset disabled={sending} className="min-w-0 space-y-6">
        <legend className="sr-only">Finding a drawing</legend>
        <p className="text-sm text-slate-300">Use labels only. No uploads, client names or confidential details needed.</p>
        <DrawingPath disabled={sending} storage={storage} format={format} />
        <Choice question={questions[0]} onChange={setStorage} />
      </fieldset>
      <details className="mt-6 border-y border-white/15 py-3">
        <summary className="cursor-pointer py-2 text-accent-cyan">Add file types, time estimates and budget (optional)</summary>
        <fieldset disabled={sending} className="mt-4 min-w-0 space-y-6 pb-4">
          <legend className="sr-only">More about your practice</legend>
          <Choice question={questions[1]} onChange={setFormat} />
          <Choice question={questions[2]} />
          <p className="text-slate-300">Rough estimates help me assess the time you could recover. Use whole numbers or leave blank.</p>
          <div className="grid gap-5 sm:grid-cols-2">
            {estimates.map(({ key, label, max }) => (
              <label className="flex min-w-0 flex-col justify-between" key={key}>
                {label}
                <input className={input} type="number" inputMode="numeric" min="0" max={max} step="1" name={key} />
              </label>
            ))}
          </div>
          {questions.slice(3).map((question) => <Choice key={question.key} question={question} />)}
        </fieldset>
      </details>
    </>
  );
}

function Choice({ question, onChange }) {
  return (
    <label className="block">
      {question.label}
      <select name={question.key} className={input} defaultValue="" onChange={(event) => onChange?.(event.target.value)}>
        <option value="">Select if known</option>
        {question.choices.map((choice) => <option key={choice}>{choice}</option>)}
      </select>
    </label>
  );
}
