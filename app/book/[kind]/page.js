import { notFound } from 'next/navigation';
import ContactForm from '@/components/ContactForm';
import Scheduler from '@/components/Scheduler';
import { appointments, nativeBooking } from '@/lib/booking';
import BookingFlow from '@/components/BookingFlow';

export const metadata = {
  title: 'Arrange a call | William Purnell',
  robots: { index: false, follow: true },
};

export function generateStaticParams() {
  return Object.keys(appointments).map((kind) => ({ kind }));
}

export default async function BookingPage({ params }) {
  const { kind } = await params;

  if (!Object.hasOwn(appointments, kind)) {
    notFound();
  }

  const { title, url, service } = appointments[kind];

  return (
    <main className="mx-auto max-w-4xl px-4 py-10 text-center">
      <h1 className="text-3xl font-semibold text-white">{title}</h1>
      {nativeBooking ? (
        <BookingFlow key={kind} kind={kind} />
      ) : url ? (
        <Scheduler key={kind} kind={kind} url={url} />
      ) : (
        <ContactForm
          title="Request a time"
          subHeading="Tell me about your workflow and suggest a time. I’ll reply by email to arrange your call."
          defaultService={service}
          bookingUrl={null}
        />
      )}
    </main>
  );
}
