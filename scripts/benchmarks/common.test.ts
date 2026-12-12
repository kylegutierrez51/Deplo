/** @jest-environment node */
import { summarize, megabytesPerSecond, integerOption } from './common';

it('uses the middle two samples for even medians and nearest rank for p95', () => {
  const samples = [30, 10, 40, 20];
  expect(summarize(samples)).toEqual({ count: 4, min: 10, median: 25, p95: 40, max: 40, mean: 25 });
  expect(samples).toEqual([30, 10, 40, 20]);
  expect(summarize([3, 1, 2])?.median).toBe(2);
});

it('reports no measurement for zero successful samples', () => {
  expect(summarize([])).toBeNull();
});

it('does not silently produce statistics from invalid measurements', () => {
  expect(() => summarize([1, NaN])).toThrow();
  expect(() => summarize([-1])).toThrow();
});

it('converts decimal input bytes and milliseconds to MB/s', () => {
  expect(megabytesPerSecond(2_000_000, 500)).toBe(4);
  expect(() => megabytesPerSecond(100, 0)).toThrow();
});

it.each(['0', '-1', '1.5', 'abc', 'Infinity', '100001'])('rejects invalid sample count %s', value => {
  expect(() => integerOption(value, 'samples', 1, 100_000)).toThrow();
});
