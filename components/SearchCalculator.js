'use client';

import { useState } from 'react';
import Link from 'next/link';
import { bookingPath } from '@/lib/booking';
import { track } from '@/lib/analytics';
import { calculateRetrieval, retrievalFields } from '@/lib/roi-calculations';

const defaults = Object.fromEntries(retrievalFields.map(({ key, example }) => [key, example]));
const rounded = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 });

export default function SearchCalculator() {
  const [values, setValues] = useState(defaults);
  const [calculated, setCalculated] = useState(false);
  const result = calculateRetrieval(values);

  function submit(event) {
    event.preventDefault();

    if (result && !calculated) {
      track('calculator_completed', 'detail');
      setCalculated(true);
    }
  }

  return (
    <div className="grid items-start gap-8 lg:grid-cols-2 lg:gap-16">
      <form onSubmit={submit}>
        <div className="space-y-4">
          {retrievalFields.map(({ key, label, max, step }) => (
            <label key={key} className="flex items-center justify-between gap-3 text-sm sm:text-base">
              {label}
              <input
                type="number"
                className="w-24 shrink-0 border border-white/30 bg-slate-950 p-3 text-right tabular-nums sm:w-32"
                required
                min="0"
                max={max}
                step={step}
                value={values[key]}
                onChange={(event) => {
                  setValues({ ...values, [key]: event.target.value });
                  setCalculated(false);
                }}
              />
            </label>
          ))}
        </div>
        <div className="mt-6 flex flex-wrap gap-4">
          <button className="btn-primary">Calculate capacity</button>
          <button
            type="button"
            className="min-h-11 underline"
            onClick={() => {
              setValues(defaults);
              setCalculated(false);
            }}
          >
            Restore example
          </button>
        </div>
      </form>
      <div className="border-t-2 border-accent-cyan bg-white/5 p-6 sm:p-8">
        <p className="text-kicker">{calculated ? 'Your estimate' : 'Example calculation'}</p>
        <div role="status" className="mt-4">
          {calculated && result ? (
            <>
              <p className="text-4xl font-semibold text-accent-cyan">{rounded.format(result.hours)} hours</p>
              <p className="mt-2 text-xl">£{rounded.format(result.value)} of annual staff capacity</p>
              <p className="mt-5 text-sm text-slate-300">
                {values.people} people × {values.searches} searches × {values.minutes} minutes × {values.weeks} weeks ÷ 60.
                The value uses unrounded hours at £{values.rate} per hour.
              </p>
            </>
          ) : (
            <p>Start with the example or enter your figures. Estimate minutes saved by timing the same search before and after a change.</p>
          )}
        </div>
        <p className="mt-5 text-sm leading-6 text-slate-300">
          This estimates time that could go to other work. Cash savings depend on how you use it. Setup, licensing and maintenance costs are excluded.
        </p>
        <Link className="mt-6 inline-block text-accent-cyan underline" href={bookingPath('detail')}>Discuss your estimate with William</Link>
      </div>
    </div>
  );
}
