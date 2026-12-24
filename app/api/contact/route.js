import { architectureAuditOffers } from "@/data/architectureAuditOffers";
import { Data as services } from "@/data/servicesData";
import { sendEmail } from '@/lib/mailgun';
import { queueEnquiry, syncEnabled } from '@/lib/scheduling/crm-outbox';
import { escapeHtml } from '@/lib/email-html';
import { appointmentKind, appointments, auditService, bookingUrlFor, detailService, nativeBooking } from '@/lib/booking';

const fromEmail = "noreply@william-purnell.com";
const maxLengths = {
  name: 120,
  email: 254,
  service: 160,
  otherService: 160,
  message: 4000,
};
// Modest per-instance friction; serverless deployments do not share this map across instances.
const requestsByIp = new Map();
const rateLimitWindowMs = 15 * 60 * 1000;
const rateLimitMax = 5;
const maxRateLimitEntries = 1000;
const maxBodyBytes = 16 * 1024;
const serviceOptions = new Set([
  ...services.map((service) => service.title),
  auditService,
  detailService,
  ...architectureAuditOffers.map((offer) => offer.name),
  "Other",
]);

function jsonResponse(body, status) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' },
  });
}

function getClientIp(request) {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown"
  );
}

function isRateLimited(request) {
  const ip = getClientIp(request);
  const now = Date.now();
  const entry = requestsByIp.get(ip);

  if (!entry || now - entry.startedAt > rateLimitWindowMs) {
    if (requestsByIp.size >= maxRateLimitEntries) {
      for (const [storedIp, storedEntry] of requestsByIp) {
        if (now - storedEntry.startedAt > rateLimitWindowMs) {
          requestsByIp.delete(storedIp);
        }
      }
    }

    if (requestsByIp.size >= maxRateLimitEntries) {
      const oldestIp = requestsByIp.keys().next().value;
      requestsByIp.delete(oldestIp);
    }

    requestsByIp.set(ip, { count: 1, startedAt: now });
    return false;
  }

  entry.count += 1;
  return entry.count > rateLimitMax;
}

function asTrimmedString(value) {
  return typeof value === "string" ? value.trim() : "";
}

function sanitizeEmailHeader(value = "") {
  return String(value).replace(/[\r\n]+/g, " ").replace(/[^\S ]+/g, " ").trim();
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

async function verifyRecaptcha(token) {
  const secretKey = process.env.RECAPTCHA_SECRET_KEY;

  if (!secretKey || !token) {
    return false;
  }

  const response = await fetch("https://www.google.com/recaptcha/api/siteverify", {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(6000),
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      secret: secretKey,
      response: token,
    }),
  });

  if (!response.ok) {
    return false;
  }

  const result = await response.json();
  return Boolean(result.success);
}

export async function POST(request) {
  const contentType = request.headers.get("content-type") || "";
  if (
    contentType &&
    !/^application\/(?:json|[a-z0-9!#$&^_.+-]+\+json)(?:\s*;|$)/i.test(contentType)
  ) {
    return jsonResponse({ message: "Invalid request." }, 415);
  }

  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > maxBodyBytes) {
    return jsonResponse({ message: "Invalid request." }, 413);
  }

  if (isRateLimited(request)) {
    return jsonResponse({ message: "Unable to process this request right now." }, 429);
  }

  let body;

  try {
    const chunks = [];
    let size = 0;

    for await (const chunk of request.body) {
      size += chunk.byteLength;

      if (size > maxBodyBytes) {
        return jsonResponse({ message: 'Invalid request.' }, 413);
      }

      chunks.push(chunk);
    }

    body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return jsonResponse({ message: "Invalid request." }, 400);
  }

  let {
    name,
    email,
    service,
    otherService,
    message,
    recaptchaToken,
    website,
  } = body || {};

  name = asTrimmedString(name);
  email = asTrimmedString(email);
  service = asTrimmedString(service);
  otherService = asTrimmedString(otherService);
  message = asTrimmedString(message);
  recaptchaToken = asTrimmedString(recaptchaToken);
  website = asTrimmedString(website);

  if (website) {
    return jsonResponse({ message: "Success" }, 200);
  }

  if (
    !name ||
    !email ||
    !service ||
    !message ||
    name.length > maxLengths.name ||
    email.length > maxLengths.email ||
    service.length > maxLengths.service ||
    otherService.length > maxLengths.otherService ||
    message.length > maxLengths.message ||
    !isValidEmail(email) ||
    !serviceOptions.has(service)
  ) {
    return jsonResponse({ message: "Invalid request." }, 400);
  }

  const kind = appointmentKind(service, architectureAuditOffers);
  const bookingUrl = nativeBooking || appointments[kind].url ? bookingUrlFor(kind) : null;

  if (service === "Other") {
    service = otherService;
  }

  if (!service || service.length > maxLengths.service) {
    return jsonResponse({ message: "Invalid request." }, 400);
  }

  if (!process.env.NOTIFICATIONEMAIL) {
    return jsonResponse({ message: "Unable to send message right now." }, 500);
  }

  let captchaVerified;

  try {
    captchaVerified = await verifyRecaptcha(recaptchaToken);
  } catch {
    return jsonResponse({ message: 'Verification unavailable. Please try again.' }, 503);
  }

  if (!captchaVerified) {
    return jsonResponse({ message: "Unable to verify this request." }, 400);
  }

  const safeName = escapeHtml(name);
  const safeEmail = escapeHtml(email);
  const safeService = escapeHtml(service);
  const safeMessage = escapeHtml(message).replace(/\n/g, "<br />");
  const subjectService = sanitizeEmailHeader(service);
  const subjectName = sanitizeEmailHeader(name);
  const enquirySubject = `NEW ${subjectService} REQUEST from ${subjectName}`;
  const customerSubject = `Thanks for your enquiry about ${subjectService}`;

  const customerText = `Hi ${name}

Thanks for contacting me about ${service}.

${bookingUrl ? `You can book an initial call here: ${bookingUrl}` : 'I will follow up by email to arrange a time.'}

I'll use the call to understand your workflow, goals, and where automation could help.

Thanks,
William`;

  const customerHtml = `
  <html>
  <h1>Thanks for your enquiry, ${safeName}</h1>
  <p>Thanks for contacting me about ${safeService}.</p>
  <p>${bookingUrl ? `<a href="${bookingUrl}">Book your initial call</a>` : 'I will follow up by email to arrange a time.'}</p>
  <p>I&apos;ll use the call to understand your workflow, goals, and where automation could help.</p>
  <p>Thanks,<br />William</p>
  </html>
  `;

  const replyBodyContent = `Hi ${name}, thanks for contacting me about ${service}. I'd love to understand how I can best help. ${bookingUrl ? `Book a call here: ${bookingUrl}` : 'What time would work for a call?'}`;

  const notificationHtml = `
  <html>
  <h1>${escapeHtml(enquirySubject)}</h1>
  <h2>Service: ${safeService}</h2>
  <p><strong>Name:</strong> ${safeName}</p>
  <p><strong>Email:</strong> ${safeEmail}</p>
  <p><strong>Message:</strong></p>
  <p>${safeMessage}</p>
  <p><a href="mailto:${encodeURIComponent(email)}?subject=RE-${encodeURIComponent(service)}&body=${encodeURIComponent(replyBodyContent)}">Reply to ${safeEmail}</a></p>
  </html>
  `;

  const notificationText = `
  New enquiry

  Service: ${service}
  Name: ${name}
  Email: ${email}

  Message:
  ${message}
  `;

  try {
    await sendEmail(process.env.NOTIFICATIONEMAIL, enquirySubject, notificationText, notificationHtml, email);
  } catch {
    return jsonResponse({ message: 'Unable to send message right now.' }, 502);
  }

  try {
    await sendEmail(email, customerSubject, customerText, customerHtml, fromEmail);
  } catch {
    console.warn('Enquiry received but acknowledgement failed');
  }

  if (syncEnabled() && process.env.CRM_ENQUIRIES_ENABLED === 'true') {
    try {
      const { database } = await import('@/lib/scheduling/store');
      await queueEnquiry(await database(), { name, email, kind });
    } catch {
      console.error('CRM enquiry queue unavailable. Reconcile against the owner inbox.');
    }
  }

  return jsonResponse({ message: 'Success' }, 200);
}
