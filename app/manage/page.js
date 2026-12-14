import BookingFlow from '@/components/BookingFlow';

export const metadata = {
  title: 'Manage your call | William Purnell',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default function ManagePage() {
  return (
    <main className="mx-auto max-w-4xl px-4 py-10 text-center">
      <h1 className="text-3xl font-semibold">Manage your call</h1>
      <BookingFlow />
    </main>
  );
}
