import { computeProfessionalTaxByState } from '../indianProfessionalTax';

test.each([
  [24000, '2026-11', 0],
  [24999.99, '2026-11', 0],
  [25000, '2026-11', 200],
  [24000, '2026-02', 0],
  [25000, '2026-02', 300],
  [25000, '2025-02', 200],
  [24000, '2023-03', 200],
  [24000, '2023-04', 0],
  [24000, undefined, 0],
])('calculates Karnataka PT for ₹%s in %s as ₹%s', (grossMonthly, payrollMonth, expected) => {
  expect(computeProfessionalTaxByState({ grossMonthly, payrollMonth, stateCode: '29' })).toBe(expected);
});
