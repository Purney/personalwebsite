import { architectureAuditBasePath, architectureAuditOffers } from '@/data/architectureAuditOffers';
import { drawingService, guidePath, guides, resourcesPath } from '@/data/guides';
import { Data as projects } from '@/data/projectsData';
import { Data as services } from '@/data/servicesData';
import { siteUrl } from '@/lib/seo';

function route(path, priority, changeFrequency = 'weekly') {
  return { url: siteUrl + path, priority, changeFrequency };
}

export default function sitemap() {
  return [
    route('', 1, 'daily'),
    route('/about', 0.8),
    route('/services', 0.8),
    route('/projects', 0.8),
    route('/contact', 0.6),
    route('/privacy', 0.3, 'yearly'),
    route('/termsandconditions', 0.3, 'yearly'),
    route('/industries/architecture', 0.9),
    route(architectureAuditBasePath, 0.8),
    route(drawingService, 0.8),
    route(resourcesPath, 0.8),
    ...guides.map((guide) => ({
      ...route(guidePath(guide), 0.7),
      lastModified: new Date(guide.updated),
    })),
    ...projects.map((project) => ({
      ...route('/projects/' + project.id, 0.7),
      lastModified: new Date(project.dateUpdated ?? project.dateCreated),
    })),
    ...services.map((service) => ({
      ...route('/services/' + service.slug, 0.8),
      lastModified: new Date(service.dateUpdated),
    })),
    ...architectureAuditOffers.map((offer) => route(architectureAuditBasePath + '/' + offer.slug, 0.8)),
  ];
}
