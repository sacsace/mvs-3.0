import { Op } from 'sequelize';
import type { Response } from 'express';
import { Payroll } from '../../models';
import type { RequestWithUser } from '../../types';
import { getPayrolls } from '../hrController';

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
