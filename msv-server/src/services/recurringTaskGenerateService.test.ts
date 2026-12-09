import { computeDueDate, frequencyAppliesToPeriod } from './recurringTaskGenerateService';

jest.mock('../models', () => ({}));

test('generates an explicitly scheduled annual task in its selected month', () => {
  expect(frequencyAppliesToPeriod('ANNUALLY', 12, 12)).toBe(true);
  expect(frequencyAppliesToPeriod('ANNUALLY', 3, 12)).toBe(false);
  expect(computeDueDate(2026, 12, 31, true)).toBe('2026-12-31');
});

test('uses the last valid day for a February 29 deadline in a non-leap year', () => {
  expect(computeDueDate(2026, 2, 29, true)).toBe('2026-02-28');
  expect(computeDueDate(2028, 2, 29, true)).toBe('2028-02-29');
});

test('preserves the existing monthly and unspecified annual schedules', () => {
  expect(frequencyAppliesToPeriod('ANNUALLY', 3)).toBe(true);
  expect(frequencyAppliesToPeriod('ANNUALLY', 12)).toBe(false);
  expect(computeDueDate(2026, 3, 15)).toBe('2026-04-15');
  expect(computeDueDate(2026, 12, 15)).toBe('2027-01-15');
});
