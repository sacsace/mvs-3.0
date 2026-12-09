import type { Request, Response } from 'express';
import { authenticateExpenseReceiptUpload, createExpenseReceiptToken, expenseReceiptExtension } from './expenseReceiptUpload';
import { buildDocumentDownloadFilename } from './documentDownloadFilename';

describe('expense receipt upload', () => {
  test('stops requests without a receipt token before multipart handling', () => {
    const next = jest.fn();
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn(), locals: {} };
    authenticateExpenseReceiptUpload({ get: () => undefined } as unknown as Request, res as unknown as Response, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  test('passes the signed voucher and uploader IDs to the upload handler', () => {
    const next = jest.fn();
    const res = { locals: {} };
    const token = createExpenseReceiptToken(17, 32);
    authenticateExpenseReceiptUpload({ get: () => token } as unknown as Request, res as unknown as Response, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(res.locals).toEqual({ receiptUploadClaims: { expenseId: 17, userId: 32 } });
  });

  test('preserves the document code and file extension within the storage name byte limit', () => {
    const filename = buildDocumentDownloadFilename({
      code: 'RI', date: '2026-12-10', companyName: '회사'.repeat(50),
      detail: '상세'.repeat(50), extension: expenseReceiptExtension('receipt.JPEG'),
    });

    expect(filename).toMatch(/^20261210_RI /);
    expect(filename.endsWith('.jpg')).toBe(true);
    expect(Buffer.byteLength(filename)).toBeLessThan(255);
  });
});
