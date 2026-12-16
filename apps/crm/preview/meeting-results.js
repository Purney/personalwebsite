import { excerptKey, reviewExcerpts } from '../../../packages/crm/server/meeting-review.js';

// Verified 16 December 2026. Only classifications are retained, in source order.
const samples = {
  '3a6fd9e59ad6130afa7469d64d02959cf357ae087333754061549873dc4e3661':
    ['Pain', 'Requirement', 'Budget', 'Stakeholders', 'Commitment', 'Deadline', 'Follow-up'],
  e87946bb5f1d03e69b2138af7d038e7be73a00c752048b45efdb5d21db10a979:
    ['Pain', 'Requirement', 'Budget', 'Stakeholders', 'Won'],
};

export function savedReview(call) {
  const labels = samples[excerptKey(call)];
  return labels ? reviewExcerpts(call, { facts: labels.map((label, line) => ({ line, label })) }) : null;
}
