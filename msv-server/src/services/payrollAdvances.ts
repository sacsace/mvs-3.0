import { Op, Sequelize, Transaction } from 'sequelize';
import { ExpenseReport, Payroll, PayrollPeriodLock } from '../models';
import { normalizePayrollPeriodInput } from './payrollBulkGeneration';

const cents = (amount: unknown) => Math.round((Number(amount) || 0) * 100);
type AdvancePlan = { expense_id: number; voucher_no: string; monthly: number; remaining: number };
const indiaMonth = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit'
});

export async function loadPayrollAdvances(
  tenantId: number, companyId: number, period: string, transaction: Transaction
) {
  const scope = { tenant_id: tenantId, company_id: companyId };
  const [expenses, payrolls, locks] = await Promise.all([
    ExpenseReport.findAll({
      where: { ...scope, status: 'paid', currency: 'INR', [Op.and]: Sequelize.literal("items -> 'meta' ->> 'salaryAdvance' = 'true'") },
      attributes: ['id', 'requester_id', 'items', 'paid_amount', 'total_amount', 'payment_completed_at'],
      order: [['payment_completed_at', 'ASC'], ['id', 'ASC']],
      transaction,
    }),
    Payroll.findAll({
      where: { ...scope, is_active: true, [Op.and]: Sequelize.literal("extra_fields -> 'salary_advance_installments' IS NOT NULL") },
      attributes: ['extra_fields', 'payroll_period'],
      transaction,
    }),
    PayrollPeriodLock.findAll({ where: scope, attributes: ['payroll_period'], transaction }),
  ]);

  const finalizedPeriods = new Set(locks.map(lock => normalizePayrollPeriodInput(lock.payroll_period)));
  const deducted = new Map<number, number>();
  for (const payroll of payrolls) {
    if (!finalizedPeriods.has(normalizePayrollPeriodInput(payroll.payroll_period))) continue;
    const installments = payroll.extra_fields?.salary_advance_installments;
    if (!Array.isArray(installments)) continue;
    for (const entry of installments) {
      const expenseId = Number(entry.expense_id);
      deducted.set(expenseId, (deducted.get(expenseId) ?? 0) + cents(entry.amount));
    }
  }

  const plans = new Map<number, AdvancePlan[]>();
  for (const expense of expenses) {
    if (!expense.payment_completed_at) continue;
    const parts = indiaMonth.formatToParts(expense.payment_completed_at);
    const paidMonth = `${parts.find(part => part.type === 'year')?.value}-${parts.find(part => part.type === 'month')?.value}`;
    if (period <= paidMonth) continue;
    const meta = (expense.items as any)?.meta ?? {};
    const monthly = cents(meta.salaryAdvanceMonthly);
    const remaining = Math.min(cents(expense.total_amount), cents(expense.paid_amount)) - (deducted.get(expense.id) ?? 0);
    if (monthly <= 0 || remaining <= 0) continue;
    const entries = plans.get(expense.requester_id) ?? [];
    entries.push({ expense_id: expense.id, voucher_no: String(meta.voucherNo ?? ''), monthly, remaining });
    plans.set(expense.requester_id, entries);
  }
  return plans;
}

export function calculateAdvanceInstallments(
  plans: AdvancePlan[],
  netPay: number,
  requested?: number
) {
  const limit = Math.max(0, Math.min(cents(netPay), requested === undefined ? Infinity : cents(requested)));
  let available = limit;
  const installments = [];
  for (const { expense_id, voucher_no, monthly, remaining } of plans) {
    if (available <= 0) break;
    const deduction = Math.min(requested === undefined ? monthly : remaining, remaining, available);
    if (deduction <= 0) continue;
    available -= deduction;
    installments.push({ expense_id, voucher_no, amount: deduction / 100, remaining: (remaining - deduction) / 100 });
  }
  return { installments, amount: (limit - available) / 100 };
}
