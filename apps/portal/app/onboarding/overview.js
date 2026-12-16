function safe(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

export function portalOverview(data) {
  const list = (title, rows) => `<h2>${title}</h2><ul>${rows.map((item) => `<li>${safe(item.title)}</li>`).join('')}</ul>`;
  const documents = list('Shared documents', data.documents);
  return data.documentsOnly ? documents : list('Onboarding checklist', data.inputs) +
    list('Project milestones', data.milestones) + list('Support history', data.tickets) + documents;
}
