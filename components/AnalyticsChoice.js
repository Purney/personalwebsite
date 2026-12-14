'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Analytics } from '@vercel/analytics/react';
import Script from 'next/script';
import { clearEntry, measurementId, preferenceKey, rememberEntry, track } from '@/lib/analytics';

function readChoice() {
  try {
    return localStorage.getItem(preferenceKey);
  } catch {
    return null;
  }
}

function enableAnalytics() {
  rememberEntry();

  if (window.analyticsAllowed) {
    return;
  }

  window.analyticsAllowed = true;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () {
    window.dataLayer.push(arguments);
  };

  window.gtag('js', new Date());
  window.gtag('config', measurementId, {
    page_location: location.origin + location.pathname,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
  });
}

function bookingClick(event) {
  const link = event.target.closest?.('a[href]');

  if (link?.origin !== location.origin) {
    return;
  }

  const match = link.pathname.match(/^\/book\/(audit|general|detail)$/);

  if (match) {
    track('booking_clicked', match[1]);
  }
}

export default function AnalyticsChoice() {
  const pathname = usePathname();

  if (pathname === '/manage') {
    return null;
  }

  return <Preferences />;
}

function Preferences() {
  const [choice, setChoice] = useState('loading');
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    function restore(event) {
      if (event?.key && event.key !== preferenceKey) {
        return;
      }

      const saved = readChoice();

      if (saved === 'accept') {
        enableAnalytics();
      } else if (window.analyticsAllowed) {
        clearEntry();
        window.analyticsAllowed = false;
        window['ga-disable-' + measurementId] = true;
        location.reload();
      }

      setChoice(saved);
    }

    restore();
    window.addEventListener('storage', restore);
    document.addEventListener('click', bookingClick, true);

    return () => {
      window.removeEventListener('storage', restore);
      document.removeEventListener('click', bookingClick, true);
    };
  }, []);

  function choose(value) {
    try {
      localStorage.setItem(preferenceKey, value);
    } catch {
      // Keep the choice in memory when browser storage is unavailable.
    }

    setEditing(false);
    setChoice(value);

    if (value === 'accept') {
      enableAnalytics();
    } else if (window.analyticsAllowed) {
      clearEntry();
      window.analyticsAllowed = false;
      window['ga-disable-' + measurementId] = true;
      location.reload();
    }
  }

  return (
    <>
      {choice === 'accept' && (
        <>
          <Script src={'https://www.googletagmanager.com/gtag/js?id=' + measurementId} />
          <Analytics />
        </>
      )}
      {choice !== 'loading' && (
        editing || !choice ? (
          <section aria-label="Analytics preferences" className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 bg-slate-950 px-3 py-2 text-center text-sm">
            <p>
              Allow Google Analytics cookies and Vercel Analytics to measure visits, enquiries and bookings?{' '}
              <a href="/privacy" className="underline">Privacy policy</a>
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              <button className="btn-secondary px-3 py-2 normal-case tracking-normal" onClick={() => choose('decline')}>Decline analytics</button>
              <button className="btn-secondary px-3 py-2 normal-case tracking-normal" onClick={() => choose('accept')}>Allow analytics</button>
            </div>
          </section>
        ) : (
          <button className="min-h-11 text-sm underline" onClick={() => setEditing(true)}>
            Analytics settings
          </button>
        )
      )}
    </>
  );
}
