import { databaseWarnings } from '../../../packages/crm/server/database-review.js';
import { boundedText } from '../../../packages/crm/server/recording-review.js';
import { verifyOwner } from './verify-owner.js';
import { createAuth } from '../../../packages/crm/server/auth.js';
import { databaseFor } from '../../../packages/crm/server/setup.js';
import { workspace, changeInbox } from '../../../packages/crm/server/inbox.js';
import { classifyProspect, retentionReview } from '../../../packages/crm/server/prospect-retention.js';
import { dashboard, ownerPage } from './dashboard.js';
import { paymentEvidence } from './pipeline.js';
import { screen } from './screen.js';

const origin = 'https://www.william-purnell.com';
const home = origin + '/crm';
const privateHeaders = { 'Cache-Control': 'private, no-store' };
const signInHelp = {
  challenge: 'This sign-in expired or was replaced. Start again here in one tab with cookies enabled.',
  exchange: 'Google could not complete the sign-in exchange. Start a new sign-in here. Do not reload an old callback.',
  account: 'Choose the registered Google Workspace owner account.',
  signals: 'Google did not provide the required verification details. Check the Google client’s session age and authentication method settings.',
  age: 'The Google sign-in response expired or its timing could not be verified. Start again in this tab.',
  mfa: 'Google recognised your account. Choose Set up first passkey to use Windows Hello with approval from your trusted desktop.',
};

let records;

export function recordDatabase() {
  if (!records) {
    records = databaseFor('records', process.env).db;
  }

  return records;
}

function back(headers = new Headers(privateHeaders)) {
  headers.set('Location', home);

  return new Response(null, { status: 303, headers });
}

export function ownerRoutes(auth, connect, mailReady = false, rehearsal = false, board = null) {
  return async function handle(request) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/^\/crm(?=\/|$)/, '') || '/';
    const post = request.method === 'POST';

    // The public rewrite changes the upstream host. Never trust a forwarded
    // host for the redirect URI, session audience, or same-origin checks.
    if (![origin, 'https://william-purnell-crm.vercel.app'].includes(url.origin) ||
        (post && request.headers.get('origin') !== origin)) {
      return new Response(null, { status: 403, headers: privateHeaders });
    }

    const canonical = new Request(home + (path === '/' ? '' : path) + url.search, {
      headers: request.headers, method: request.method,
    });

    if (path === '/auth/start' && post) {
      if (url.searchParams.get('setup') === 'desktop') {
        return auth.start(canonical, undefined, 'desktop-setup');
      }

      if (!url.searchParams.has('reauth') && await auth.resolveOwner(canonical)) {
        return back();
      }

      return auth.start(canonical);
    }

    if (path === '/auth/callback' && request.method === 'GET') {
      const result = await auth.finish(canonical);

      if (result.status === 403) {
        const reason = result.headers.get('X-CRM-Signin');
        const hint = Object.hasOwn(signInHelp, reason) ? reason : 'account';
        const headers = new Headers(privateHeaders);
        headers.set('Location', home + '?signin=' + hint);
        headers.set('Referrer-Policy', 'no-referrer');

        for (const value of result.headers.getSetCookie()) {
          headers.append('Set-Cookie', value);
        }

        return new Response(null, { status: 303, headers });
      }

      return result;
    }

    if (path === '/auth/logout' && post) {
      const result = await auth.logout(canonical);

      return result.ok ? back(new Headers(result.headers)) : result;
    }

    if (path !== '/' || (!post && request.method !== 'GET')) {
      return new Response(null, { status: 404, headers: privateHeaders });
    }

    if (auth.keys && url.searchParams.has('security')) {
      const mode = url.searchParams.get('security');

      if (mode === 'signin' && post && url.searchParams.getAll('security').length === 1) {
        return auth.keys.direct(canonical);
      }

      if (mode === 'confirm' && post && url.searchParams.getAll('security').length === 1 &&
          url.searchParams.getAll('next').length === 1 && url.searchParams.get('next') && await auth.resolveOwner(canonical)) {
        const challenge = await auth.keys.begin(canonical, null, url.searchParams.get('next'));
        return challenge || screen('crm', 403, 'Register an owner passkey or sign in with fresh Google two-step verification.', 'start?reauth=1');
      }

      if (!['verify', 'manage', 'setup'].includes(mode) || url.searchParams.getAll('security').length !== 1) {
        return new Response(null, { status: 400, headers: privateHeaders });
      }

      if (post) {
        return auth.keys.submit(canonical, mode, request.body);
      }

      const state = await auth.keys.view(canonical, mode);

      if (!state) {
        if (mode === 'manage' && await auth.resolveOwner(canonical) && await auth.keys.registered()) {
          return screen('crm', 200, 'Confirm with a registered passkey to manage your devices. For recovery use fresh Google two-step verification.', 'start?reauth=1', null,
            '<form method="post" action="/crm?security=confirm&amp;next=security%3Dmanage"><button>Verify with owner passkey</button></form>');
        }

        if (mode === 'setup') {
          return screen('crm', 200, 'This setup request expired. <a href="/crm">Restart first passkey setup</a>.');
        }

        const reason = mode === 'verify' ? signInHelp.challenge :
          'To add or remove an owner passkey, sign in with Google using your password and a second step within the last five minutes. Use a new browser profile if Google skips the second step.';
        return screen('crm', 200, reason, 'start?reauth=1');
      }

      const { ownerKeyPage } = await import('./owner-key.js');
      return ownerKeyPage(state);
    }

    const actor = await auth.resolveOwner(canonical);

    if (!actor) {
      const hint = url.searchParams.get('signin');
      const message = Object.hasOwn(signInHelp, hint)
        ? signInHelp[hint]
        : 'Use Windows Hello, or choose another device and scan the QR code with your iPhone.';

      if (auth.keys?.direct && !post) {
        const { ownerKeyPage } = await import('./owner-key.js');
        return ownerKeyPage({ mode: 'direct', message });
      }

      return screen('crm', post ? 403 : 200, message, 'start');
    }

    const recent = async () => Boolean(auth.recentOwner && await auth.recentOwner(canonical) === actor);

    if (['brief', 'recordings', 'quote', 'project', 'report', 'clients'].some((name) => url.searchParams.has(name))) {
      const query = new URLSearchParams(url.searchParams);

      if (query.getAll('host').length === 1 && query.get('host') === 'www.william-purnell.com') {
        query.delete('host');
      }

      if (rehearsal || query.size !== 1) {
        return new Response(null, { status: 404, headers: privateHeaders });
      }

      if (query.has('clients')) {
        const { clientDirectory } = await import('./directory.js');
        return clientDirectory(request, query.get('clients'), connect(), actor);
      }

      if (query.has('report')) {
        const invoice = /^invoice-([a-f0-9]{64})$/.exec(query.get('report'));

        if (invoice && !post) {
          const { invoicePage } = await import('./reports/bacs.js');

          if (!await recent()) {
            return ownerPage(verifyOwner('report=' + invoice[0], 'view the full invoice'), '', 'Verify billing access');
          }

          return invoicePage(connect(), invoice[1], actor);
        }

        const payments = /^payments(?:-([a-f0-9]{32}))?$/.exec(query.get('report'));

        if (payments) {
          const { paymentPage } = await import('./reports/payments.js');
          return paymentPage(request, connect(), actor, payments[1], await recent());
        }

        if (query.get('report') === 'templates') {
          const { templatePage } = await import('./quote.js');
          return templatePage(request, connect(), actor);
        }

        if (query.get('report') === 'stripe-sandbox') {
          const { stripeReview } = await import('./reports/stripe.js');
          return stripeReview(request, connect(), actor);
        }

        const selected = /^overview(?:-(20\d\d-(?:0[1-9]|1[0-2])))?$/.exec(query.get('report'));

        if (post || !selected) {
          return new Response(null, { status: 404, headers: privateHeaders });
        }

        const { businessReport } = await import('./reports/live.js');
        return businessReport(connect(), Date.now(), selected[1]);
      }

      if (query.has('project')) {
        const { projectRoute } = await import('./client-project.js');
        return projectRoute(request, query.get('project'), connect(), actor, await recent());
      }

      if (query.has('quote')) {
        const { quoteRoute } = await import('./quote.js');
        return quoteRoute(request, query.get('quote'), connect(), actor, await recent());
      }

      if (query.has('recordings')) {
        const { recordingRoute } = await import('./recordings.js');
        return recordingRoute(request, query.get('recordings'), connect(), actor);
      }

      const { briefRoute } = await import('./live-brief.js');
      return briefRoute(request, query.get('brief'), connect(), actor);
    }

    if (['research', 'pipeline', 'work', 'meeting'].some((key) => url.searchParams.has(key))) {
      // Next's host-matched rewrite can append the captured hostname to the query.
      // It is routing metadata only. The request origin and owner were checked above.
      const queries = new URLSearchParams(url.searchParams);

      if (queries.getAll('host').length === 1 && queries.get('host') === 'www.william-purnell.com') {
        queries.delete('host');
      }

      if (rehearsal && board && queries.size === 1 && queries.has('work')) {
        const { reviewWorkspace } = await import('./review-workspace.js');
        return reviewWorkspace(request, queries.get('work'), board);
      }

      if (!rehearsal || post || queries.size !== 1) {
        return new Response(null, { status: 404, headers: privateHeaders });
      }

      if (queries.has('meeting')) {
        const { sampleWorkspace } = await import('./review-workspace.js');
        return sampleWorkspace(queries.get('meeting'));
      }

      if (queries.has('pipeline')) {
        const { pipelineExamples } = await import('../preview/pipeline.js');
        const { pipelineView, pipelineStyles } = await import('./pipeline/view.js');
        const content = pipelineView(pipelineExamples(), queries.get('pipeline'));

        return content ? ownerPage(content, pipelineStyles) : new Response(null, { status: 404, headers: privateHeaders });
      }

      const { researchPage } = await import('./research.js');

      return researchPage(url.searchParams.get('research'));
    }

    const db = connect();

    if (!post) {
      const data = await workspace(db);

      if (auth.keys?.registered) {
        data.ownerPasskey = await auth.keys.registered();
        data.canRegister = !data.ownerPasskey && await recent();
      }

      if (!rehearsal && db.databaseName === 'crm_records_production') {
        data.databaseWarnings = await databaseWarnings(db);
      }

      const retention = rehearsal ? null : await retentionReview(db);

      const report = rehearsal ? null : await paymentEvidence(db, data.opportunities);
      return dashboard({ ...data, report, retention, mailReady: mailReady && !rehearsal, rehearsal, editable: rehearsal && Boolean(board) });
    }

    if (request.headers.get('content-type') !== 'application/x-www-form-urlencoded' ||
        !/^\d{1,3}$/.test(request.headers.get('content-length') || '')) {
      return new Response(null, { status: 400, headers: privateHeaders });
    }

    const body = await boundedText(request.body, 999).catch(() => null);

    if (body === null) {
      return new Response(null, { status: 400, headers: privateHeaders });
    }

    const fields = new URLSearchParams(body);
    const [[action, value] = []] = fields;

    if (action === 'retention' && fields.size === 1 && !rehearsal) {
      if (!await classifyProspect(db, actor, value)) {
        return new Response('Refresh the dashboard and check the latest activity.', { status: 409, headers: privateHeaders });
      }

      const headers = new Headers(privateHeaders);
      headers.set('Location', home + '#retention');
      return new Response(null, { status: 303, headers });
    }

    if (fields.size !== 1 || (action === 'email' && (!mailReady || rehearsal)) ||
        !await changeInbox(db, actor, action, value)) {
      return new Response(null, { status: 400, headers: privateHeaders });
    }

    return back();
  };
}

export function ownerWorkspace(config) {
  const ownerSubject = process.env.CRM_OIDC_OWNER_SUBJECT;

  if (!/^[a-f0-9]{64}$/.test(ownerSubject) || process.env.CRM_AUTH_URI === process.env.CRM_RECORDS_URI) {
    throw new Error('Missing owner binding or separate CRM credentials');
  }

  const auth = createAuth({
    app: 'crm', config, origin, ownerSubject, ownerAcr: 'google-mfa',
    db: databaseFor('crm', process.env).db,
  });

  const mailReady = process.env.VERCEL_ENV === 'production' &&
    Boolean(process.env.CRM_MAILGUN_KEY && process.env.CRON_SECRET?.length >= 32);

  const board = process.env.CRM_REHEARSAL_EDIT === 'true'
    ? async () => (await import('./review-workspace.js')).connectBoard() : null;

  return ownerRoutes(auth, recordDatabase, mailReady, process.env.CRM_RESEARCH_DEMO === 'true', board);
}
