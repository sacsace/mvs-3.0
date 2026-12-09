import { Op } from 'sequelize';
import type { Response } from 'express';
import { Attendance, Payroll } from '../../models';
import type { RequestWithUser } from '../../types';
import { getPayrollAttendance, getPayrolls } from '../hrController';

test('scopes a payroll month to the company and includes legacy dated periods', async () => {
  const find = jest.spyOn(Payroll, 'findAndCountAll').mockResolvedValue({ count: 0, rows: [] } as never);
  const req = {
    query: { period: '2026-02', company_id: '99' },
    user: { id: 3, role: 'admin', company_id: 7, tenant_id: 2 },
  } as unknown as RequestWithUser;
  const json = jest.fn();
  const res = { json, status: jest.fn().mockReturnValue({ json }) } as unknown as Response;

  await getPayrolls(req, res);

  expect(find).toHaveBeenCalledWith(expect.objectContaining({
    where: {
      is_active: true,
      tenant_id: 2,
      company_id: 7,
      [Op.or]: [
        { payroll_period: '2026-02' },
        { payroll_period: { [Op.like]: '2026-02-%' } },
        { payroll_period: '2026-2' },
        { payroll_period: { [Op.like]: '2026-2-%' } },
      ],
    },
  }));
  expect(json).toHaveBeenCalledWith(expect.objectContaining({ success: true, data: [] }));
});

test('loads only the employee and month belonging to the scoped payroll row', async () => {
  const findPayroll = jest.spyOn(Payroll, 'findOne').mockResolvedValue({
    tenant_id: 2, company_id: 7, employee_id: 45, payroll_period: '2026-02-01',
  } as never);
  const findAttendance = jest.spyOn(Attendance, 'findAll').mockResolvedValue([]);
  const req = {
    params: { id: '55' },
    query: { company_id: '99' },
    user: { id: 3, role: 'admin', company_id: 7, tenant_id: 2 },
  } as unknown as RequestWithUser;
  const json = jest.fn();
  const res = { json, status: jest.fn().mockReturnValue({ json }) } as unknown as Response;

  await getPayrollAttendance(req, res);

  expect(findPayroll).toHaveBeenCalledWith(expect.objectContaining({
    where: { id: 55, company_id: 7, tenant_id: 2, is_active: true },
  }));
  expect(findAttendance).toHaveBeenCalledWith(expect.objectContaining({
    where: {
      tenant_id: 2, company_id: 7, user_id: 45, is_active: true,
      date: { [Op.between]: ['2026-02-01', '2026-02-28'] },
    },
  }));
  expect(json).toHaveBeenCalledWith({
    success: true,
    data: { period: '2026-02', start: '2026-02-01', end: '2026-02-28', records: [] },
  });
});
