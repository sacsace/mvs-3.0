import { gridRowToPayload, payrollRecordToGridRow, recalculatePayrollRow, resolvePayslipProratedPackageParts } from './payrollGridUtils';
import { patchPayrollRowField } from './payrollGridCellEdit';

test('saves adjusted unpaid leave and worked days for daily-wage payroll', () => {
  const row = payrollRecordToGridRow({
    payroll_period: '2026-11',
    basic_salary: 1300,
    extra_fields: { employment_salary_basis: 'daily', total_day_of_month: 30, days_worked: 24, unpaid_leave: 6 },
  }, 0);
  const edited = patchPayrollRowField(row, 'unpaid_leave', 5.5, []);
  expect(gridRowToPayload(edited).extra_fields).toMatchObject({ unpaid_leave: '5.5', days_worked: '24.5' });
  expect(patchPayrollRowField(row, 'unpaid_leave', 35, []).unpaid_leave).toBe('30');
});

test('uses 23 days over a 26-day service pay base in the grid and payslip', () => {
  const row = payrollRecordToGridRow({
    payroll_period: '2026-11',
    basic_salary: 25000,
    gross_salary: 45000,
    extra_fields: {
      employment_salary_basis: 'fixed_rest_monthly',
      house_rent_allowance: 15000,
      other_allowance: 10000,
      total_day_of_month: 30,
      unpaid_leave: 7,
      fixed_rest_days: 4,
    },
  }, 0);
  expect(Number(row.days_worked)).toBe(23);
  expect(Number(row.sum_total)).toBe(44230);
  expect(resolvePayslipProratedPackageParts(row).proratedPackage).toBe(44230);

  const withAllowances = recalculatePayrollRow({
    ...row,
    ot_manual: true,
    ot_rate_manual: true,
    ot_rate: 200,
    day_ot_hour: 2,
    custom_allowances: { meal: 350 },
  });
  expect(Number(withAllowances.sum_total)).toBe(44980);
  expect(gridRowToPayload(withAllowances)).toMatchObject({
    gross_salary: 44980,
    extra_fields: { pay_days: '23', rest_day_extra_pay: '0', prorated_basic: '44230' },
  });
});
