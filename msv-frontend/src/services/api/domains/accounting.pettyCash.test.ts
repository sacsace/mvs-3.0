import { api } from '../client';
import { isCollectionListGet } from '../../../utils/listApi';
import { accountingService } from './accounting';

jest.mock('../client', () => ({ api: { get: jest.fn(), post: jest.fn() } }));

test('keeps ledger failures out of the generic empty-list fallback', () => {
  expect(isCollectionListGet({ method: 'get', url: '/accounting/petty-cash' })).toBe(false);
  expect(isCollectionListGet({ method: 'get', url: '/accounting/expenses' })).toBe(true);
});

test('rejects invalid ledger responses while accepting a real zero balance', async () => {
  const get = api.get as jest.Mock;
  get.mockResolvedValueOnce({ data: { success: true, data: [] } });
  await expect(accountingService.getPettyCashLedger(1)).rejects.toThrow('INVALID_PETTY_CASH_LEDGER_RESPONSE');

  get.mockResolvedValueOnce({ data: { success: true, data: { balance: 0, entries: [] } } });
  await expect(accountingService.getPettyCashLedger(1)).resolves.toEqual({ balance: 0, entries: [] });
});

test('rejects an invalid response after a ledger expense submission', async () => {
  (api.post as jest.Mock).mockResolvedValueOnce({ data: { success: true, data: { entries: [] } } });
  await expect(accountingService.addPettyCashExpense(1, {
    amount: 10, description: 'Supplies', spent_on: '2026-12-01',
    receipt: new File(['%PDF-'], 'receipt.pdf', { type: 'application/pdf' }),
    requestKey: '735b9537-4bb6-4e54-8732-ce64df48a15b',
  })).rejects.toThrow('INVALID_PETTY_CASH_LEDGER_RESPONSE');
  const form = (api.post as jest.Mock).mock.calls.at(-1)?.[1] as FormData;
  expect(form.get('receipt')).toBeInstanceOf(File);
});

test('submits a phone receipt by upload ID without uploading its bytes again', async () => {
  const post = api.post as jest.Mock;
  post.mockResolvedValueOnce({ data: { success: true, data: { balance: 0, entries: [] } } });
  const receiptUploadId = 'e61a921a-c884-4215-a201-08b3ddf9434d';
  await accountingService.addPettyCashExpense(1, {
    amount: 10, description: 'Supplies', spent_on: '2026-12-01', receiptUploadId,
    requestKey: '735b9537-4bb6-4e54-8732-ce64df48a15b',
  });
  const form = post.mock.calls.at(-1)?.[1] as FormData;
  expect(form.get('receipt_upload_id')).toBe(receiptUploadId);
  expect(form.has('receipt')).toBe(false);
});
