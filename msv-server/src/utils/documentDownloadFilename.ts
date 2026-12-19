import { promises as fs } from 'node:fs';
import path from 'path';
import { getUploadRoot } from './uploadPath';

/** OS 금지 문자 치환 (파일명 조각용) */
export function sanitizeFilenamePart(
  value: string,
  options?: { fallback?: string; maxLength?: number }
): string {
  const fallback = options?.fallback ?? 'file';
  const maxLength = options?.maxLength ?? 80;
  const cleaned = String(value || '')
    .trim()
    .replace(/\bprivate\s+limited\b\.?/gi, '')
    .replace(/\bprivate\s+ltd\.?\b/gi, '')
    .replace(/\bpvt\.?\s*ltd\.?\b/gi, '')
    .replace(/\bpvt\.?\s*limited\b/gi, '')
    .replace(/[\\/:*?"<>|]+/g, '_')
    // Control characters are intentionally removed from untrusted download filenames.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/_+/g, '_')
    .replace(/^[.\s_]+|[.\s_]+$/g, '')
    .replace(/[,\s]+$/g, '');
  return Array.from(cleaned).slice(0, maxLength).join('').trim() || fallback;
}

/** yyyyMMdd (로컬 기준) */
export function formatDownloadDateToken(date?: Date | string | null): string {
  let d: Date;
  if (date instanceof Date) {
    d = date;
  } else if (typeof date === 'string' && date.trim()) {
    const parsed = new Date(date.includes('T') ? date : `${date.trim().slice(0, 10)}T00:00:00`);
    d = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  } else {
    d = new Date();
  }
  if (Number.isNaN(d.getTime())) d = new Date();
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('');
}

export type DocumentDownloadCode = 'PV' | 'PI' | 'RT' | 'RI' | 'Invoice' | 'REF';

/**
 * 표준 패턴: `yyyyMMdd_{Code} (회사명) (세부사항).ext`
 * 예: `20260905_PI (Minsub Ventures) (AMC).pdf`
 */
export function buildDocumentDownloadFilename(options: {
  code: DocumentDownloadCode;
  companyName?: string | null;
  detail?: string | null;
  date?: Date | string | null;
  extension?: string;
  companyMaxLength?: number;
  detailMaxLength?: number;
}): string {
  const ymd = formatDownloadDateToken(options.date);
  const company = sanitizeFilenamePart(String(options.companyName || ''), {
    fallback: 'Company',
    maxLength: options.companyMaxLength ?? 60,
  });
  const detail = sanitizeFilenamePart(String(options.detail || ''), {
    fallback: options.code,
    maxLength: options.detailMaxLength ?? 40,
  });
  const fit = (value: string) => {
    let output = '';
    for (const character of value) {
      if (Buffer.byteLength(output + character) > 100) break;
      output += character;
    }
    return output.trimEnd();
  };
  const base = `${ymd}_${options.code} (${fit(company)}) (${fit(detail)})`;
  const ext = String(options.extension || '')
    .replace(/^\./, '')
    .replace(/[^a-z0-9]/gi, '')
    .slice(0, 8)
    .toLowerCase();
  return ext ? `${base}.${ext}` : base;
}

/**
 * multer가 저장한 임시 파일을 표준명으로 개명하고,
 * DB에 넣을 상대경로 `expense-receipts/...` 를 반환한다.
 * Tax Invoice → RI, Proforma / 인보이스 없음 → PI
 */
export async function finalizeExpenseReceiptFilename(options: {
  multerFilename: string;
  companyName?: string | null;
  detail?: string | null;
  date?: Date | string | null;
  originalName?: string | null;
  /** Tax Invoice면 'RI', Proforma·인보이스 없음은 'PI' */
  code?: DocumentDownloadCode;
}): Promise<{ relativePath: string; absolutePath: string; filename: string }> {
  const subdir = 'expense-receipts';
  const dirAbs = path.join(getUploadRoot(), subdir);
  const srcAbs = path.join(dirAbs, options.multerFilename);

  const fromOriginal = path.extname(String(options.originalName || ''));
  const fromMulter = path.extname(options.multerFilename);
  const rawExt = (fromOriginal || fromMulter || '.bin').replace(/^\./, '').toLowerCase() || 'bin';
  const ext = rawExt === 'jpeg' ? 'jpg' : rawExt;

  const code: DocumentDownloadCode =
    options.code === 'REF' || options.code === 'RI' || options.code === 'PI' || options.code === 'RT' || options.code === 'Invoice'
      ? options.code
      : 'PI';

  const desired = buildDocumentDownloadFilename({
    code,
    companyName: options.companyName,
    detail: options.detail,
    date: options.date,
    extension: ext,
  });
  const suffix = path.extname(desired);
  const stem = path.basename(desired, suffix);
  for (let n = 1; n <= 999; n += 1) {
    const filename = n === 1 ? desired : `${stem} (${n})${suffix}`;
    const absolutePath = path.join(dirAbs, filename);
    try {
      await fs.link(srcAbs, absolutePath);
      return { relativePath: `${subdir}/${filename}`, absolutePath, filename };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
  }
  throw new Error('Could not allocate a unique receipt filename');
}
