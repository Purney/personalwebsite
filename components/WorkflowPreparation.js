'use client';

import { useState } from 'react';
import { FiArrowDown, FiArrowUp, FiPlus, FiX } from 'react-icons/fi';
import { funding, outcome, rate, timing, validStep, workflows } from '@/lib/workflow-questions';
import useDrawingDrag from './useDrawingDrag';

const input = 'mt-2 block min-h-11 w-full min-w-0 rounded border border-white/25 bg-slate-950 px-3 py-3 text-base text-white';
const control = 'grid size-10 place-items-center rounded hover:bg-white/10 disabled:opacity-30';

function OrderedTasks({ kind, disabled }) {
  const config = workflows[kind];
  const [steps, setSteps] = useState([]);
  const [custom, setCustom] = useState('');
  const [error, setError] = useState('');
  const { grip, zone, ghost, over } = useDrawingDrag(kind, place);

  function place({ label, index }, destination, position) {
    if (disabled || destination !== kind) {
      return;
    }

    const next = [...steps];

    if (index !== undefined) {
      next.splice(index, 1);
    }

    if (next.length >= 12) {
      setError('Use up to 12 items. We can cover the rest on the call.');
      return;
    }

    if (kind === 'audit' && next.some((item) => item.toLowerCase() === label.toLowerCase())) {
      setError('That priority is already on your list. Drag it to change its position.');
      return;
    }

    next.splice(position ?? next.length, 0, label);
    setSteps(next);
    setError('');

    if (label === custom.trim()) {
      setCustom('');
    }
  }

  function addCustom() {
    if (!validStep(custom)) {
      setError('Use a short label without email addresses, links or private details.');
      return;
    }

    place({ label: custom.trim() }, kind);
  }

  return (
    <div className="space-y-4">
      {ghost}
      <div>
        <h4 className="text-lg font-semibold">{config.heading}</h4>
        <p className="mt-1 text-sm leading-6 text-slate-300">{config.hint}</p>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        {config.options.map((label) => (
          <button
            key={label}
            type="button"
            disabled={kind === 'audit' && steps.includes(label)}
            {...grip({ label }, () => place({ label }, kind))}
            className="inline-flex min-h-12 min-w-0 cursor-grab items-center gap-1 rounded border border-white/20 bg-slate-900 px-2 py-1 text-left text-sm hover:border-accent-cyan disabled:cursor-default disabled:opacity-60 sm:gap-2 sm:px-3"
          >
            <span aria-hidden="true" className="text-lg text-accent-cyan">⠿</span>
            <span className="min-w-0 [overflow-wrap:anywhere]">{label}</span>
          </button>
        ))}
      </div>
      <div
        {...zone(kind)}
        role="group"
        aria-label={config.list}
        className="rounded border border-dashed border-white/30 bg-cyan-400/5 p-3 data-[over=true]:border-accent-amber"
      >
        <h5 className="font-semibold text-accent-cyan">{config.list}</h5>
        {!steps.length && <p className="py-5 text-center text-sm text-slate-300">{config.empty}</p>}
        <ol className="mt-2 space-y-2">
          {steps.map((label, index) => {
            const item = { label, index };

            return (
              <li
                key={index}
                data-part={index}
                className={'flex flex-wrap items-center rounded bg-white/10 text-sm' + (over?.index === index ? ' ring-1 ring-accent-amber' : '')}
              >
                <input type="hidden" name="steps" value={label} />
                <span {...grip(item)} className="flex min-h-12 min-w-0 flex-1 cursor-grab items-center gap-2 px-2 [overflow-wrap:anywhere]">
                  <span className="text-accent-amber">{index + 1}</span>{label}
                </span>
                <div className="ml-auto flex">
                  <button type="button" className={control} disabled={!index} aria-label={'Move ' + label + ' up'} onClick={() => place(item, kind, index - 1)}><FiArrowUp /></button>
                  <button type="button" className={control} disabled={index === steps.length - 1} aria-label={'Move ' + label + ' down'} onClick={() => place(item, kind, index + 1)}><FiArrowDown /></button>
                  <button
                    type="button"
                    className={control}
                    aria-label={'Remove ' + label}
                    onClick={() => {
                      setSteps(steps.filter((_, i) => i !== index));
                      setError('');
                    }}
                  >
                    <FiX />
                  </button>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
      <div className="flex items-end gap-2">
        <label className="min-w-0 flex-1 text-sm">
          {config.custom}
          <input
            className={input}
            placeholder={config.placeholder}
            maxLength={60}
            value={custom}
            onChange={(event) => setCustom(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                addCustom();
              }
            }}
          />
        </label>
        <button type="button" className="flex min-h-12 items-center gap-1 px-2 text-accent-cyan" onClick={addCustom}>
          <FiPlus />Add
        </button>
      </div>
      {error && <p role="alert" className="text-accent-amber">{error}</p>}
      <p aria-live="polite" className="text-sm text-accent-amber [overflow-wrap:anywhere]">
        {steps.length > 0 && (kind === 'audit' ? 'First priority · ' + steps[0] : steps.join(' → '))}
      </p>
    </div>
  );
}

export default function WorkflowPreparation({ kind, disabled }) {
  const config = workflows[kind];
  const [industry, setIndustry] = useState('');

  return (
    <>
      <fieldset disabled={disabled} className="min-w-0 space-y-6">
        <legend className="sr-only">{config.list}</legend>
        <p className="text-sm text-slate-300">Use general labels. Leave out names, links and confidential information.</p>
        <OrderedTasks kind={kind} disabled={disabled} />
        <fieldset className="min-w-0">
          <legend className="mb-3">Which tools do you use for this?</legend>
          <div className="flex flex-wrap gap-2">
            {config.tools.map((tool) => (
              <label key={tool} className="flex min-h-11 cursor-pointer items-center gap-2 rounded border border-white/15 px-3 text-sm has-checked:border-accent-cyan">
                <input type="checkbox" name="tools" value={tool} className="size-4 accent-cyan-300" />{tool}
              </label>
            ))}
          </div>
          <label className="mt-4 block text-sm">
            Other tools
            <input className={input} name="otherTools" maxLength={60} />
          </label>
        </fieldset>
      </fieldset>
      <details className="mt-6 border-y border-white/15 py-3">
        <summary className="cursor-pointer py-2 text-accent-cyan">Add context, time estimates and goals (optional)</summary>
        <fieldset disabled={disabled} className="mt-4 min-w-0 space-y-5 pb-4">
          <legend className="sr-only">Your business and goals</legend>
          {[config.context, config.impact, outcome, timing, funding].map(({ key, label, choices }) => (
            <label key={key} className="block">
              {label}
              <select className={input} name={key} defaultValue="" onChange={key === 'industry' ? (event) => setIndustry(event.target.value) : undefined}>
                <option value="">Select if known</option>
                {choices.map((choice) => <option key={choice}>{choice}</option>)}
              </select>
            </label>
          ))}
          {industry === 'Other' && (
            <label className="block">Your industry<input className={input} name="otherIndustry" maxLength={60} /></label>
          )}
          <p className="text-sm leading-6 text-slate-300">Rough estimates are enough. I’ll use them to explore how much time a change might free up.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            {[...config.numbers, rate].map(([key, label, max]) => (
              <label className="flex min-w-0 flex-col justify-between" key={key}>
                {label}
                <input name={key} type="number" className={input} min="0" step={key === 'frequency' ? '1' : '0.01'} max={max} />
              </label>
            ))}
          </div>
        </fieldset>
      </details>
    </>
  );
}
