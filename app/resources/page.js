import Image from 'next/image';
import Link from 'next/link';
import { FiArrowRight } from 'react-icons/fi';
import Breadcrumbs from '@/components/Breadcrumbs';
import JsonLd from '@/components/JsonLd';
import { guideDate, guidePath, guides, resourcesPath } from '@/data/guides';
import { absoluteUrl, getBreadcrumbSchema, getSEOTags } from '@/lib/seo';

export const metadata = getSEOTags({
  title: 'Drawing Archive Guides for UK Architects | William Purnell',
  description: 'Practical guides for UK architecture teams on locating old technical drawings, checking references and measuring time spent searching project folders.',
  canonicalUrlRelative: resourcesPath,
  openGraph: { image: guides[0].image },
});

export default function Resources() {
  return (
    <main className="bg-hero-glow text-slate-100">
      {getBreadcrumbSchema([
        { name: 'Home', url: absoluteUrl('/') },
        { name: 'Resources', url: absoluteUrl(resourcesPath) },
      ])}
      <JsonLd data={{
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: 'Drawing archive guides',
        url: absoluteUrl(resourcesPath),
        hasPart: guides.map((guide) => ({
          '@type': 'Article',
          headline: guide.title,
          url: absoluteUrl(guidePath(guide)),
        })),
      }} />
      <div className="mx-auto max-w-7xl px-5 pb-20 pt-8 sm:px-8">
        <Breadcrumbs items={[{ label: 'Home', href: '/' }, { label: 'Resources', href: resourcesPath }]} />
        <p className="mt-12 text-kicker">Resources for architecture practices</p>
        <h1 className="mt-4 text-4xl font-semibold tracking-tight text-white sm:text-6xl">Drawing archive guides</h1>
        <p className="mt-5 max-w-2xl text-lg leading-8 text-slate-300">Find a detail from a past project or measure how long your team spends looking. Each guide includes a worked example you can try with your own process.</p>
        <div className="mt-12 grid gap-10 md:grid-cols-2">
          {guides.map((guide) => (
            <article key={guide.slug}>
              <Link className="group block" href={guidePath(guide)}>
                <Image
                  src={guide.image}
                  alt={guide.imageAlt}
                  width={1200}
                  height={630}
                  sizes="(min-width: 1280px) 588px, (min-width: 768px) 46vw, 95vw"
                  className="w-full border border-white/15 group-hover:border-accent-cyan"
                />
                <p className="mt-6 text-kicker">{guide.category}</p>
                <h2 className="mt-3 text-2xl font-semibold leading-tight text-white group-hover:text-accent-cyan sm:text-3xl">{guide.title}</h2>
                <span className="mt-4 flex items-center gap-3 text-accent-cyan">Read guide <FiArrowRight aria-hidden="true" /></span>
              </Link>
              <p className="mt-3 text-sm text-slate-300">William Purnell · Updated <time dateTime={guide.updated}>{guideDate(guide)}</time></p>
            </article>
          ))}
        </div>
        <Link className="mt-14 inline-block underline" href="/industries/architecture">Explore services for architecture practices</Link>
      </div>
    </main>
  );
}
