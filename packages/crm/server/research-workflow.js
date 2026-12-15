import { research } from './research.js';
import { sourceEvidence } from './research-sources.js';
import { openAiDraft } from './research-ai.js';

// Input sources are owner-reviewed records, never fields from the public booking request.
export function researchWorkflow({ registry, ai, propose = openAiDraft(ai) }) {
  return async ({ lead, sources, answers = {} }) => {
    const { candidates, profile, references, websiteOnly } = await sourceEvidence(lead, sources, registry);
    let signal;
    const local = research(lead, candidates, answers, (input) => {
      signal = input;
      return null;
    });

    let brief = local;

    if (signal) {
      const suggested = await propose({ ...signal, questions: [...local.topics] });

      if (suggested && local.topics.includes(suggested.first)) {
        const { first, ...fit } = suggested;
        const checked = research(lead, candidates, answers, () => fit);

        if (checked.recommendation.accepted) {
          const index = checked.topics.indexOf(first);
          checked.questions.unshift(...checked.questions.splice(index, 1));
          checked.topics.unshift(...checked.topics.splice(index, 1));
          brief = checked;
        }
      }
    }

    if (profile && (brief.company || websiteOnly)) {
      if (brief.facts.role && brief.facts.role.toLowerCase() !== profile.role.toLowerCase()) {
        brief.questions.unshift('The reported role differs from the public profile. What is your role on this project?');
        brief.topics.unshift('role');
      } else if (!brief.facts.role) {
        brief.facts.role = profile.role;
        brief.roleSource = profile.source;
      }
    }

    return { ...brief, references, profile, websiteOnly: Boolean(websiteOnly) };
  };
}
