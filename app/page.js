import Link from 'next/link';
import CTASection from '@/components/CTASection';
import HeroSection from '@/components/HeroSection';
import LazyContactFormSection from '@/components/LazyContactFormSection';
import SectionWrapper from '@/components/SectionWrapper';
import { architectureAuditBasePath } from '@/data/architectureAuditOffers';
import { bookingPath } from '@/lib/booking';
import {
  getAutomationServiceSchema,
  getLocalBusinessSchema,
  getPersonSchema,
  getSEOTags,
  getWebsiteSchema,
} from '@/lib/seo';

export const metadata = getSEOTags({
  title: 'Drawing Search & AI Automation for UK Architects | William Purnell',
  description: 'Find past technical drawings using your existing issue sheets. Work with William Purnell on drawing search, workflow automation and internal tools for UK businesses.',
  canonicalUrlRelative: '/',
});

const steps = [
  ['Describe the detail', 'You remember a standing seam roof, but the project name escapes you. Start with the words you would use to ask a colleague.'],
  ['Check the references', 'Use the project, drawing number and revision from past issue sheets to narrow down the likely matches.'],
  ['Review the original', 'Open the source drawing in your existing folders. Your technical team checks its revision and suitability for the new project.'],
];

export default function Home() {
  return (
    <main className="bg-background-dark text-slate-100">
      {getWebsiteSchema()}
      {getPersonSchema()}
      {getLocalBusinessSchema()}
      {getAutomationServiceSchema()}
      <HeroSection />
      <div className="border-b border-white/10 bg-slate-950">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-1 px-5 py-4 text-sm sm:px-8">
          <p className="text-slate-300">Working outside architecture?</p>
          <Link className="inline-flex min-h-11 items-center text-accent-cyan underline" href={bookingPath('general')}>Book a general automation call</Link>
        </div>
      </div>
      <SectionWrapper id="services" eyebrow="Technical detail search" title="From a half-remembered detail to the original drawing">
        <ol className="grid gap-8 md:grid-cols-3">
          {steps.map(([title, copy], index) => (
            <li key={title} className="border-t border-slate-700 pt-5">
              <span aria-hidden="true" className="font-mono text-accent-cyan">0{index + 1}</span>
              <h3 className="mt-3 text-xl font-semibold text-white">{title}</h3>
              <p className="mt-3 leading-7 text-slate-300">{copy}</p>
            </li>
          ))}
        </ol>
        <div className="mt-9 flex flex-wrap gap-4">
          <Link href="/services/technical-detail-search" className="btn-secondary">Explore drawing search</Link>
          <Link href={`${architectureAuditBasePath}#compare`} className="inline-flex min-h-11 items-center underline">Compare practice audits and prices</Link>
        </div>
      </SectionWrapper>
      <CTASection />
      <SectionWrapper eyebrow="Other automation work" title="What else takes time away from your team?">
        <div className="grid gap-10 lg:grid-cols-2">
          <div>
            <p className="max-w-xl leading-7 text-slate-300">
              I also connect inboxes, customer records and reporting tools. We’ll map one repeated task, test an improvement with the people doing it and check what changed before expanding it.
            </p>
            <div className="mt-6 flex flex-wrap gap-5">
              <Link className="text-accent-cyan underline" href="/services">All automation services</Link>
              <Link className="underline" href="/projects">View past projects</Link>
            </div>
          </div>
          <div className="border-l-2 border-accent-amber pl-6">
            <h3 className="text-xl font-semibold">Related experiment · Text 2 Quiz</h3>
            <p className="mt-3 leading-7 text-slate-300">
              I built a tool that turns notes into quiz questions and tested how closely the questions followed the supplied material. It’s an example of my work with source documents.
            </p>
            <Link href="/projects/text-2-quiz" className="mt-4 inline-block underline">Read the experiment</Link>
          </div>
        </div>
      </SectionWrapper>
      <LazyContactFormSection
        title="Prefer to write?"
        subHeading="Tell me what you’re trying to find or automate. A short description is enough. Please leave out confidential project information."
      />
    </main>
  );
}
