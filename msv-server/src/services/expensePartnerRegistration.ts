import { Transaction } from 'sequelize';
import { Company, Partner, PartnerGstNumber } from '../models';
import { normalizePartnerCompanyName } from '../utils/partnerCompanyName';
import { isPlausibleGstin } from './gstEInvoiceService';

export class ExpensePartnerRegistrationError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export async function registerExpensePartner(
  meta: Record<string, unknown>,
  tenantId: number,
  companyId: number,
  transaction: Transaction
) {
  const read = (key: string, maxLength: number) => {
    const value = typeof meta[key] === 'string' ? (meta[key] as string).trim() : '';
    if (value.length > maxLength) {
      throw new ExpensePartnerRegistrationError(400, '협력업체 입력 항목의 길이를 확인하세요.');
    }
    return value;
  };
  const name = normalizePartnerCompanyName(read('newPartnerName', 200));
  const pan = read('partnerPan', 50).toUpperCase();
  const gstin = read('gstNumber', 15).toUpperCase();
  const accountHolder = read('acHolder', 120);
  const bankName = read('bank', 100);
  const accountNumber = read('accountNumber', 50).replace(/\s/g, '');
  const ifsc = read('ifsc', 50).toUpperCase();
  const email = read('partnerEmail', 255);
  if (!name || name.length > 200) {
    throw new ExpensePartnerRegistrationError(400, '신규 협력업체명을 입력하세요.');
  }
  if (accountNumber && !/^\d+$/.test(accountNumber)) {
    throw new ExpensePartnerRegistrationError(400, '계좌 번호는 숫자로 입력하세요.');
  }
  if ((gstin && !isPlausibleGstin(gstin)) || (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
    throw new ExpensePartnerRegistrationError(400, '협력업체 GST 번호 또는 이메일을 확인하세요.');
  }

  // Serialize registrations from expenses within the same company.
  const company = await Company.findOne({
    where: { id: companyId, tenant_id: tenantId },
    transaction,
    lock: transaction.LOCK.UPDATE,
  });
  if (!company) throw new ExpensePartnerRegistrationError(400, '전표의 회사를 찾을 수 없습니다.');

  const partnerScope = { tenant_id: tenantId, company_id: companyId, is_active: true };
  const partners = await Partner.findAll({
    where: partnerScope,
    attributes: ['id', 'company_name', 'pan_number'],
    include: [{ model: PartnerGstNumber, as: 'gstNumbers', attributes: ['gst_number'], where: { is_active: true }, required: false }],
    transaction,
  });
  const duplicate = partners.some((partner) =>
    normalizePartnerCompanyName(partner.company_name).toLowerCase() === name.toLowerCase() ||
    (pan && String(partner.pan_number || '').trim().toUpperCase() === pan) ||
    (gstin && (partner.get('gstNumbers') as PartnerGstNumber[] | undefined)?.some(
      (record) => record.gst_number.trim().toUpperCase() === gstin
    ))
  );
  if (duplicate) {
    throw new ExpensePartnerRegistrationError(409, '이미 등록된 협력업체입니다. 검색 목록에서 기존 업체를 선택하세요.');
  }

  const partner = await Partner.create({
    tenant_id: tenantId,
    company_id: companyId,
    company_name: name,
    business_number: '-',
    pan_number: pan || undefined,
    representative: read('partnerRepresentative', 100) || undefined,
    phone: read('partnerPhone', 50) || undefined,
    email,
    address: read('partnerAddress', 10000) || undefined,
    account_holder: accountHolder || undefined,
    bank_name: bankName || undefined,
    account_number: accountNumber || undefined,
    bank_ifsc: ifsc || undefined,
  }, { transaction });
  if (gstin) {
    await PartnerGstNumber.create({ partner_id: partner.id, gst_number: gstin }, { transaction });
  }
  return partner;
}
