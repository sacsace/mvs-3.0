import { QueryTypes, type Transaction } from 'sequelize';
import sequelize from '../config/database';

export function pettyCashRecipientId(expense: { requester_id?: unknown; items?: any }) {
  const id = Number(expense.items?.meta?.advanceRecipientId);
  return Number.isInteger(id) && id > 0 && id <= 2147483647 ? id : Number(expense.requester_id);
}

export const pettyCashRecipientSql = `CASE
  WHEN (items -> 'meta' ->> 'advanceRecipientId') ~ '^[1-9][0-9]{0,9}$' THEN
    CASE WHEN (items -> 'meta' ->> 'advanceRecipientId')::bigint <= 2147483647
      THEN (items -> 'meta' ->> 'advanceRecipientId')::integer ELSE requester_id END
  ELSE requester_id END`;

export function canViewVoucherPettyCashSpending(
  expense: { requester_id?: unknown; current_approver_id?: unknown; cc_user_ids?: unknown; items?: any },
  user: { id?: unknown; role?: unknown; is_payment_officer?: boolean },
) {
  const id = Number(user.id);
  if (!Number.isSafeInteger(id) || id <= 0) return false;
  const referenceIds = Array.isArray(expense.cc_user_ids) ? expense.cc_user_ids : [];
  return ['root', 'audit', 'admin'].includes(String(user.role)) || user.is_payment_officer === true ||
    [expense.requester_id, pettyCashRecipientId(expense), expense.current_approver_id, expense.items?.meta?.approvedById, ...referenceIds]
      .some(value => Number(value) === id);
}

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
      WHERE tenant_id = :tenantId AND company_id = :companyId AND (${pettyCashRecipientSql}) = :requesterId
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
