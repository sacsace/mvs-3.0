import type { Request, Response } from 'express';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { QueryTypes, type Transaction } from 'sequelize';
import sequelize from '../config/database';
import type { RequestWithUser } from '../types';
import { resolveRequestCompanyId } from '../utils/resolveRequestCompanyId';
import { ExpenseReport } from '../models';
import { readPettyCashSpendingReport } from '../services/pettyCashSpendingReport';

type Scope = { tenant_id: number; company_id: number; custodian_id: number };
type LedgerLine = { id: number; kind: 'funding' | 'expense' | 'return'; date: string; description: string; amount: string; receipt_type: string | null; funding_voucher_id: number | null };
type LedgerSource = LedgerLine & { occurred_at: Date; payment_logs: unknown };
const ledgerDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' });
const receiptExtensions: Record<string, string> = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' };
const uuidPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const receiptScopeWhere = 'tenant_id = :tenant_id AND company_id = :company_id AND custodian_id = :custodian_id';
const hashUploadToken = (token: string) => createHash('sha256').update(token).digest('hex');

function identifyReceipt(data: Buffer) {
  if (data.subarray(0, 5).equals(Buffer.from('%PDF-'))) return 'application/pdf';
  if (data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg';
  if (data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  return null;
}

async function getScope(req: RequestWithUser): Promise<Scope> {
  const company_id = await resolveRequestCompanyId(req);
  return { tenant_id: Number(req.user.tenant_id), custodian_id: Number(req.user.id), company_id };
}

async function readLedger(scope: Scope, transaction?: Transaction) {
  const sources = await sequelize.query<LedgerSource>(`
    SELECT id, 'funding' AS kind,
      ((COALESCE(payment_completed_at, updated_at) AT TIME ZONE 'Asia/Kolkata')::date)::text AS date,
      COALESCE(NULLIF(items -> 'meta' ->> 'voucherNo', ''), expense_id) || ' · ' || title AS description,
      paid_amount AS amount, NULL::varchar AS receipt_type, NULL::integer AS funding_voucher_id,
      COALESCE(payment_completed_at, updated_at) AS occurred_at, bank_transfer_logs AS payment_logs
    FROM expense_reports
    WHERE tenant_id = :tenant_id AND company_id = :company_id AND requester_id = :custodian_id
      AND is_active = TRUE AND currency = 'INR'
      AND COALESCE(items -> 'meta' ->> 'formType', items -> 'meta' ->> 'form_type') = 'petty_cash'
      AND paid_amount > 0
    UNION ALL
    SELECT id, kind, spent_on::text AS date, description, amount, receipt_type, funding_voucher_id,
      created_at AS occurred_at, NULL::jsonb AS payment_logs
    FROM petty_cash_expenses
    WHERE tenant_id = :tenant_id AND company_id = :company_id AND custodian_id = :custodian_id
    ORDER BY date DESC, kind DESC, id DESC
  `, { replacements: scope, type: QueryTypes.SELECT, transaction });
  const entries = sources.flatMap(({ payment_logs, occurred_at, ...entry }) => {
    const fallback = { ...entry, occurred_at: new Date(occurred_at).toISOString(), entry_key: `${entry.kind}-${entry.id}` };
    if (entry.kind !== 'funding' || !Array.isArray(payment_logs)) return [fallback];
    const payments = payment_logs.flatMap(log => {
      const timestamp = new Date(String(log?.timestamp || ''));
      const cents = Math.round(Number(log?.amount) * 100);
      return log?.action === 'manual_complete' && log?.status === 'success' &&
        Number.isFinite(timestamp.getTime()) && Number.isSafeInteger(cents) && cents > 0
        ? [{ timestamp, cents }] : [];
    });
    if (payments.reduce((sum, payment) => sum + payment.cents, 0) !== Math.round(Number(entry.amount) * 100) ||
        !payments.length) return [fallback];
    return payments.sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime()).map(({ timestamp, cents }, index) => ({
      ...entry, date: ledgerDate.format(timestamp), amount: (cents / 100).toFixed(2),
      occurred_at: timestamp.toISOString(), entry_key: `funding-${entry.id}-${timestamp.toISOString()}-${index}`,
    }));
  }).sort((a, b) => b.date.localeCompare(a.date) || b.occurred_at.localeCompare(a.occurred_at) || b.id - a.id);
  const balanceCents = entries.reduce((balance, entry) =>
    balance + Math.round(Number(entry.amount) * 100) * (entry.kind === 'funding' ? 1 : -1), 0);
  return { entries, balance: balanceCents / 100 };
}

export async function getPettyCashLedger(req: RequestWithUser, res: Response) {
  try {
    const scope = await getScope(req);
    if (!(scope.company_id > 0)) return res.status(400).json({ success: false, message: '회사를 선택해 주세요.' });
    return res.json({ success: true, data: await readLedger(scope) });
  } catch (error) {
    console.error('Petty Cash 원장 조회 오류:', error);
    return res.status(500).json({ success: false, message: 'Petty Cash 내역을 불러오지 못했습니다.' });
  }
}

export async function getPettyCashSpendingReport(req: RequestWithUser, res: Response) {
  try {
    const scope = await getScope(req);
    if (!(scope.company_id > 0)) return res.status(400).json({ success: false, message: '회사를 선택해 주세요.' });
    const data = await readPettyCashSpendingReport(scope.tenant_id, scope.company_id, scope.custodian_id);
    return res.set('Cache-Control', 'private, no-store').json({ success: true, data });
  } catch (error) {
    console.error('Petty Cash 지출 보고 조회 오류:', error);
    return res.status(500).json({ success: false, message: '이전 지출 보고를 불러오지 못했습니다.' });
  }
}

export async function addPettyCashExpense(req: RequestWithUser, res: Response) {
  try {
    const kind = req.body?.kind ?? 'expense';
    if (kind !== 'expense' && kind !== 'return') {
      return res.status(400).json({ success: false, message: '유효하지 않은 Petty Cash 구분입니다.' });
    }
    const localReceipt = req.file?.buffer;
    const uploadId = typeof req.body?.receipt_upload_id === 'string' ? req.body.receipt_upload_id : '';
    if (!localReceipt?.length && !uuidPattern.test(uploadId)) {
      return res.status(400).json({ success: false, message: kind === 'return' ? '입금 확인증을 첨부해 주세요.' : '지출 증빙 파일을 첨부해 주세요.' });
    }
    const localReceiptType = localReceipt && identifyReceipt(localReceipt);
    if (localReceipt && !localReceiptType) {
      return res.status(400).json({ success: false, message: '지출 증빙은 PDF, JPG, PNG 파일만 첨부할 수 있습니다.' });
    }
    const scope = await getScope(req);
    if (!(scope.company_id > 0)) return res.status(400).json({ success: false, message: '회사를 선택해 주세요.' });
    const { amount, spent_on, request_key } = req.body;
    const description = String(req.body.description ?? '').trim();
    const cents = Math.round(Number(amount) * 100);
    const date = typeof spent_on === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(spent_on)
      ? new Date(`${spent_on}T00:00:00Z`) : null;
    const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' }).format(new Date());
    if (!Number.isSafeInteger(cents) || cents <= 0 || Math.abs(Number(amount) * 100 - cents) > 1e-6 ||
        (kind === 'expense' && !description) || description.length > 500 || !date || !Number.isFinite(date.getTime()) ||
        date.toISOString().slice(0, 10) !== spent_on || spent_on > today ||
        typeof request_key !== 'string' || !uuidPattern.test(request_key)) {
      return res.status(400).json({ success: false, message: '날짜, 내역과 금액을 확인해 주세요.' });
    }
    const ledger = await sequelize.transaction(async transaction => {
      await sequelize.query("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))", {
        replacements: { key: `petty-cash:${scope.tenant_id}:${scope.company_id}:${scope.custodian_id}` },
        transaction,
      });
      const current = await readLedger(scope, transaction);
      const [existing] = await sequelize.query<{ funding_voucher_id: number | null }>(`
        SELECT funding_voucher_id FROM petty_cash_expenses
        WHERE tenant_id = :tenant_id AND company_id = :company_id AND custodian_id = :custodian_id AND request_key = :request_key
      `, { replacements: { ...scope, request_key }, transaction, type: QueryTypes.SELECT });
      if (existing) return { status: 'saved' as const, ledger: { ...current, fundingVoucherId: existing.funding_voucher_id } };
      if (cents > Math.round(current.balance * 100)) {
        return { status: 'insufficient' as const, ledger: current };
      }
      let receipt = localReceipt;
      let receiptType = localReceiptType;
      if (!receipt) {
        const [upload] = await sequelize.query<{ receipt_data: Buffer; receipt_type: string }>(`
          DELETE FROM petty_cash_receipt_uploads
          WHERE id = :uploadId AND ${receiptScopeWhere} AND expires_at > NOW() AND receipt_data IS NOT NULL
          RETURNING receipt_data, receipt_type
        `, { replacements: { ...scope, uploadId }, transaction, type: QueryTypes.SELECT });
        if (!upload) return null;
        receipt = upload.receipt_data;
        receiptType = upload.receipt_type;
      }
      await sequelize.query(`
        INSERT INTO petty_cash_expenses
          (tenant_id, company_id, custodian_id, amount, description, spent_on, receipt_data, receipt_type, request_key, kind)
        VALUES ($tenant_id, $company_id, $custodian_id, $amount, $description, $spent_on, $receipt, $receiptType, $request_key, $kind)
      `, { bind: { ...scope, amount: cents / 100, description, spent_on, receipt, receiptType, request_key, kind }, transaction });
      return { status: 'saved' as const, ledger: await readLedger(scope, transaction) };
    });
    if (ledger?.status === 'insufficient') return res.status(409).json({
      success: false, code: 'PETTY_CASH_INSUFFICIENT_BALANCE', balance: ledger.ledger.balance,
      message: kind === 'return' ? '반환 금액이 현재 잔액을 초과합니다.' : '잔액이 부족합니다. 운영금을 추가로 신청하고 지급된 뒤 지출을 등록해 주세요.',
    });
    if (!ledger) return res.status(400).json({
      success: false, message: '휴대폰 증빙이 아직 업로드되지 않았거나 만료되었습니다. QR 코드를 다시 열어 주세요.',
    });
    return res.status(201).json({ success: true, data: ledger.ledger });
  } catch (error) {
    console.error('Petty Cash 사용 내역 등록 오류:', error);
    return res.status(500).json({ success: false, message: 'Petty Cash 사용 내역을 저장하지 못했습니다.' });
  }
}

export async function createPettyCashReceiptUpload(req: RequestWithUser, res: Response) {
  try {
    const scope = await getScope(req);
    if (!(scope.company_id > 0)) return res.status(400).json({ success: false, message: '회사를 선택해 주세요.' });
    const id = randomUUID();
    const token = randomBytes(32).toString('base64url');
    await sequelize.transaction(async transaction => {
      await sequelize.query('DELETE FROM petty_cash_receipt_uploads WHERE expires_at <= NOW()', { transaction });
      await sequelize.query(`
        INSERT INTO petty_cash_receipt_uploads (id, token_hash, tenant_id, company_id, custodian_id, expires_at)
        VALUES (:id, :tokenHash, :tenant_id, :company_id, :custodian_id, NOW() + INTERVAL '10 minutes')
      `, { replacements: { ...scope, id, tokenHash: hashUploadToken(token) }, transaction });
    });
    const localHost = /^(localhost|127\.0\.0\.1|::1)$/i.test(req.hostname || '');
    const lanHost = process.env.NODE_ENV === 'development' && localHost
      ? Object.entries(networkInterfaces())
          .filter(([name]) => !/virtual|vethernet|docker|loopback|vbox|wsl/i.test(name))
          .flatMap(([, addresses]) => addresses ?? [])
          .find(address => address.family === 'IPv4' && !address.internal &&
            /^(192\.168\.|10\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(address.address))
          ?.address
      : undefined;
    return res.set('Cache-Control', 'no-store').status(201).json({ success: true, data: { id, token, lanHost } });
  } catch (error) {
    console.error('Petty Cash QR 발급 오류:', error);
    return res.status(500).json({ success: false, message: '증빙 업로드 QR 코드를 발급하지 못했습니다.' });
  }
}

export async function getPettyCashReceiptUpload(req: RequestWithUser, res: Response) {
  try {
    const scope = await getScope(req);
    const { id } = req.params;
    if (!uuidPattern.test(String(id))) return res.status(404).json({ success: false });
    const [upload] = await sequelize.query<{ receipt_type: string | null }>(`
      SELECT receipt_type FROM petty_cash_receipt_uploads
      WHERE id = :id AND ${receiptScopeWhere} AND expires_at > NOW()
    `, { replacements: { ...scope, id }, type: QueryTypes.SELECT });
    if (!upload) return res.status(404).json({ success: false, message: '업로드 QR 코드가 만료되었습니다.' });
    return res.set('Cache-Control', 'no-store').json({ success: true, data: { ready: Boolean(upload.receipt_type) } });
  } catch (error) {
    console.error('Petty Cash QR 상태 조회 오류:', error);
    return res.status(500).json({ success: false, message: '업로드 상태를 확인할 수 없습니다.' });
  }
}

export async function uploadPettyCashReceiptByToken(req: Request, res: Response) {
  try {
    const token = req.body?.token;
    const receipt = req.file?.buffer;
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token) || !receipt?.length) {
      return res.status(400).json({ success: false, message: '유효한 QR 코드와 증빙 파일이 필요합니다.' });
    }
    const receiptType = identifyReceipt(receipt);
    if (!receiptType) {
      return res.status(400).json({ success: false, message: '증빙은 PDF, JPG, PNG 파일만 업로드할 수 있습니다.' });
    }
    const [upload] = await sequelize.query<{ id: string }>(`
      UPDATE petty_cash_receipt_uploads SET receipt_data = $receipt, receipt_type = $receiptType
      WHERE token_hash = $tokenHash AND expires_at > NOW() AND receipt_data IS NULL
      RETURNING id
    `, { bind: { receipt, receiptType, tokenHash: hashUploadToken(token) }, type: QueryTypes.SELECT });
    if (!upload) {
      return res.status(410).json({ success: false, message: '이미 사용했거나 만료된 QR 코드입니다.' });
    }
    return res.json({ success: true });
  } catch (error) {
    console.error('Petty Cash QR 증빙 업로드 오류:', error);
    return res.status(500).json({ success: false, message: '증빙을 업로드하지 못했습니다.' });
  }
}

export async function downloadPettyCashReceipt(req: RequestWithUser, res: Response) {
  try {
    let scope = await getScope(req);
    const id = Number(req.params.id);
    if (req.query.voucher_id != null) {
      const voucherId = Number(req.query.voucher_id);
      if (!Number.isSafeInteger(voucherId) || voucherId <= 0) {
        return res.status(404).json({ success: false, message: '지출 증빙을 찾을 수 없습니다.' });
      }
      const voucher = await ExpenseReport.findOne({ where: {
        id: voucherId, tenant_id: scope.tenant_id, is_active: true,
        ...(req.user.role === 'root' || req.user.role === 'audit' ? {} : { company_id: req.user.company_id }),
      } });
      const meta = voucher?.items?.meta;
      const reportRows: unknown = meta?.pettyCashSpendingReport?.rows;
      const isLinked = Number(meta?.pettyCashExpenseId) === id ||
        (Array.isArray(reportRows) && reportRows.some(row => row?.id === id && row?.hasReceipt === true));
      if (!voucher || !isLinked ||
          !([voucher.requester_id, voucher.current_approver_id, Number(meta.approvedById)].includes(scope.custodian_id) ||
            ['root', 'audit', 'admin'].includes(String(req.user.role)) || req.user.is_payment_officer)) {
        return res.status(404).json({ success: false, message: '지출 증빙을 찾을 수 없습니다.' });
      }
      scope = { ...scope, company_id: voucher.company_id, custodian_id: voucher.requester_id };
    }
    if (!Number.isSafeInteger(id) || id <= 0 || !(scope.company_id > 0)) {
      return res.status(404).json({ success: false, message: '지출 증빙을 찾을 수 없습니다.' });
    }
    const [receipt] = await sequelize.query<{ receipt_data: Buffer; receipt_type: string }>(`
      SELECT receipt_data, receipt_type FROM petty_cash_expenses
      WHERE id = :id AND tenant_id = :tenant_id AND company_id = :company_id AND custodian_id = :custodian_id
        AND receipt_data IS NOT NULL
    `, { replacements: { ...scope, id }, type: QueryTypes.SELECT });
    const extension = receipt && receiptExtensions[receipt.receipt_type];
    if (!extension) return res.status(404).json({ success: false, message: '지출 증빙을 찾을 수 없습니다.' });
    res.attachment(`petty-cash-${id}.${extension}`);
    return res.set({ 'Content-Type': receipt.receipt_type, 'Cache-Control': 'private, no-store' }).send(receipt.receipt_data);
  } catch (error) {
    console.error('Petty Cash 증빙 다운로드 오류:', error);
    return res.status(500).json({ success: false, message: '지출 증빙을 불러오지 못했습니다.' });
  }
}
