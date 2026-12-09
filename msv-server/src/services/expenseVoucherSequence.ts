import { QueryTypes, type Transaction } from 'sequelize';
import sequelize from '../config/database';

const indiaYear = new Intl.DateTimeFormat('en', { year: 'numeric', timeZone: 'Asia/Kolkata' });

/** Issued inside the same transaction as the new voucher, so a failed save consumes no number. */
export async function allocateExpenseVoucherNo(
  tenantId: number,
  companyId: number,
  companyCode: string,
  transaction: Transaction
): Promise<string> {
  const year = indiaYear.format(new Date());
  const scope = { tenantId, companyId, year };

  for (;;) {
    const [sequence] = await sequelize.query<{ last_number: string }>(`
      INSERT INTO expense_voucher_sequences (tenant_id, company_id, voucher_year, last_number)
      VALUES (:tenantId, :companyId, :year, 1)
      ON CONFLICT (tenant_id, company_id, voucher_year) DO UPDATE
      SET last_number = expense_voucher_sequences.last_number + 1
      RETURNING last_number
    `, { replacements: scope, transaction, type: QueryTypes.SELECT });
    const voucherNo = `PV-${year}-${companyCode}-${String(sequence.last_number).padStart(4, '0')}`;

    // Include soft-deleted rows and legacy displayed numbers, even after the counter reaches them.
    const [result] = await sequelize.query<{ reserved: boolean }>(`
      SELECT EXISTS (
        SELECT 1 FROM expense_reports
        WHERE tenant_id = :tenantId AND company_id = :companyId
          AND (expense_id = :voucherNo OR items -> 'meta' ->> 'voucherNo' = :voucherNo)
      ) AS reserved
    `, { replacements: { ...scope, voucherNo }, transaction, type: QueryTypes.SELECT });
    if (!result.reserved) return voucherNo;
  }
}
