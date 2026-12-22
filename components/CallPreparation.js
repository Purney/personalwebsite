'use client';

import { useRef, useState } from 'react';
import { preparationCopy } from '@/lib/workflow-questions';
import DrawingPreparation from './DrawingPreparation';
import { pathAnswers } from './DrawingPath';
import WorkflowPreparation from './WorkflowPreparation';

export default function CallPreparation({ kind, token, request, sandbox, expanded, manual = false }) {
  const copy = preparationCopy[kind];
  const [status, setStatus] = useState('ready');
  const [error, setError] = useState('');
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
      kind,
      ...(kind === 'detail'
        ? { ...pathAnswers(form), descriptions: form.getAll('descriptions') }
        : { steps: form.getAll('steps'), tools: form.getAll('tools') }),
    };

    setError('');
    setStatus('sending');

    try {
      await request({ action: 'prepare', token, answers, ...(manual ? { manual } : {}) });
      setStatus('sent');
      heading.current?.focus();
    } catch (reason) {
      setError(reason.status && reason.status < 500 ? reason.message : 'Could not confirm delivery. Your call is still booked. Retry or bring your answers to the call.');
      setStatus('ready');
    }
  }

  return (
    <section className="mt-8 border-t border-white/15 pt-7">
      <h3 ref={heading} tabIndex={-1} className="text-2xl font-semibold">{manual ? 'Pre-qualification · Owner entry' : copy.title}</h3>
      {status === 'sent' ? (
        <p role="status" className="mt-4 text-accent-cyan">
          {sandbox ? 'Test answers accepted. No email was sent.' : manual ? 'Answers sent to your private inbox. The guest was not emailed.' : copy.thanks}
        </p>
      ) : (
        <details open={expanded} className="mt-4">
          <summary className="cursor-pointer py-2 font-semibold text-accent-cyan">{manual ? 'Record the guest’s answers' : copy.summary + ' (optional)'}</summary>
          <p className="mt-2 leading-7 text-slate-300">
            {manual ? 'Answer on behalf of the guest. Leave unknowns blank. Use fictional examples only.' :
              copy.intro + ' Your call is already booked. You can come back using your confirmation email.'}
          </p>
          <form onSubmit={submit} autoComplete="off" className="mt-7">
            {kind === 'detail' ? (
              <DrawingPreparation sending={sending} />
            ) : (
              <WorkflowPreparation kind={kind} disabled={sending} />
            )}
            <p className="my-6 text-sm leading-6 text-slate-300">
              {sandbox ? 'Local test only. No answers will be emailed.' : manual ?
                'Only you receive the answers by email. Selected choices and workload figures may appear in the CRM.' : (
                <>
                  William receives your answers by email. Selected choices and workload figures may also go into your private call brief.
                  Your custom text, paths and filenames stay out of the CRM. Answers stay off the invitation.{' '}
                  <a className="underline" href="/privacy">Privacy policy</a>
                </>
              )}
            </p>
            {error && <p role="alert" className="mb-4 text-accent-amber">{error}</p>}
            <div className="flex flex-wrap gap-4">
              <button className="btn-primary" disabled={sending}>{sending ? 'Sending…' : manual ? 'Send to my private inbox' : copy.action}</button>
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
      {manual && <a className="mt-6 inline-block underline" href="/crm">Return to the CRM</a>}
    </section>
  );
}
