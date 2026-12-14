'use client';

import Script from 'next/script';
import { useEffect, useRef } from 'react';
import { track } from '@/lib/analytics';

export default function Scheduler({ kind, url }) {
  const container = useRef(null);

  useEffect(() => {
    const seen = new Set();

    function onMessage(event) {
      const frame = container.current?.querySelector('iframe');

      if (
        !frame?.contentWindow ||
        event.source !== frame.contentWindow ||
        event.origin !== 'https://calendly.com' ||
        event.data?.event !== 'calendly.event_scheduled'
      ) {
        return;
      }

      const uri = event.data.payload?.invitee?.uri;

      if (typeof uri !== 'string' || !uri || seen.has(uri)) {
        return;
      }

      seen.add(uri);
      track('booking_confirmed', kind);
    }

    window.addEventListener('message', onMessage);

    return () => window.removeEventListener('message', onMessage);
  }, [kind]);

  function initialise() {
    if (container.current && !container.current.querySelector('iframe')) {
      window.Calendly.initInlineWidget({ url, parentElement: container.current });
    }
  }

  return (
    <>
      <p className="my-5 text-slate-300">
        Choose a time below or{' '}
        <a className="underline" href={url}>open Calendly directly</a>.
      </p>
      <div ref={container} className="h-[800px] w-full" />
      <Script src="https://assets.calendly.com/assets/external/widget.js" onReady={initialise} />
    </>
  );
}
