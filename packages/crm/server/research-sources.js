import { validDate } from './research.js';

const registry = 'https://api.company-information.service.gov.uk/company/';

function reviewed(item, today) {
  return item?.approved === true && validDate(item.checked) && item.checked <= today;
}

function publicReference(value) {
  if (typeof value !== 'string' || value.length > 350 || !URL.canParse(value)) {
    return null;
  }

  const url = new URL(value);

  if (url.protocol !== 'https:' || url.username || url.password || url.port || !url.hostname.includes('.')) {
    return null;
  }

  return url.origin + url.pathname;
}

function normal(value) {
  return typeof value === 'string' ? value.trim().toLowerCase().replace(/\s+/g, ' ') : '';
}

// Websites and professional profiles are reviewed evidence, never URLs for the server to fetch.
export async function sourceEvidence(lead, sources, { apiKey, request = fetch, clock = Date.now } = {}) {
  const today = new Date(clock()).toISOString().slice(0, 10);
  const site = sources?.site;
  const website = publicReference(site?.url);
  const number = normal(site?.number).toUpperCase();
  const domain = normal(lead.domain).replace(/^www\./, '');
  const unknown = { candidates: [], profile: null, references: [] };

  if (!reviewed(site, today) || !website || !domain ||
      new URL(website).hostname.replace(/^www\./, '') !== domain ||
      (number && !/^[A-Z0-9]{8}$/.test(number)) ||
      (lead.number && number && normal(lead.number) !== normal(number))) {
    return unknown;
  }

  const references = [{ label: 'Company website', url: website, checked: site.checked }];
  const person = sources.profile;
  const url = publicReference(person?.url);
  const employer = normal(person?.domain).replace(/^www\./, '');
  const personNumber = normal(person?.number);
  const registeredNumber = normal(number || lead.number);
  const numberConflict = personNumber && registeredNumber && personNumber !== registeredNumber;
  const sameEmployer = employer ? employer === domain : personNumber && personNumber === normal(number);
  let profile = null;

  if (reviewed(person, today) && url && normal(person.name) && normal(person.name) === normal(lead.attendee) &&
      sameEmployer && !numberConflict && normal(person.role) && person.role.length <= 120) {
    profile = { role: person.role.trim(), checked: person.checked, source: url };
    references.push({ label: 'Public professional profile', url, checked: person.checked });
  }

  const websiteOnly = { candidates: [], profile, references, websiteOnly: true };

  if (!apiKey || !number) {
    return websiteOnly;
  }

  const base = registry + number;
  const link = 'https://find-and-update.company-information.service.gov.uk/company/' + number;

  async function read(path) {
    const response = await request(base + path, {
      signal: AbortSignal.timeout(5000), redirect: 'error',
      headers: { Authorization: 'Basic ' + Buffer.from(apiKey + ':').toString('base64'), Accept: 'application/json' },
    });

    if (!response.ok) {
      throw new Error('Registry unavailable');
    }

    return response.json();
  }

  let company;

  try {
    company = await read('');
  } catch {
    return websiteOnly;
  }

  if (company?.company_number !== number || company.company_status !== 'active' ||
      !normal(company.company_name) || normal(company.company_name) !== normal(site.legalName)) {
    return unknown;
  }

  references.push({ label: 'Companies House', url: link, checked: today });
  const candidate = {
    name: company.company_name, number, domain: lead.domain, checked: today,
    source: 'Companies House and reviewed website', filings: [],
  };
  const result = { candidates: [candidate], profile, references };

  try {
    const history = await read('/filing-history?category=accounts&items_per_page=10');
    const latest = history.items.filter((item) => item.category === 'accounts' &&
      validDate(item.date) && item.date <= today).sort((a, b) => b.date.localeCompare(a.date))[0];

    if (!latest || !/^[a-zA-Z0-9_-]{1,100}$/.test(latest.transaction_id)) {
      return result;
    }

    references.push({ label: 'Accounts filed ' + latest.date, url: link + '/filing-history', checked: today });
    const accounts = sources.accounts;
    const period = company.accounts?.last_accounts;

    // A filing entry proves only that accounts were filed. Require a reviewed figure from that document.
    if (reviewed(accounts, today) && accounts.transaction === latest.transaction_id &&
        accounts.checked >= latest.date && normal(accounts.number) === normal(number) &&
        accounts.from === period?.period_start_on && accounts.to === period?.period_end_on &&
        validDate(accounts.from) && validDate(accounts.to) && accounts.to <= latest.date) {
      candidate.filings.push({
        number, from: accounts.from, to: accounts.to, checked: accounts.checked,
        source: 'Reviewed accounts ' + latest.transaction_id, currency: accounts.currency, turnover: accounts.turnover,
      });
    }
  } catch {
    // The identity match remains usable when the accounts endpoint is unavailable.
  }

  return result;
}
