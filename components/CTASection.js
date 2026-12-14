import Image from 'next/image';
import Link from 'next/link';
import headshot from '@/assets/images/william-purnell-headshot-2026.png';
import { bookingPath } from '@/lib/booking';

export default function CTASection() {
  return (
    <section className="border-y border-white/10 bg-slate-950">
      <div className="mx-auto grid max-w-7xl items-center gap-6 px-5 py-14 sm:px-8 md:grid-cols-[auto_1fr] lg:grid-cols-[auto_1fr_auto] lg:gap-10">
        <Image src={headshot} alt="William Purnell" width={144} height={144} className="size-24 rounded-full object-cover lg:size-36" />
        <div>
          <p className="text-kicker">Work directly with William</p>
          <h2 className="mt-3 text-3xl font-semibold tracking-tight text-white">Which drawing took the longest to find?</h2>
          <p className="mt-4 max-w-2xl leading-7 text-slate-300">
            I’m William Purnell, a software developer based in London. On a free 30-minute call, we’ll walk through one recent search and see whether your issue sheets give us enough to start.
          </p>
          <Link href="/about" className="mt-4 inline-block underline">More about me</Link>
        </div>
        <Link href={bookingPath('detail')} className="btn-primary md:col-start-2 lg:col-start-auto">Book a drawing search call</Link>
      </div>
    </section>
  );
}
