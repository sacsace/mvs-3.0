import type { Response } from 'express';
import { ExpenseReport } from '../../models';
import type { RequestWithUser } from '../../types';
import { downloadExpenseAttachment } from '../accountingController';

afterEach(() => jest.restoreAllMocks());

test('checks tenant and company scope before returning a voucher attachment', async () => {
  const find = jest.spyOn(ExpenseReport, 'findOne').mockResolvedValue(null);
  const req = {
    params: { id: '17', category: 'expense-receipts', filename: 'receipt.pdf' },
    user: { tenant_id: 8, company_id: 3, role: 'admin' },
  } as unknown as RequestWithUser;
  const res = { status: jest.fn().mockReturnThis(), json: jest.fn(), sendFile: jest.fn() };

  await downloadExpenseAttachment(req, res as unknown as Response);

  expect(find).toHaveBeenCalledWith(expect.objectContaining({
    where: { id: 17, tenant_id: 8, company_id: 3, is_active: true },
  }));
  expect(res.status).toHaveBeenCalledWith(404);
  expect(res.sendFile).not.toHaveBeenCalled();
});

test('serves only files associated with the authorized voucher', async () => {
  jest.spyOn(ExpenseReport, 'findOne').mockResolvedValue({
    attachments: [{ path: 'expense-receipts/receipt.pdf' }],
  } as ExpenseReport);
  const req = {
    params: { id: '17', category: 'expense-receipts', filename: 'other.pdf' },
    user: { tenant_id: 8, company_id: 3, role: 'admin' },
  } as unknown as RequestWithUser;
  const res = { status: jest.fn().mockReturnThis(), json: jest.fn(), set: jest.fn(), sendFile: jest.fn() };

  await downloadExpenseAttachment(req, res as unknown as Response);
  expect(res.status).toHaveBeenCalledWith(404);
  expect(res.sendFile).not.toHaveBeenCalled();

  req.params.filename = 'receipt.pdf';
  await downloadExpenseAttachment(req, res as unknown as Response);
  expect(res.set).toHaveBeenCalledWith('Cache-Control', 'private, no-store');
  expect(res.sendFile).toHaveBeenCalledWith('receipt.pdf', expect.objectContaining({ dotfiles: 'deny' }), expect.any(Function));
});
