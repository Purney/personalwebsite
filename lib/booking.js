import config from '@/config';

export const nativeBooking = process.env.NEXT_PUBLIC_NATIVE_BOOKING === 'true';

export const auditService = 'Architecture AI & Automation Audit';
export const detailService = 'Technical Detail Search for Architecture Practices';

function calendlyUrl(value) {
  if (!value || !/^https:\/\/calendly\.com\/[\w-]+\/[\w-]+\/?$/.test(value)) {
    return null;
  }

  return value.replace(/\/$/, '');
}

const detail = calendlyUrl(
  process.env.NEXT_PUBLIC_TECHNICAL_DETAIL_BOOKING_URL ||
    'https://calendly.com/hello-william-purnell/initial-call',
);
const general = calendlyUrl(process.env.NEXT_PUBLIC_BOOKING_URL);
const audit = calendlyUrl(process.env.NEXT_PUBLIC_ARCHITECTURE_AUDIT_BOOKING_URL);

export const appointments = {
  general: {
    title: 'Automation discovery call',
    url: general === detail ? null : general,
  },
  audit: {
    title: 'Architecture AI and automation consultation',
    service: auditService,
    url: audit === detail || audit === general ? null : audit,
  },
  detail: {
    title: 'Technical Detail Search discovery call',
    service: detailService,
    url: detail,
  },
};

export function bookingPath(kind) {
  return '/book/' + kind;
}

export function bookingUrlFor(kind) {
  return (process.env.BOOKING_SITE_URL || config.siteUrl) + bookingPath(kind);
}

export function appointmentKind(service, offers) {
  if (service === detailService) {
    return 'detail';
  }

  if (service === auditService || offers.some((offer) => offer.name === service)) {
    return 'audit';
  }

  return 'general';
}
