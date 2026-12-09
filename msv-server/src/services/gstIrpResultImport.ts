import jwt from 'jsonwebtoken';
import type { GstEInvoiceNicPayload, IrpSuccessResult } from './gstEInvoiceService';

type JsonRecord = Record<string, unknown>;
const record = (value: unknown): JsonRecord | undefined =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as JsonRecord : undefined;

function records(value: unknown, depth = 0): JsonRecord[] {
  if (depth > 5) return [];
  if (Array.isArray(value)) return value.slice(0, 1000).flatMap(row => records(row, depth + 1));
  const row = record(value);
  if (!row) return [];
  const wrapped = row.Data ?? row.data;
  return row.SignedQRCode || row.signedQRCode || !wrapped ? [row] : records(wrapped, depth + 1);
}

function signedData(token: string, publicKey: string): JsonRecord | undefined {
  try {
    const envelope = record(jwt.verify(token, publicKey, { algorithms: ['RS256'] }));
    if (!envelope) return undefined;
    const data = envelope.data ?? envelope.Data;
    return typeof data === 'string' ? record(JSON.parse(data)) : record(data) ?? envelope;
  } catch {
    return undefined;
  }
}

function dateKey(value: unknown) {
  const date = String(value ?? '').trim().replace(/-/g, '/');
  const iso = /^(\d{4})\/(\d{2})\/(\d{2})$/.exec(date);
  return iso ? `${iso[3]}/${iso[2]}/${iso[1]}` : date;
}

export function verifyIrpResult(file: unknown, expected: GstEInvoiceNicPayload, publicKey: string): IrpSuccessResult {
  const matches: IrpSuccessResult[] = [];
  for (const row of records(file)) {
    const qr = row.SignedQRCode ?? row.signedQRCode;
    const irn = String(row.Irn ?? row.IRN ?? row.irn ?? '').toLowerCase();
    const status = String(row.Status ?? row.status ?? '').trim().toLowerCase();
    const rawAck = row.AckNo ?? row.ackNo;
    const ackNo = typeof rawAck === 'number' && !Number.isSafeInteger(rawAck) ? '' : String(rawAck ?? '');
    const ackDate = String(row.AckDt ?? row.ackDt ?? '').trim();
    if (typeof qr !== 'string' || qr.length > 8192 || !/^[a-f0-9]{64}$/.test(irn) ||
        /^(cnl|cancel\w*|fail\w*|error|inactive|0)$/.test(status) ||
        !/^\d{1,20}$/.test(ackNo) || !/^\d{2,4}[-/]\d{2}[-/]\d{2,4}(?:[ T].+)?$/.test(ackDate) || ackDate.length > 32) continue;

    const claims = signedData(qr, publicKey);
    if (!claims ||
        String(claims.Irn ?? claims.IRN ?? '').toLowerCase() !== irn ||
        claims.SellerGstin !== expected.SellerDtls.Gstin ||
        claims.BuyerGstin !== expected.BuyerDtls.Gstin ||
        claims.DocNo !== expected.DocDtls.No || claims.DocTyp !== expected.DocDtls.Typ ||
        dateKey(claims.DocDt) !== dateKey(expected.DocDtls.Dt) ||
        !Number.isFinite(Number(claims.TotInvVal)) ||
        Math.round(Number(claims.TotInvVal) * 100) !== Math.round(expected.ValDtls.TotInvVal * 100)) continue;

    const signedInvoice = row.SignedInvoice ?? row.signedInvoice;
    if (signedInvoice !== undefined && signedInvoice !== '') {
      const document = typeof signedInvoice === 'string' ? signedData(signedInvoice, publicKey) : undefined;
      const doc = record(document?.DocDtls);
      if (!document || !doc || doc.No !== expected.DocDtls.No || doc.Typ !== expected.DocDtls.Typ ||
          dateKey(doc.Dt) !== dateKey(expected.DocDtls.Dt) ||
          record(document.SellerDtls)?.Gstin !== expected.SellerDtls.Gstin ||
          record(document.BuyerDtls)?.Gstin !== expected.BuyerDtls.Gstin ||
          Math.round(Number(record(document.ValDtls)?.TotInvVal) * 100) !== Math.round(expected.ValDtls.TotInvVal * 100) ||
          (document.Irn !== undefined && String(document.Irn).toLowerCase() !== irn) ||
          (document.AckNo !== undefined && String(document.AckNo) !== ackNo) ||
          (document.AckDt !== undefined && String(document.AckDt) !== ackDate)) continue;
    }
    matches.push({ Irn: irn, AckNo: ackNo, AckDt: ackDate, SignedQRCode: qr });
  }

  if (matches.length !== 1) {
    throw new Error('송장 정보와 일치하는 유효한 IRP 서명 결과 한 건이 필요합니다. 발급 결과 JSON과 서버에 등록된 IRP 공개키를 확인해 주세요.');
  }
  return matches[0];
}
