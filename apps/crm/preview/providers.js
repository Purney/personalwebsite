import { researchWorkflow } from '../../../packages/crm/server/research-workflow.js';
import { examples, simulatedDraft } from './examples.js';
import { recordings } from './recordings.js';

export function withSources(example) {
  const firm = example.candidates.find((candidate) => candidate.number === example.lead.number);

  if (!firm) {
    return example;
  }

  const { number, domain, name, checked } = firm;
  const review = { number, checked, approved: true };

  return {
    ...example,
    sources: {
      site: { ...review, legalName: name, url: 'https://' + domain + '/about' },
      profile: {
        ...review, domain, name: example.lead.attendee,
        role: examples.find((item) => item.id === example.id)?.answers.role ?? example.answers.role,
        url: 'https://profiles.example/' + example.id,
      },
      accounts: { ...review, ...firm.filings[0], transaction: 'example-' + number },
    },
  };
}

export async function registryFixture(url) {
  const number = new URL(url).pathname.split('/')[2];
  const firm = examples[0].candidates.find((item) => item.number === number);

  if (!firm) {
    return new Response(null, { status: 404 });
  }

  if (url.includes('/filing-history')) {
    return Response.json({ items: [
      { category: 'accounts', date: '2026-10-01', transaction_id: 'example-' + number },
    ] });
  }

  return Response.json({
    company_name: firm.name, company_number: number, company_status: 'active',
    accounts: { last_accounts: {
      period_start_on: firm.filings[0].from, period_end_on: firm.filings[0].to,
    } },
  });
}

export async function modelFixture(url, options) {
  const input = JSON.parse(JSON.parse(options.body).input);
  const first = input.questions.includes('authority') ? 'authority' : 'workflow';
  const text = JSON.stringify({ ...simulatedDraft(input), first });

  return Response.json({
    status: 'completed', usage: { input_tokens: 500, output_tokens: 80 },
    output: [{ type: 'message', content: [{ type: 'output_text', text }] }],
  });
}

export function syntheticWorkflow(now) {
  const clock = () => now;

  return async (meeting) => {
    const recording = recordings.find((entry) => entry.id === meeting.id);
    const build = researchWorkflow({
      registry: { clock },
      propose: (input) => {
        if (!recording || JSON.stringify(input) !== JSON.stringify(recording.input)) {
          return null;
        }

        return recording.result;
      },
    });
    const brief = await build(withSources(meeting));

    if (meeting.context) {
      const { capacity, prompts } = meeting.context.guest;
      brief.capacity = capacity;

      if (capacity) {
        brief.questions[brief.topics.indexOf('measurement')] = 'Does the target hold across 46 working weeks, including quieter periods?';
      }

      brief.questions.push(...prompts);
      brief.topics.push(...prompts.map(() => 'preparation'));
    }

    if (brief.recommendation.accepted) {
      brief.recording = { model: recording.model, date: recording.date };
    }

    return brief;
  };
}
