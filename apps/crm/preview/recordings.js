// Only the categorical inputs and validated choices from the synthetic run.
export const recordings = [
  {
    id: 'demo-detail',
    model: 'gpt-6-luna',
    date: '2026-12-15',
    input: {
      need: 'drawings',
      evidence: ['pain'],
      questions: ['workflow', 'identity', 'value', 'measurement'],
    },
    result: {
      offer: 'detail',
      confidence: 'Medium',
      evidence: ['pain'],
      first: 'identity',
    },
  },
  {
    id: 'demo-audit',
    model: 'gpt-6-luna',
    date: '2026-12-15',
    input: {
      need: 'priorities',
      evidence: ['pain'],
      questions: ['workflow', 'identity', 'authority', 'measurement'],
    },
    result: {
      offer: 'audit',
      confidence: 'Medium',
      evidence: ['pain'],
      first: 'identity',
    },
  },
  {
    id: 'demo-general',
    model: 'gpt-6-luna',
    date: '2026-12-15',
    input: {
      need: 'rekeying',
      evidence: ['pain'],
      questions: ['workflow', 'identity', 'measurement'],
    },
    result: {
      offer: 'general',
      confidence: 'Medium',
      evidence: ['pain'],
      first: 'workflow',
    },
  },
];
