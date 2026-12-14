import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import Breadcrumbs from '@/components/Breadcrumbs';
import JsonLd from '@/components/JsonLd';
import { drawingService, guideDate, guidePath, guides, resourcesPath } from '@/data/guides';
import { bookingPath } from '@/lib/booking';
import { absoluteUrl, getBreadcrumbSchema, getSEOTags } from '@/lib/seo';

export const dynamicParams = false;

export function generateStaticParams() {
  return guides.map(({ slug }) => ({ slug }));
}

async function getGuide(params) {
  const { slug } = await params;
  const guide = guides.find((item) => item.slug === slug);

  if (!guide) {
    notFound();
  }

  return guide;
}

export async function generateMetadata({ params }) {
  const guide = await getGuide(params);
  const metadata = getSEOTags({
    title: guide.seoTitle,
    description: guide.description,
    canonicalUrlRelative: guidePath(guide),
    openGraph: { image: guide.image },
  });

  return {
    ...metadata,
    openGraph: {
      ...metadata.openGraph,
      type: 'article',
      modifiedTime: guide.updated,
      authors: [absoluteUrl('/about')],
    },
  };
}

function Example({ section }) {
  return (
    <figure className="mt-7 border-y border-white/20 py-5">
      <figcaption className="font-semibold text-accent-amber">{section.caption}</figcaption>
      <dl className="mt-3 divide-y divide-white/10">
        {section.rows.map(([label, value, note]) => (
          <div key={label} className="grid gap-2 py-4 sm:grid-cols-[1fr_1fr_2fr]">
            <dt>{label}</dt>
            <dd className="font-semibold text-accent-cyan">{value}</dd>
            <dd className="text-slate-300">{note}</dd>
          </div>
        ))}
      </dl>
    </figure>
  );
}

export default async function GuidePage({ params }) {
  const guide = await getGuide(params);
  const items = [
    { label: 'Home', href: '/' },
    { label: 'Resources', href: resourcesPath },
    { label: guide.category, href: guidePath(guide) },
  ];

  return (
    <main className="bg-hero-glow text-slate-100">
      {getBreadcrumbSchema(items.map(({ label, href }) => ({ name: label, url: absoluteUrl(href) })))}
      <JsonLd data={{
        '@context': 'https://schema.org',
        '@type': 'Article',
        headline: guide.title,
        description: guide.description,
        dateModified: guide.updated,
        author: { '@type': 'Person', name: 'William Purnell', url: absoluteUrl('/about') },
        url: absoluteUrl(guidePath(guide)),
        image: absoluteUrl(guide.image),
      }} />
      <article className="mx-auto max-w-7xl px-5 pb-20 pt-8 sm:px-8">
        <Breadcrumbs items={items} />
        <div className="my-12 grid items-center gap-10 lg:grid-cols-2">
          <div>
            <h1 className="text-4xl font-semibold tracking-tight text-white sm:text-5xl">{guide.title}</h1>
            <p className="mt-6 text-lg leading-8 text-slate-200">{guide.intro}</p>
            <p className="mt-6 text-sm leading-6 text-slate-300">
              By <Link className="underline" href="/about">William Purnell</Link> · Updated <time dateTime={guide.updated}>{guideDate(guide)}</time>
            </p>
          </div>
          <Image
            src={guide.image}
            alt={guide.imageAlt}
            width={1200}
            height={630}
            sizes="(min-width: 1280px) 588px, (min-width: 1024px) 46vw, 95vw"
            className="w-full border border-white/15"
            loading="eager"
          />
        </div>
        <div className="grid gap-10 border-t border-white/15 pt-10 lg:grid-cols-[1fr_2fr]">
          <nav aria-label="In this guide">
            <h2 className="text-kicker">In this guide</h2>
            <ol className="mt-5 list-decimal space-y-4 pl-5 text-slate-300 marker:text-accent-amber">
              {guide.sections.map(({ id, heading }) => (
                <li key={id}><a className="underline underline-offset-4 hover:text-white" href={'#' + id}>{heading}</a></li>
              ))}
            </ol>
          </nav>
          <div className="min-w-0 max-w-3xl">
            <p className="border-l-2 border-accent-amber pl-5 text-lg leading-8">{guide.example}</p>
            {guide.sections.map((section) => (
              <section key={section.id} id={section.id} className="mt-12 scroll-mt-28">
                <h2 className="text-3xl font-semibold tracking-tight">{section.heading}</h2>
                {section.paragraphs.map((text) => (
                  <p key={text} className="mt-5 text-lg leading-8 text-slate-300">{text}</p>
                ))}
                {section.rows && <Example section={section} />}
                {section.download && (
                  <a className="mt-6 inline-block text-accent-cyan underline" href="/resources/drawing-search-log.csv" download>Download the blank search log (CSV)</a>
                )}
              </section>
            ))}
            <aside className="mt-12 flex flex-col items-start gap-6 border-y border-white/15 py-9">
              <h2 className="text-2xl font-semibold">Test the idea on a drawing archive</h2>
              <Link className="text-accent-cyan underline" href={drawingService + '#' + guide.anchor}>{guide.action}</Link>
              <Link className="btn-primary" href={bookingPath('detail')}>Book a drawing search call</Link>
            </aside>
            <h2 className="mt-10 text-kicker">More guides</h2>
            {guides.filter((item) => item.slug !== guide.slug).map((item) => (
              <Link key={item.slug} className="mt-4 block text-xl underline" href={guidePath(item)}>{item.title}</Link>
            ))}
          </div>
        </div>
      </article>
    </main>
  );
}
