import { computeEmploymentPaySumTotal, defaultEmploymentTypePayConfig } from './employmentTypePaySettings';

test('uses a 26-day base for service pay before overtime and bonuses', () => {
  const config = defaultEmploymentTypePayConfig('service');
  const result = computeEmploymentPaySumTotal(config, 50000, 400, 350, 30, 23, 23, 7);
  expect(result).toMatchObject({
    effectiveDaysWorked: 23,
    payDays: 23,
    extraWorkingDays: 0,
    proratedBasic: 44230,
    sumTotal: 44980,
  });
});

test('pays the full service package for 26 days regardless of calendar length', () => {
  const config = defaultEmploymentTypePayConfig('service');
  expect(computeEmploymentPaySumTotal(config, 50000, 0, 0, 31, 26, 26, 5).sumTotal).toBe(50000);
});
