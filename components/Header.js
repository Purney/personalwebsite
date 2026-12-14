'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { bookingPath } from '@/lib/booking';

const navItems = [
  { href: '/industries/architecture', label: 'Architecture' },
  { href: '/services', label: 'Services' },
  { href: '/projects', label: 'Case studies' },
  { href: '/resources', label: 'Resources' },
  { href: '/about', label: 'About' },
];

export default function Header() {
  const pathname = usePathname();
  const isAudit = pathname.startsWith('/services/architecture-ai-automation-audit') || pathname === '/book/audit';
  const isDetail = ['/', '/industries/architecture', '/services/technical-detail-search', '/book/detail', '/resources'].includes(pathname)
    || pathname.startsWith('/resources/');
  const consultationUrl = bookingPath(isAudit ? 'audit' : isDetail ? 'detail' : 'general');
  const menu = useRef(null);
  const trigger = useRef(null);
  const [open, setOpen] = useState(false);
  const [pastIntro, setPastIntro] = useState(false);

  useEffect(() => {
    const intro = document.getElementById('intro');

    if (!intro) {
      return;
    }

    const observer = new IntersectionObserver(([entry]) => {
      setPastIntro(!entry.isIntersecting && entry.boundingClientRect.bottom <= 0);
    });

    observer.observe(intro);

    return () => observer.disconnect();
  }, [pathname]);

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 768px)');

    function closeOnDesktop() {
      if (desktop.matches) {
        menu.current?.close();
      }
    }

    desktop.addEventListener('change', closeOnDesktop);

    return () => desktop.removeEventListener('change', closeOnDesktop);
  }, []);

  function showMenu() {
    menu.current.showModal();
    setOpen(true);
  }

  function closeMenu() {
    menu.current.close();
  }

  function restoreFocus() {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }

  function cycleFocus(event) {
    if (event.key !== 'Tab') {
      return;
    }

    const controls = event.currentTarget.querySelectorAll('button, a[href]');
    const first = controls[0];
    const last = controls[controls.length - 1];

    if (event.shiftKey && event.target === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && event.target === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function links(mobile) {
    return navItems.map((item) => (
      <li key={item.href}>
        <Link
          href={item.href}
          aria-current={pathname === item.href ? 'page' : undefined}
          onClick={mobile ? closeMenu : undefined}
          className="inline-flex min-h-11 items-center text-slate-200 hover:underline aria-[current=page]:text-accent-cyan"
        >
          {item.label}
        </Link>
      </li>
    ));
  }

  return (
    <header className="sticky top-0 z-50 border-b border-white/10 bg-background-dark/95 text-slate-100 backdrop-blur">
      <nav aria-label="Main" className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-4 py-3 sm:px-8">
        <Link href="/" className="flex flex-col leading-tight text-white">
          <span className="font-bold tracking-wide">William Purnell</span>
          <span className="text-xs font-medium text-slate-300">AI Automation Developer</span>
        </Link>
        <ul className="hidden items-center gap-4 text-sm md:flex lg:gap-8">
          {links(false)}
        </ul>
        <Link
          href={consultationUrl}
          className={`btn-primary ml-auto shrink-0 px-2 text-xs tracking-normal md:ml-0 md:inline-flex md:px-4 ${pastIntro && ['/', '/industries/architecture'].includes(pathname) ? 'inline-flex' : 'hidden'}`}
        >
          Book a call
        </Link>
        <button
          ref={trigger}
          type="button"
          className="min-h-11 px-1 text-sm font-semibold md:hidden"
          onClick={showMenu}
          aria-expanded={open}
          aria-controls="mobile-navigation"
          aria-label="Toggle menu"
        >
          Menu
        </button>
        <dialog
          ref={menu}
          id="mobile-navigation"
          className="m-0 h-dvh max-h-none w-full max-w-none overflow-y-auto bg-background-dark p-6 text-white"
          aria-label="Mobile navigation"
          onKeyDown={cycleFocus}
          onClose={restoreFocus}
        >
          <button type="button" className="min-h-11 font-semibold" onClick={closeMenu}>Close menu</button>
          <ul className="mt-6 space-y-3 text-xl">{links(true)}</ul>
          <Link className="btn-primary mt-8 w-full" href={consultationUrl} onClick={closeMenu}>Book a call</Link>
        </dialog>
      </nav>
    </header>
  );
}
