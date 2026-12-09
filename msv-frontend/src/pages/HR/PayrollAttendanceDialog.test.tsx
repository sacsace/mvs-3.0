import { render, screen, within } from '@testing-library/react';
import { hrService } from '../../services/api/domains/hr';
import PayrollAttendanceDialog from './PayrollAttendanceDialog';
import type { PayrollGridRow } from './payroll/payrollGridTypes';

jest.mock('../../services/api/domains/hr', () => ({
  hrService: { getPayrollAttendance: jest.fn() },
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

test('shows recorded times and distinguishes dates without an attendance record', async () => {
  (hrService.getPayrollAttendance as jest.Mock).mockResolvedValue({
    success: true,
    data: {
      period: '2026-02', start: '2026-02-01', end: '2026-02-28',
      records: [{
        id: 1, date: '2026-02-02', status: 'normal',
        check_in_display: '09:00', check_out_display: '18:00', work_hours: 9,
      }],
    },
  });
  const row = { id: 4, employee_name: 'Employee', working_month: '2026-02' } as PayrollGridRow;
  render(<PayrollAttendanceDialog row={row} companyId={7} onClose={() => undefined} />);

  const recorded = await screen.findByRole('row', { name: /2026-02-02/ });
  expect(within(recorded).getByText('09:00')).toBeInTheDocument();
  expect(within(recorded).getByText('18:00')).toBeInTheDocument();
  expect(within(screen.getByRole('row', { name: /2026-02-01/ })).getByText(
    'payrollManagement.attendanceDetails.noRecord'
  )).toBeInTheDocument();
  expect(hrService.getPayrollAttendance).toHaveBeenCalledWith(4, 7);
});
