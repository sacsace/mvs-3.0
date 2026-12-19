import type { Response } from 'express';
import type { Transaction } from 'sequelize';
import sequelize from '../../config/database';
import { ExpenseReport } from '../../models';
import type { RequestWithUser } from '../../types';
import { completeExpensePayment, updateExpenseReportStatus } from '../accountingController';

jest.mock('../notificationController', () => ({ pushNotification: jest.fn() }));

const fundingVoucher = (overrides: Record<string, unknown> = {}) => ({
  id: 17,
  tenant_id: 8,
  company_id: 3,
  requester_id: 4,
  current_approver_id: 5,
  updatedAt: new Date('2026-12-12T09:00:00Z'),
  status: 'approved',
  payment_request_status: 'approved',
  currency: 'INR',
  total_amount: 500,
  paid_amount: 0,
  attachments: [],
  items: { meta: { formType: 'petty_cash', approvedById: 5, noInvoice: true } },
  approval_flow: [{ approverId: 5, changedById: 5, status: 'approved' }],
  update: jest.fn(),
  ...overrides,
});

const request = (body: Record<string, unknown> = {}) => ({
  params: { id: '17' },
  body,
  file: { filename: 'proof.pdf' },
  user: { id: 9, tenant_id: 8, company_id: 3, role: 'root' },
}) as unknown as RequestWithUser;

const response = () => ({
  locals: {},
  status: jest.fn().mockReturnThis(),
  json: jest.fn().mockReturnThis(),
});

afterEach(() => jest.restoreAllMocks());

test('rejects remittance when the voucher was updated before acquiring the lock', async () => {
  const initial = fundingVoucher();
  const latest = fundingVoucher({ updatedAt: new Date('2026-12-12T09:01:00Z') });
  jest.spyOn(ExpenseReport, 'findOne')
    .mockResolvedValueOnce(initial as unknown as ExpenseReport)
    .mockResolvedValueOnce(latest as unknown as ExpenseReport);
  const transaction = { LOCK: { UPDATE: 'UPDATE' } } as Transaction;
  jest.spyOn(sequelize, 'transaction').mockImplementation(async (run: any) => run(transaction));
  jest.spyOn(sequelize, 'query').mockResolvedValueOnce([] as any);
  const res = response();

  await completeExpensePayment(request(), res as unknown as Response);

  expect(res.status).toHaveBeenCalledWith(409);
  expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining('전표가 변경') }));
  expect(latest.update).not.toHaveBeenCalled();
});

test('root cannot approve a petty cash voucher assigned to another approver', async () => {
  const voucher = fundingVoucher({ status: 'submitted', approval_flow: [] });
  jest.spyOn(ExpenseReport, 'findOne').mockResolvedValue(voucher as unknown as ExpenseReport);
  const res = response();

  await updateExpenseReportStatus(request({ status: 'approved' }), res as unknown as Response);

  expect(res.status).toHaveBeenCalledWith(403);
  expect(voucher.update).not.toHaveBeenCalled();
});

test.each([
  ['missing designated approval', { approval_flow: [{ approverId: 9, status: 'approved' }] }, [], '지정된 승인자'],
  ['positive balance', {}, [{ id: 1, custodian_id: 4, kind: 'funding', amount: '50.00',
    date: '2026-12-10', occurred_at: new Date('2026-12-10T09:00:00Z') }], '잔액이 0'],
] as const)('blocks petty cash remittance with %s', async (_label, overrides, ledger, message) => {
  const voucher = fundingVoucher(overrides);
  jest.spyOn(ExpenseReport, 'findOne').mockResolvedValue(voucher as unknown as ExpenseReport);
  const transaction = { LOCK: { UPDATE: 'UPDATE' } } as Transaction;
  jest.spyOn(sequelize, 'transaction').mockImplementation(async (run: any) => run(transaction));
  jest.spyOn(sequelize, 'query').mockResolvedValueOnce([] as any).mockResolvedValueOnce(ledger as any);
  const res = response();

  await completeExpensePayment(request(), res as unknown as Response);

  expect(res.status).toHaveBeenCalledWith(409);
  expect(res.json).toHaveBeenCalledWith({ success: false, message: expect.stringContaining(message) });
  expect(voucher.update).not.toHaveBeenCalled();
});

test('checks and locks the selected recipient balance for a voucher filed on their behalf', async () => {
  const voucher = fundingVoucher({
    items: { meta: { formType: 'petty_cash', approvedById: 5, advanceRecipientId: 7, noInvoice: true } },
  });
  jest.spyOn(ExpenseReport, 'findOne').mockResolvedValue(voucher as unknown as ExpenseReport);
  const transaction = { LOCK: { UPDATE: 'UPDATE' } } as Transaction;
  jest.spyOn(sequelize, 'transaction').mockImplementation(async (run: any) => run(transaction));
  const query = jest.spyOn(sequelize, 'query').mockResolvedValueOnce([] as any).mockResolvedValueOnce([{
    id: 1, custodian_id: 7, kind: 'funding', amount: '50.00', date: '2026-12-10',
    occurred_at: new Date('2026-12-10T09:00:00Z'),
  }] as any);
  const res = response();

  await completeExpensePayment(request(), res as unknown as Response);

  expect(query).toHaveBeenNthCalledWith(1, expect.stringContaining('pg_advisory_xact_lock'),
    expect.objectContaining({ replacements: { key: 'petty-cash:8:3:7' } }));
  expect(query).toHaveBeenNthCalledWith(2, expect.any(String),
    expect.objectContaining({ replacements: expect.objectContaining({ custodian_id: 7 }) }));
  expect(res.status).toHaveBeenCalledWith(409);
  expect(voucher.update).not.toHaveBeenCalled();
});

test.each([
  [221.75, true],
  [221.76, false],
] as const)('handles a shortfall payment of %s against the current recipient balance', async (amount, allowed) => {
  const voucher = fundingVoucher({
    total_amount: amount,
    items: { meta: { formType: 'petty_cash', approvedById: 5, pettyCashPlannedExpenseAmount: 10000, noInvoice: true } },
    reload: jest.fn(),
  });
  jest.spyOn(ExpenseReport, 'findOne').mockResolvedValue(voucher as unknown as ExpenseReport);
  const transaction = { LOCK: { UPDATE: 'UPDATE' } } as Transaction;
  jest.spyOn(sequelize, 'transaction').mockImplementation(async (run: any) => run(transaction));
  jest.spyOn(sequelize, 'query').mockResolvedValueOnce([] as any).mockResolvedValueOnce([{
    id: 1, custodian_id: 4, kind: 'funding', amount: '9778.25', date: '2026-12-10',
    occurred_at: new Date('2026-12-10T09:00:00Z'),
  }] as any);
  const res = response();

  await completeExpensePayment(request(), res as unknown as Response);

  if (allowed) {
    expect(voucher.update).toHaveBeenCalledWith(expect.objectContaining({ paid_amount: amount }), { transaction });
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true, paid_amount: amount }));
  } else {
    expect(res.status).toHaveBeenCalledWith(409);
    expect(voucher.update).not.toHaveBeenCalled();
  }
});
