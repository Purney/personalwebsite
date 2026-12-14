export const measurementId = 'G-8KKTX6PF0E';
export const preferenceKey = 'analytics-choice-v1';

export function track(event, service) {
  if (window.analyticsAllowed) {
    try {
      window.gtag?.('event', event, { service });
    } catch {
      // Analytics must never turn a successful enquiry into a retry.
    }
  }
}
