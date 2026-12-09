import { computeProfessionalTaxByState } from './indianProfessionalTax';
import { payrollRecordToGridRow } from './payrollGridUtils';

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

test('recalculates saved automatic PT when loading the November payroll grid', () => {
  const record = {
    payroll_period: '2026-11',
    basic_salary: 12000,
    gross_salary: 24000,
    net_salary: 22360,
    tax_amount: 0,
    extra_fields: {
      house_rent_allowance: 7200,
      other_allowance: 4800,
      total_day_of_month: 30,
      days_worked: 30,
      pf_manual: true,
      pf_employee: 1440,
      tds_manual: true,
      pt: 200,
    },
  };
  const context = { companyStateCode: '29', payrollMonth: '2026-11' };
  const row = payrollRecordToGridRow(record, 0, context);

  expect(Number(row.sum_total)).toBe(24000);
  expect(Number(row.pt)).toBe(0);
  expect(Number(row.net_salary_payable)).toBe(22560);

  const manualRecord = { ...record, extra_fields: { ...record.extra_fields, pt_manual: true } };
  expect(Number(payrollRecordToGridRow(manualRecord, 0, context).pt)).toBe(200);
});
