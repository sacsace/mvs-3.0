export interface TdsReference {
  section: string;
  code: string;
  en: string;
  ko: string;
  aliases?: string;
}

// Income-tax Rules, 2026, Form 140 section-code table, Gazette pages 2313–2315.
const currentReferences: TdsReference[] = [
  { section: '393(1) 1(i)', code: '1005', en: 'Insurance commission', ko: '보험 수수료', aliases: '194D 94D' },
  { section: '393(1) 1(ii)', code: '1006', en: 'Commission or brokerage', ko: '수수료·중개료', aliases: '194H 94H' },
  { section: '393(1) 2(ii).D(a)', code: '1008', en: 'Equipment and machinery rent', ko: '기계·장비 임대료', aliases: '194I 4IA' },
  { section: '393(1) 2(ii).D(b)', code: '1009', en: 'Land, building or furniture rent', ko: '토지·건물·가구 임대료', aliases: '194I 4IB' },
  { section: '393(1) 5(i)', code: '1019', en: 'Interest on securities', ko: '유가증권 이자', aliases: '193' },
  { section: '393(1) 5(iii)', code: '1022', en: 'Interest other than securities interest', ko: '유가증권 이자 외 이자', aliases: '194A 94A' },
  { section: '393(1) 6(i).D(a)', code: '1023', en: 'Contract work by an individual or HUF', ko: '개인·HUF 계약 용역', aliases: '194C 94C' },
  { section: '393(1) 6(i).D(b)', code: '1024', en: 'Contract work by a firm, company or other contractor', ko: '회사·파트너십 등 계약 용역', aliases: '194C 94C' },
  { section: '393(1) 6(iii).D(a)', code: '1026', en: 'Technical fees, specified film royalties or call centre payments', ko: '기술 용역료·영화 로열티·콜센터 대금', aliases: '194J 94J' },
  { section: '393(1) 6(iii).D(b)', code: '1027', en: 'Professional fees and specified other payments', ko: '전문 용역료 및 기타 지정 지급금', aliases: '194J 94J' },
  { section: '393(1) 6(iii).D(b)', code: '1028', en: 'Non-salary payments to company directors', ko: '회사 이사 보수(급여 제외)', aliases: '194J 94J' },
  { section: '393(1) 7', code: '1029', en: 'Dividends', ko: '배당금', aliases: '194' },
  { section: '393(1) 8(ii)', code: '1031', en: 'Purchase of goods', ko: '상품 구매', aliases: '194Q' },
  { section: '393(1) 8(iv)', code: '1033', en: 'Business or professional benefits', ko: '사업·전문직 관련 혜택', aliases: '194R' },
  { section: '393(1) 8(v)', code: '1035', en: 'E-commerce operator payments', ko: '전자상거래 운영자 지급금', aliases: '194O' },
];

// Income Tax Department-approved Form 26Q, Annexure 2.
const legacyReferences: TdsReference[] = [
  { section: '193', code: '193', en: 'Interest on securities', ko: '유가증권 이자' },
  { section: '194', code: '194', en: 'Dividends', ko: '배당금' },
  { section: '194A', code: '94A', en: 'Interest other than securities interest', ko: '유가증권 이자 외 이자' },
  { section: '194C', code: '94C', en: 'Contractors and subcontractors', ko: '계약·하도급 용역' },
  { section: '194D', code: '94D', en: 'Insurance commission', ko: '보험 수수료' },
  { section: '194H', code: '94H', en: 'Commission or brokerage', ko: '수수료·중개료' },
  { section: '194I(a)', code: '4IA', en: 'Equipment and machinery rent', ko: '기계·장비 임대료' },
  { section: '194I(b)', code: '4IB', en: 'Land, building or furniture rent', ko: '토지·건물·가구 임대료' },
  { section: '194J', code: '94J', en: 'Professional or technical fees', ko: '전문·기술 용역료' },
];

export const getTdsReferences = (date: string): TdsReference[] =>
  /^\d{4}-\d{2}-\d{2}$/.test(date) && date < '2026-04-01' ? legacyReferences : currentReferences;

export function filterTdsReferences(options: TdsReference[], query: string): TdsReference[] {
  const normalize = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  const needle = normalize(query);
  return options.filter((option) =>
    [option.section, option.code, option.en, option.ko, option.aliases ?? '']
      .some((text) => normalize(text).includes(needle))
  );
}
