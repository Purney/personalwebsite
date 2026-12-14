export const measurementId = 'G-8KKTX6PF0E';
export const preferenceKey = 'analytics-choice-v1';

const entryKey = 'drawing-search-entry';
const campaigns = ['drawing-demo', 'drawing-guide', 'drawing-calculator'];
const landingPages = [
  '/',
  '/industries/architecture',
  '/services/technical-detail-search',
  '/resources',
  '/resources/find-old-technical-drawings',
  '/resources/cost-of-finding-drawings',
];

export function rememberEntry() {
  try {
    const campaign = new URLSearchParams(location.search).get('utm_campaign');

    if (campaigns.includes(campaign) || !sessionStorage.getItem(entryKey)) {
      const path = location.pathname;
      const landing = landingPages.includes(path) ? path : 'other';

      sessionStorage.setItem(entryKey, JSON.stringify({
        entry_page: landing,
        entry_campaign: campaigns.includes(campaign) ? campaign : 'other',
      }));
    }
  } catch {
    // Storage is optional.
  }
}

export function clearEntry() {
  try {
    sessionStorage.removeItem(entryKey);
  } catch {
    // Storage is optional.
  }
}

export function track(event, service) {
  if (window.analyticsAllowed) {
    try {
      const params = { service };

      if (service === 'detail') {
        try {
          const entry = JSON.parse(sessionStorage.getItem(entryKey));

          if (landingPages.includes(entry?.entry_page)) {
            params.entry_page = entry.entry_page;
          }

          if (campaigns.includes(entry?.entry_campaign)) {
            params.entry_campaign = entry.entry_campaign;
          }
        } catch {
          // The event still works without optional attribution.
        }
      }

      window.gtag?.('event', event, params);
    } catch {
      // Analytics must never turn a successful enquiry into a retry.
    }
  }
}
