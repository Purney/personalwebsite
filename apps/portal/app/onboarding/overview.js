function safe(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

export const overviewStyles = `
.project-view{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:1rem;margin:1.6rem 0}
.project-view section{border:1px solid #293852;border-radius:.7rem;background:#101829;padding:1.25rem;overflow-wrap:anywhere}
.project-view h2{font-size:1.25rem;margin:0 0 .4rem}
.project-view ul{list-style:none;padding:0;margin:0}
.project-view li{border-top:1px solid #293852;padding:.8rem 0;color:#e2e8f0}
.project-view li:last-child{padding-bottom:0}
.project-view p{color:#becbe0;margin:.3rem 0 1rem}
.project-view .empty{margin:0;padding-top:.8rem;border-top:1px solid #293852}
.project-view section:first-child{border-top:3px solid #ffbf00}
.project-view section:only-child{grid-column:1/-1}
@media(max-width:44rem){.project-view{grid-template-columns:1fr}}
`;

function section(title, rows, hint, empty) {
  const items = rows.map((item) => `<li>${safe(item.title)}</li>`).join('');
  const body = items ? `<p>${hint}</p><ul>${items}</ul>` : `<p class="empty">${empty}</p>`;

  return `<section><h2>${title}</h2>${body}</section>`;
}

export function portalOverview(data) {
  const documents = section('Shared documents', data.documents,
    'Documents shared with your team.', 'No documents have been shared yet.');
  const panels = data.documentsOnly ? [documents] : [
    section('Onboarding checklist', data.inputs, 'What we need from your team.', 'Nothing to prepare right now.'),
    section('Project milestones', data.milestones, 'Key stages of your project.', 'No milestones have been published yet.'),
    documents,
    section('Support history', data.tickets, 'Requests and updates for this project.', 'No support requests yet.'),
  ];

  return `<div class="project-view">${panels.join('')}</div>`;
}
