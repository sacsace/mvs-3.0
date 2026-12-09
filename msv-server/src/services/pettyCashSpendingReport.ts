import { QueryTypes, type Transaction } from 'sequelize';
import sequelize from '../config/database';

export async function readPettyCashSpendingReport(
  tenantId: number, companyId: number, requesterId: number, transaction?: Transaction
) {
  const replacements = { tenantId, companyId, requesterId };
  const [period] = await sequelize.query<{ paid_at: Date | null; start: string | null; end: string }>(`
    SELECT paid_at, (paid_at AT TIME ZONE 'Asia/Kolkata')::date::text AS start,
      (NOW() AT TIME ZONE 'Asia/Kolkata')::date::text AS end
    FROM (
      SELECT MAX(payment_completed_at) AS paid_at
      FROM expense_reports
      WHERE tenant_id = :tenantId AND company_id = :companyId AND requester_id = :requesterId
        AND is_active = TRUE AND currency = 'INR' AND paid_amount > 0
        AND COALESCE(items -> 'meta' ->> 'formType', items -> 'meta' ->> 'form_type') = 'petty_cash'
        AND NULLIF(items -> 'meta' ->> 'pettyCashExpenseId', '') IS NULL
    ) AS funding
  `, { replacements, type: QueryTypes.SELECT, transaction });
  const rows = await sequelize.query<{
    id: number; date: string; amount: string; description: string; hasReceipt: boolean;
  }>(`
    SELECT id, spent_on::text AS date, amount, description, receipt_type IS NOT NULL AS "hasReceipt"
    FROM petty_cash_expenses
    WHERE tenant_id = :tenantId AND company_id = :companyId AND custodian_id = :requesterId
      AND kind = 'expense'
      AND (CAST(:paidAt AS timestamptz) IS NULL OR created_at >= CAST(:paidAt AS timestamptz))
    ORDER BY spent_on, created_at, id
  `, { replacements: { ...replacements, paidAt: period.paid_at }, type: QueryTypes.SELECT, transaction });
  return {
    start: period.start, end: period.end, rows,
    total: rows.reduce((sum, row) => sum + Math.round(Number(row.amount) * 100), 0) / 100,
  };
}
