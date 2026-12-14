import { expect, it } from 'vitest';
import { drawings, searchDrawings } from './drawing-search';
import { calculateRetrieval } from './roi-calculations';

it('finds each example by title or reference and narrows a broad search', () => {
  for (const record of drawings) {
    expect(searchDrawings(record.title)).toEqual([record]);
    expect(searchDrawings(record.reference)).toEqual([record]);
  }

  expect(searchDrawings('roof')).toHaveLength(3);
  expect(searchDrawings('EAVES zinc')).toEqual([drawings[0]]);
  expect(searchDrawings('flat roof')).toEqual([drawings[2]]);
  expect(searchDrawings('made-up project')).toEqual([]);
  expect(searchDrawings('   ')).toEqual([]);
});

const example = { people: 20, searches: 5, minutes: 10, weeks: 46, rate: 45 };

it('uses unrounded hours and accepts zero', () => {
  expect(calculateRetrieval(example).hours).toBeCloseTo(766.66667);
  expect(calculateRetrieval(example).value).toBeCloseTo(34500);

  for (const key of Object.keys(example)) {
    expect(calculateRetrieval({ ...example, [key]: '0' }).value).toBe(0);
  }
});

it('rejects incomplete, negative, excessive and non-finite estimates', () => {
  for (const value of ['', ' ', null, undefined, -1, NaN, Infinity, 'xyz', 53, 1.5]) {
    expect(calculateRetrieval({ ...example, weeks: value })).toBeNull();
  }

  expect(calculateRetrieval({ ...example, rate: '23.99' })).toBeTruthy();
  expect(calculateRetrieval({ ...example, people: 0.5 })).toBeNull();
});
