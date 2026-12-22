'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { FiCalendar, FiCheckCircle, FiClock, FiGlobe, FiVideo } from 'react-icons/fi';
import { appointments } from '@/lib/booking';
import { track } from '@/lib/analytics';
import { displayTime } from '@/lib/scheduling/times';

const Captcha = dynamic(() => import('react-google-recaptcha'), { ssr: false });
const CallPreparation = dynamic(() => import('./CallPreparation'));
const questions = {
  general: 'Which task would you like to automate?',
  audit: 'Which practice workflow takes the most time?',
  detail: 'How do you find details from past projects today?',
};
const input = 'mt-2 block w-full border border-white/20 bg-slate-950 px-3 py-3 text-white';
const options = Intl.supportedValuesOf('timeZone');

async function request(data) {
  const response = await fetch('/api/booking', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(55000),
  });
  const result = await response.json();

  if (!response.ok) {
    const error = new Error(result.message);
    error.status = response.status;
    throw error;
  }

  return result;
}

function Times({ slots, zone, onSelect }) {
  const day = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: zone });
  const clock = new Intl.DateTimeFormat('en-GB', { timeStyle: 'short', timeZone: zone });
  const dates = [...new Set(slots.map((slot) => day.format(slot)))];
  const [selected, setSelected] = useState(dates[0]);

  if (!slots.length) {
    return <p role="status">No times are available right now. Please get in touch below.</p>;
  }

  return (
    <div className="grid gap-6 sm:grid-cols-[1.4fr_1fr]">
      <fieldset className="min-w-0">
        <legend className="mb-3 text-lg font-semibold">Choose a date</legend>
        <div className="grid grid-cols-3 gap-2">
          {dates.map((date) => (
            <button
              key={date}
              aria-pressed={date === selected}
              className="min-h-14 border border-white/20 px-1 text-sm hover:border-accent-cyan aria-pressed:border-accent-cyan aria-pressed:bg-cyan-400/10 aria-pressed:text-accent-cyan"
              onClick={() => setSelected(date)}
            >
              {date}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className="min-w-0">
        <legend className="mb-3 text-lg font-semibold" aria-live="polite">{selected}</legend>
        <div className="grid grid-cols-2 gap-2">
          {slots.filter((time) => day.format(time) === selected).map((time) => (
            <button key={time} className="btn-secondary" onClick={() => onSelect(time)}>
              {clock.format(time)}
            </button>
          ))}
        </div>
      </fieldset>
    </div>
  );
}

export default function BookingFlow({ kind }) {
  const managing = !kind;
  const [step, setStep] = useState('loading');
  const [zone, setZone] = useState('UTC');
  const [slots, setSlots] = useState([]);
  const [current, setCurrent] = useState(null);
  const [selected, setSelected] = useState(null);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [captcha, setCaptcha] = useState('');
  const [sandbox, setSandbox] = useState(false);
  const [calendarPreview, setCalendarPreview] = useState(false);
  const [testToken, setTestToken] = useState('');
  const [preparationToken, setPreparationToken] = useState('');
  const captchaRef = useRef(null);
  const token = useRef('');
  const requestId = useRef('');
  const panel = useRef(null);

  useEffect(() => {
    let active = true;
    const local = Intl.DateTimeFormat().resolvedOptions().timeZone;

    if (managing) {
      token.current = location.hash.slice(1) || token.current;
      history.replaceState(history.state, '', location.pathname);
    }

    const manual = token.current.startsWith('owner-questions=');
    const questions = manual || token.current.startsWith('questions=');
    const payload = questions
      ? { action: 'questions', token: token.current.split('=')[1], manual }
      : { action: 'inspect', token: token.current };

    request(managing ? payload : { action: 'slots' })
      .then((result) => {
        if (active) {
          setZone(local);
          setSandbox(result.sandbox === true);
          setCalendarPreview(result.calendarPreview === true);
          setCurrent(managing ? { ...result, manual } : null);
          setPreparationToken(result.preparationToken || '');
          setSlots(result.slots || []);
          setStep(questions ? 'questions' : managing ? 'manage' : 'times');
        }
      })
      .catch((reason) => {
        if (active) {
          setError(reason.status ? reason.message : 'Unable to load scheduling. Please contact William.');
          setStep('unavailable');
        }
      });

    return () => {
      active = false;
    };
  }, [managing]);

  function show(next) {
    setStep(next);
    setError('');
    panel.current?.focus();
  }

  function manageTestBooking() {
    token.current = testToken;
    setCurrent({ kind: current.kind, start: selected });
    show('manage');
  }

  async function refresh() {
    setSending(true);

    try {
      const result = await request(managing ? { action: 'move', token: token.current } : { action: 'slots' });
      setSlots(result.slots);
      setCaptcha('');
      show('times');
    } catch (reason) {
      setError(reason.status ? reason.message : 'Could not load times.');
    } finally {
      setSending(false);
    }
  }

  async function submit(event) {
    event.preventDefault();

    if (sending) {
      return;
    }

    const fields = Object.fromEntries(new FormData(event.currentTarget));
    const action = step === 'cancel' ? 'cancel' : managing ? 'move' : 'create';
    setSending(true);
    setError('');

    try {
      const result = await request({
        ...fields, kind, zone, action, start: selected, token: token.current, captcha, requestId: requestId.current,
      });

      setTestToken(result.testToken || '');
      setPreparationToken(result.preparationToken || '');

      if (!managing && !result.sandbox && result.status === 'confirmed') {
        track('booking_confirmed', kind);
      }

      show(result.status);
    } catch (reason) {
      setError(reason.status ? reason.message : 'Check your email before retrying. Your request may have been received.');
      captchaRef.current?.reset();
      setCaptcha('');
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="mt-6 text-left">
      <div className="mb-6 flex flex-wrap justify-center gap-5 text-sm text-slate-300">
        <span className="flex items-center gap-2"><FiClock />30 minutes</span>
        <span className="flex items-center gap-2"><FiVideo />Google Meet</span>
        <span className="flex items-center gap-2"><FiCalendar />Free consultation</span>
      </div>
      <div ref={panel} tabIndex={-1} className="glass-panel scroll-mt-24 p-4 sm:p-8">
        {sandbox && (
          <p className="mb-5 text-accent-amber">
            Local test only. {calendarPreview ? 'Times reflect Google Calendar availability.' : 'Times are simulated.'} No calendar events or emails will be sent.
          </p>
        )}
        {step === 'loading' && <p role="status">Checking William’s calendar…</p>}
        {current && ['manage', 'questions', 'cancel', 'review', 'times'].includes(step) && (
          <div className="mb-5">
            <p className="text-kicker">Current appointment</p>
            <h2 className="mt-3 text-xl">{appointments[current.kind].title}</h2>
            <p>{displayTime(current.start, zone)} · {zone}</p>
          </div>
        )}
        {step === 'manage' && (
          <div className="flex flex-wrap gap-3">
            <button disabled={sending} className="btn-primary" onClick={refresh}>Change time</button>
            <button disabled={sending} className="btn-secondary" onClick={() => show('cancel')}>Cancel call</button>
          </div>
        )}
        {step === 'times' && (
          <>
            <label className="mb-6 block text-sm text-slate-300">
              <span className="flex items-center gap-2"><FiGlobe />Times shown in</span>
              <select className={input} value={zone} onChange={(event) => setZone(event.target.value)}>
                {[...new Set(['UTC', zone, ...options])].map((item) => <option key={item}>{item}</option>)}
              </select>
            </label>
            <Times key={zone} slots={slots} zone={zone} onSelect={(time) => {
              setSelected(time);
              requestId.current = crypto.randomUUID().replaceAll('-', '');
              show('review');
            }} />
            {managing && <button className="mt-4 min-h-11 underline" onClick={() => show('manage')}>Back</button>}
          </>
        )}
        {['review', 'cancel'].includes(step) && (
          <form onSubmit={submit} className="space-y-5">
            <h2 className="text-xl font-semibold text-accent-cyan">
              {step === 'cancel' ? 'Cancel this appointment?' : displayTime(selected, zone) + ' · ' + zone}
            </h2>
            {!managing && (
              <>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label>Your name<input className={input} name="name" autoComplete="name" required maxLength={100} /></label>
                  <label>Work email<input className={input} type="email" name="email" autoComplete="email" required maxLength={254} /></label>
                </div>
                <label className="block">Company (optional)<input className={input} name="company" autoComplete="organization" maxLength={120} /></label>
                <label className="block">{questions[kind]}<input className={input} required name="topic" maxLength={500} /></label>
                <input hidden name="website" autoComplete="off" tabIndex={-1} />
                {sandbox ? (
                  <p className="text-sm text-slate-300">Use sample details such as test@example.com.</p>
                ) : (
                  <>
                    <p className="text-sm text-slate-300">
                      Your answer appears on the invitation. Leave out confidential details. I use your contact and appointment details to prepare and follow up. You’ll receive confirmation and reminder emails.{' '}
                      <Link className="underline" href="/privacy">Privacy policy</Link>
                    </p>
                    <Captcha ref={captchaRef} sitekey={process.env.NEXT_PUBLIC_SITE_KEY} size="compact" onChange={setCaptcha} onExpired={() => setCaptcha('')} />
                  </>
                )}
              </>
            )}
            <div className="flex flex-wrap gap-3">
              <button className="btn-primary disabled:opacity-50" disabled={sending || (!managing && !sandbox && !captcha)}>
                {sending ? 'Please wait…' : step === 'cancel' ? 'Confirm cancellation' : managing ? 'Confirm new time' : 'Confirm booking'}
              </button>
              <button type="button" className="btn-secondary" disabled={sending} onClick={step === 'cancel' ? () => show('manage') : refresh}>
                {step === 'cancel' ? 'Keep appointment' : 'Choose another time'}
              </button>
            </div>
          </form>
        )}
        {['confirmed', 'cancelled', 'pending'].includes(step) && (
          <div role="status" className="space-y-3">
            {step !== 'pending' && <FiCheckCircle className="text-3xl text-accent-cyan" />}
            <h2 className="text-xl font-semibold">
              {step === 'pending' ? 'Your request is being checked' : step === 'cancelled' ? 'Appointment cancelled' : 'Your call is confirmed'}
            </h2>
            {step === 'confirmed' && <p>{displayTime(selected, zone)} · {zone}</p>}
            {sandbox ? (
              testToken && (managing ? (
                <button className="underline" onClick={manageTestBooking}>Manage test booking</button>
              ) : (
                <a className="underline" href={`/manage#${testToken}`}>Manage test booking</a>
              ))
            ) : (
              <p>{step === 'pending' ? 'Please check your email before trying again. Contact William if no update arrives.' : 'Check your email for the calendar update.'}</p>
            )}
          </div>
        )}
        {preparationToken && ['confirmed', 'manage', 'questions'].includes(step) && (
          <CallPreparation
            key={preparationToken}
            kind={kind || current.kind}
            token={preparationToken}
            request={request}
            sandbox={sandbox}
            manual={current?.manual}
            expanded={!managing || step === 'questions'}
          />
        )}
        {error && <p role="alert" className="mt-4 text-accent-amber">{error}</p>}
      </div>
      <p className="mt-5 text-center text-sm text-slate-300">Need help? <a href="mailto:hello@william-purnell.com" className="underline">Email William</a></p>
    </section>
  );
}
