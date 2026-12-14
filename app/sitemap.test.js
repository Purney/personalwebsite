import { describe, expect, it } from 'vitest';
import { architectureAuditBasePath, architectureAuditOffers } from '@/data/architectureAuditOffers';
import { guides } from '@/data/guides';
import { Data as projects } from '@/data/projectsData';
import { Data as services } from '@/data/servicesData';
import { siteUrl } from '@/lib/seo';
import sitemap from './sitemap';

describe('sitemap', () => {
  it('contains every expected route exactly once and only uses dates from content', () => {
    const entries = sitemap();
    const byUrl = new Map(entries.map((entry) => [entry.url, entry]));
    const undated = [
      '', '/about', '/services', '/projects', '/contact', '/privacy', '/termsandconditions',
      '/industries/architecture', architectureAuditBasePath, '/services/technical-detail-search', '/resources',
      ...architectureAuditOffers.map(({ slug }) => architectureAuditBasePath + '/' + slug),
    ];
    const dated = [
      ...projects.map((item) => ['/projects/' + item.id, item.dateUpdated ?? item.dateCreated]),
      ...services.map((item) => ['/services/' + item.slug, item.dateUpdated]),
      ...guides.map((item) => ['/resources/' + item.slug, item.updated]),
    ];

    expect(entries).toHaveLength(undated.length + dated.length);
    expect(byUrl.size).toBe(entries.length);

    for (const path of undated) {
      expect(byUrl.has(siteUrl + path)).toBe(true);
      expect(byUrl.get(siteUrl + path)).not.toHaveProperty('lastModified');
    }

    for (const [path, date] of dated) {
      expect(byUrl.get(siteUrl + path).lastModified.toISOString()).toBe(new Date(date).toISOString());
    }
  });
});
