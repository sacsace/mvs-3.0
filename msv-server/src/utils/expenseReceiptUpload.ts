import { createHmac, randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import jwt from 'jsonwebtoken';
import type { RequestHandler } from 'express';
import { env } from '../config/env';
import { buildDocumentDownloadFilename } from './documentDownloadFilename';

export const REMITTANCE_PROOF_DIRECTORY = 'expense-remittance-proofs';

export function buildRemittanceProofFilename(expenseId: string, originalName: string): string {
  const originalExtension = path.extname(originalName);
  const extension = expenseReceiptExtension(originalName).replace(/[^a-z0-9]/g, '').slice(0, 5) || 'bin';
  const stem = buildDocumentDownloadFilename({
    code: 'RT', companyName: `PV-${expenseId}`, detail: path.basename(originalName, originalExtension),
  });
  const suffix = `_${randomUUID().slice(0, 13)}.${extension}`;
  // bank_transfer_reference stores the entire relative path in VARCHAR(100).
  const stemBudget = 100 - REMITTANCE_PROOF_DIRECTORY.length - 1 - suffix.length;
  const shortened = Array.from(stem).slice(0, stemBudget).join('').trimEnd();
  const name = shortened.endsWith(')') ? shortened : `${Array.from(shortened).slice(0, stemBudget - 1).join('').trimEnd()})`;
  return name + suffix;
}

const receiptKey = () => createHmac('sha256', env.JWT_SECRET).update('mvs:expense-receipt-upload:v1').digest();

export function createExpenseReceiptToken(expenseId: number, userId: number) {
  return jwt.sign({ expenseId, userId }, receiptKey(), {
    algorithm: 'HS256', audience: 'expense-receipt-upload', expiresIn: '10m',
  });
}

export const authenticateExpenseReceiptUpload: RequestHandler = (req, res, next) => {
  try {
    const token = req.get('X-Receipt-Upload-Token');
    if (!token) return res.status(401).json({ success: false, message: '영수증 업로드 토큰이 필요합니다.' });
    const claims = jwt.verify(token, receiptKey(), { algorithms: ['HS256'], audience: 'expense-receipt-upload' });
    if (typeof claims === 'string' || !Number.isSafeInteger(claims.expenseId) || claims.expenseId <= 0 ||
      !Number.isSafeInteger(claims.userId) || claims.userId <= 0) {
      return res.status(401).json({ success: false, message: '유효하지 않은 영수증 업로드 토큰입니다.' });
    }
    res.locals.receiptUploadClaims = { expenseId: claims.expenseId, userId: claims.userId };
    next();
  } catch {
    return res.status(401).json({ success: false, message: '유효하지 않거나 만료된 토큰입니다.' });
  }
};

const signatures: Record<string, Buffer> = {
  pdf: Buffer.from('%PDF-'),
  jpg: Buffer.from([0xff, 0xd8, 0xff]),
  png: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  gif: Buffer.from('GIF8'),
  webp: Buffer.from('RIFF'),
  xlsx: Buffer.from([0x50, 0x4b, 0x03, 0x04]),
  xls: Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]),
};

export function expenseReceiptExtension(filename: string): string {
  const ext = path.extname(filename).slice(1).toLowerCase();
  return ext === 'jpeg' ? 'jpg' : ext;
}

export const validateExpenseReceiptFiles: RequestHandler = async (req, res, next) => {
  const files = req.file ? [req.file] : Array.isArray(req.files) ? req.files : [];
  res.once('close', () => {
    const temporaryPaths = files.filter(file => file.fieldname !== 'proof' || !res.locals.keepUploadedProof)
      .map(file => file.path);
    const unlinkedReceipts = res.locals.pendingReceiptPaths ?? [];
    void Promise.allSettled([...temporaryPaths, ...unlinkedReceipts].map(file => fs.unlink(file)));
  });
  try {
    for (const file of files) {
      const extension = expenseReceiptExtension(file.originalname);
      const signature = signatures[extension];
      if (!signature || (file.fieldname === 'proof' && ['xls', 'xlsx'].includes(extension))) {
        return res.status(400).json({ success: false, message: '지원하지 않는 첨부파일 형식입니다.' });
      }
      const descriptor = await fs.open(file.path, 'r');
      try {
        const header = Buffer.alloc(extension === 'webp' ? 12 : signature.length);
        const { bytesRead } = await descriptor.read(header, 0, header.length, 0);
        if (bytesRead !== header.length || !header.subarray(0, signature.length).equals(signature) ||
          (extension === 'webp' && header.toString('ascii', 8, 12) !== 'WEBP')) {
          return res.status(400).json({ success: false, message: '파일 내용이 확장자와 일치하지 않습니다.' });
        }
      } finally {
        await descriptor.close();
      }
    }
    next();
  } catch (error) {
    next(error);
  }
};
