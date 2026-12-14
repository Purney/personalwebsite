import Link from 'next/link';
import Breadcrumbs from '@/components/Breadcrumbs';
import CTASection from '@/components/CTASection';
import DrawingExample from '@/components/DrawingExample';
import SectionWrapper from '@/components/SectionWrapper';
import { architectureAuditBasePath } from '@/data/architectureAuditOffers';
import { bookingPath } from '@/lib/booking';
import { absoluteUrl, getBreadcrumbSchema, getFAQSchema, getSEOTags } from '@/lib/seo';

const path = '/industries/architecture';
const crumbs = [{ href: '/', label: 'Home' }, { href: path, label: 'Architecture' }];
const faqs = [
  {
    question: 'Do we need to reorganise our project folders?',
    answer: 'The search uses your existing drawing issue sheets. Drawings can keep their current names and locations. How well the search works depends on what your sheets record.',
  },
  {
    question: 'What if a drawing has been superseded?',
    answer: 'Treat each match as a reference. Check the current issue record and source drawing before relying on it. Your technical team decides whether a detail is suitable for reuse.',
  },
  {
    question: 'What should we bring to a first call?',
    answer: 'Think of one detail that was hard to find, what you remembered about it and who helped locate it. You can describe the search without sharing drawings or client names.',
  },
  {
    question: 'Do we need an audit before discussing drawing search?',
    answer: 'No. If locating drawings is your main problem, start with a drawing search call. An audit is useful when you need to compare several workflows before choosing where to invest.',
  },
];

export const metadata = getSEOTags({
  title: 'Workflow Automation for Architecture Practices | William Purnell',
  description: 'Compare technical drawing search and workflow audits for UK architecture practices. Decide where to start with drawing archives, issue sheets and project administration.',
  canonicalUrlRelative: path,
});

export default function Architecture() {
  return (
    <main className="bg-background-dark text-slate-100">
      {getBreadcrumbSchema(crumbs.map(({ href, label }) => ({ name: label, url: absoluteUrl(href) })))}
      {getFAQSchema(faqs)}
      <section id="intro" className="border-b border-white/10 bg-hero-glow">
        <div className="mx-auto max-w-7xl px-5 pb-14 pt-7 sm:px-8 md:pb-20">
          <Breadcrumbs items={crumbs} className="mb-9" />
          <p className="text-kicker">UK architecture practices</p>
          <h1 className="mt-5 max-w-4xl text-balance text-4xl font-semibold leading-tight tracking-tight text-white sm:text-6xl">
            Where does your practice lose time?
          </h1>
          <p className="mt-5 max-w-2xl text-lg leading-8 text-slate-300">
            If a senior architect has to stop work to find an old detail, start with drawing search. If the same information gets copied across several project records, a workflow audit can help you decide what to automate first.
          </p>
          <div className="mt-7 flex flex-wrap gap-4">
            <Link className="btn-primary" href="#drawing-search">Find technical drawings</Link>
            <Link className="btn-secondary" href="#practice-audit">Compare workflows</Link>
          </div>
        </div>
      </section>
      <SectionWrapper id="drawing-search" contentClassName="grid items-center gap-10 lg:grid-cols-2">
        <div>
          <p className="text-kicker">Technical detail search</p>
          <h2 className="mt-4 text-3xl font-semibold tracking-tight text-white md:text-4xl">“Which project had that roof detail?”</h2>
          <p className="mt-5 leading-7 text-slate-300">
            A colleague remembers the material and the junction. A filename search turns up hundreds of PDFs. A searchable index of your issue sheets can narrow that down to drawing references your team can check.
          </p>
          <p className="mt-4 leading-7 text-slate-300">
            In this fictional example, the team can look for sheet A–502, revision C, then check whether a newer revision exists before using it.
          </p>
          <Link className="btn-primary mt-7" href={bookingPath('detail')}>Book a drawing search call</Link>
        </div>
        <DrawingExample />
      </SectionWrapper>
      <SectionWrapper id="practice-audit" className="bg-slate-950" eyebrow="AI and automation audit" title="Which task should you tackle first?">
        <div className="grid gap-8 lg:grid-cols-2">
          <p className="max-w-xl text-lg leading-8 text-slate-300">
            Compare time spent finding drawings, updating registers and preparing reports. I’ll review how the work gets done, where information goes missing and which changes are worth testing.
          </p>
          <div className="flex flex-col items-start gap-5">
            <Link href={`${architectureAuditBasePath}#compare`} className="btn-secondary">Compare audit options and prices</Link>
            <Link href={bookingPath('audit')} className="text-accent-cyan underline">Book a free audit consultation</Link>
          </div>
        </div>
      </SectionWrapper>
      <SectionWrapper eyebrow="Before you book" title="Questions from the drawing office">
        <div className="max-w-3xl divide-y divide-white/15 border-y border-white/15">
          {faqs.map(({ question, answer }) => (
            <details key={question}>
              <summary className="cursor-pointer py-5 text-lg font-semibold focus-visible:outline-accent-cyan">{question}</summary>
              <p className="pb-6 leading-7 text-slate-300">{answer}</p>
            </details>
          ))}
        </div>
        <div className="mt-8 flex flex-col items-start gap-5 underline">
          <Link href="/resources">Read the drawing archive guides</Link>
          <Link href="/projects/text-2-quiz">Related work · How I tested AI against source documents</Link>
        </div>
      </SectionWrapper>
      <CTASection />
    </main>
  );
}
