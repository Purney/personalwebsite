import Link from 'next/link';
import { FiArrowRight } from 'react-icons/fi';
import { bookingPath } from '@/lib/booking';
import DrawingExample from './DrawingExample';

export default function HeroSection() {
  return (
    <section id="intro" className="border-b border-white/10 bg-hero-glow text-white">
      <div className="mx-auto grid max-w-7xl items-center gap-10 px-5 py-10 sm:px-8 sm:py-16 lg:grid-cols-[1fr_0.96fr] lg:gap-14 lg:py-20">
        <div>
          <p className="text-kicker !tracking-[0.15em]">For UK architecture practices</p>
          <h1 className="mt-5 text-balance text-[2.5rem] font-semibold leading-[1.06] tracking-[-0.045em] sm:text-6xl xl:text-7xl">
            Find past drawings <span className="text-accent-cyan">without the folder hunt.</span>
          </h1>
          <p className="mt-5 max-w-xl text-lg leading-7 text-slate-300 md:text-xl md:leading-8">
            Describe the detail you remember. I build search tools that use your drawing issue sheets to point your team back to the original file.
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-3">
            <Link className="btn-primary w-full gap-3 sm:w-auto" href={bookingPath('detail')}>
              Book a free call <FiArrowRight aria-hidden="true" />
            </Link>
            <Link className="inline-flex min-h-11 items-center font-medium underline decoration-slate-500 hover:text-accent-cyan" href="/industries/architecture">
              Architecture services
            </Link>
          </div>
          <p className="mt-3 text-sm text-slate-300">30 minutes with William Purnell · Google Meet</p>
        </div>
        <DrawingExample />
      </div>
    </section>
  );
}
