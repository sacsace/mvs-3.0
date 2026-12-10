import type { Request, Response } from 'express';
import { authenticateExpenseReceiptUpload, buildRemittanceProofFilename, createExpenseReceiptToken, expenseReceiptExtension, REMITTANCE_PROOF_DIRECTORY } from './expenseReceiptUpload';
import { buildDocumentDownloadFilename } from './documentDownloadFilename';

describe('expense receipt upload', () => {
  test('keeps a long remittance proof path within the payment reference column limit', () => {
    const original = `${'송금 확인증 '.repeat(40)}.JPEG`;
    const filename = buildRemittanceProofFilename('1234567890', original);
    expect(Array.from(`${REMITTANCE_PROOF_DIRECTORY}/${filename}`)).toHaveLength(100);
    expect(filename).toMatch(/^\d{8}_RT \(PV-1234567890\).*_[0-9a-f-]{13}\.jpg$/);
    expect(buildRemittanceProofFilename('1234567890', original)).not.toBe(filename);
  });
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
