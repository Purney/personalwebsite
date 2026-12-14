'use client';

import { useRef, useState } from 'react';
import DrawingPath, { pathAnswers } from './DrawingPath';
import { estimates, questions } from '@/lib/drawing-questions';

const input = 'mt-2 block w-full min-w-0 rounded border border-white/25 bg-slate-950 px-3 py-3 text-base text-white focus:border-accent-cyan';

export default function DrawingPreparation({ token, request, sandbox, expanded }) {
  const [status, setStatus] = useState('ready');
  const [error, setError] = useState('');
  const [storage, setStorage] = useState('');
  const [format, setFormat] = useState('');
  const heading = useRef(null);
  const sending = status === 'sending';

  async function submit(event) {
    event.preventDefault();

    if (sending) {
      return;
    }

    const form = new FormData(event.currentTarget);
    const answers = {
      ...Object.fromEntries(form),
      ...pathAnswers(form),
      descriptions: form.getAll('descriptions'),
    };

    setError('');
    setStatus('sending');

    try {
      await request({ action: 'prepare', token, answers });
      setStatus('sent');
      heading.current?.focus();
    } catch (reason) {
      setError(reason.status && reason.status < 500 ? reason.message : 'Could not confirm delivery. Your call is still booked. Retry or bring your answers to the call.');
      setStatus('ready');
    }
  }

  return (
    <section className="mt-8 border-t border-white/15 pt-7">
      <h3 ref={heading} tabIndex={-1} className="text-2xl font-semibold">Let’s personalise your drawing search demo</h3>
      {status === 'sent' ? (
        <p role="status" className="mt-4 text-accent-cyan">
          {sandbox ? 'Test answers accepted. No email was sent.' : 'Thanks. I’ll use your answers to prepare a demo around the way your team works.'}
        </p>
      ) : (
        <details open={expanded} className="mt-4">
          <summary className="cursor-pointer py-2 font-semibold text-accent-cyan">Show me how you organise drawings (optional)</summary>
          <p className="mt-2 leading-7 text-slate-300">
            Even one example helps me tailor the demo to your practice and check whether I can help your team find drawings faster.
            Your call is already booked. You can come back using the link in your confirmation email.
          </p>
          <form onSubmit={submit} autoComplete="off" className="mt-7">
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
            <p className="my-6 text-sm leading-6 text-slate-300">
              {sandbox ? 'Local test only. No answers will be emailed.' : 'Your answers go to William by email for this call. They won’t appear on your calendar invitation.'}
            </p>
            {error && <p role="alert" className="mb-4 text-accent-amber">{error}</p>}
            <div className="flex flex-wrap gap-4">
              <button className="btn-primary" disabled={sending}>{sending ? 'Sending…' : 'Personalise my demo'}</button>
              <button
                className="btn-secondary"
                type="button"
                disabled={sending}
                onClick={(event) => {
                  const details = event.currentTarget.closest('details');
                  details.open = false;
                  details.querySelector('summary').focus();
                }}
              >
                Skip for now
              </button>
            </div>
          </form>
        </details>
      )}
    </section>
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
