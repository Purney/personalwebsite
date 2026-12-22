function safe(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

export const overviewStyles = `
.portal main,.portal header{max-width:70rem;margin:auto;padding:1.25rem clamp(1rem,4vw,3rem)}
.portal header{display:flex;align-items:center;justify-content:space-between;gap:1rem;border-bottom:1px solid var(--line);flex-wrap:wrap}
.portal button{background:transparent;border:1px solid #617592;color:var(--paper);padding:.5rem 1rem}
.portal .identity h2{font-size:clamp(2rem,5vw,3.2rem);margin:.5rem 0}
.identity p{margin:.4rem 0}
.identity small{color:#b5dfd8}
.portal-jump{display:flex;flex-wrap:wrap;gap:.5rem;margin:1.5rem 0}
.portal-jump a{display:flex;align-items:center;padding:.6rem .85rem;min-height:44px;background:#17283f;color:#e0ebff;border-radius:.5rem;text-decoration:none}
.portal-jump a:hover{background:#254162}
.project-view{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:1rem;margin:1.6rem 0}
.project-view section{min-width:0;border:1px solid var(--line);background:var(--panel);padding:1.4rem;overflow-wrap:anywhere;margin:0}
.project-view h2{font-size:1.25rem;margin:0 0 .4rem}
.project-view ul{list-style:none;padding:0;margin:0}
.project-view li{border-top:1px solid #304058;padding:.85rem 0;color:#e2e8f0;display:flex;gap:.8rem}
.project-view li:before{content:"";flex:none;width:.5rem;height:.5rem;border-radius:50%;margin-top:.55rem;background:#72d7bd}
.project-view li:last-child{padding-bottom:0}
.project-view p{color:#becbe0;margin:.3rem 0 1rem}
.project-view .empty{margin:0;padding-top:.8rem;border-top:1px solid #293852}
.project-view section:first-child{border-top:3px solid var(--accent)}
.project-view section:only-child{grid-column:1/-1}
@media(max-width:44rem){.project-view{grid-template-columns:1fr}}
`;

function section(id, title, rows, hint, empty) {
  const items = rows.map((item) => `<li>${safe(item.title)}</li>`).join('');
  const body = items ? `<p>${hint}</p><ul>${items}</ul>` : `<p class="empty">${empty}</p>`;

  return {
    count: rows.length,
    link: `<a href="#${id}">${title}</a>`,
    panel: `<section id="${id}" tabindex="-1"><h2>${title}</h2>${body}</section>`,
  };
}

export function portalOverview(data, hideEmpty = false) {
  const documents = section('documents', 'Shared documents', data.documents,
    'Reference list only. Open files in your restricted project folder.', 'No documents have been shared yet.');
  const panels = data.documentsOnly ? [documents] : [
    ...(data.meetings?.length ? [section('meetings', 'Upcoming meetings', data.meetings.map(({ title, at }) => ({
      title: title + ' · ' + new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Europe/London', dateStyle: 'medium', timeStyle: 'short',
      }).format(at) + ' UK',
    })), 'Use the calendar invitation to join.', '')] : []),
    section('inputs', 'Onboarding checklist', data.inputs, 'Prepare these items for your project contact.', 'Nothing to prepare right now.'),
    section('milestones', 'Project milestones', data.milestones, 'Updates on the main stages of delivery.', 'No milestones have been published yet.'),
    documents,
    section('tickets', 'Support history', data.tickets, 'Requests and updates for this project.', 'No support requests yet.'),
  ].filter((panel) => !hideEmpty || panel.count);

  const navigation = data.documentsOnly ? '<p>Service has ended. Only document references are available.</p>'
    : panels.length < 2 ? '' : `<nav class="portal-jump" aria-label="Project sections">${panels.map((item) => item.link).join('')}</nav>`;

  return navigation + `<div class="project-view">${panels.map((item) => item.panel).join('')}</div>`;
}
