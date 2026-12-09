import { getExpenseAttachmentUrl, isAuthenticatedUploadUrl } from './uploadUrl';

jest.mock('../services/api/client', () => ({
  API_BASE_URL: 'https://api.example.test/api',
  getAuthTokenFromStorage: () => 'session-token',
}));

test('builds a document-scoped attachment URL without a session token', () => {
  const url = new URL(getExpenseAttachmentUrl(17, '/uploads/expense-receipts/영수증 1.pdf'));
  expect(url.origin).toBe('https://api.example.test');
  expect(decodeURIComponent(url.pathname)).toBe('/api/accounting/expenses/17/attachments/expense-receipts/영수증 1.pdf');
  expect(url.search).toBe('');
  expect(isAuthenticatedUploadUrl(url.href)).toBe(true);
  expect(isAuthenticatedUploadUrl('https://external.example.test/uploads/receipt.pdf')).toBe(false);
  expect(getExpenseAttachmentUrl(null, 'expense-receipts/receipt.pdf')).toBe('');
});
