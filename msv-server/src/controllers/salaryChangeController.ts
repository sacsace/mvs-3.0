import { Op } from 'sequelize';
import { User, Position, SalaryChangeRequest } from '../models';

export function normalizeSalaryAmount(value: unknown): number | null {
  if (value === undefined || value === null || value === '') return null;
  const n = typeof value === 'number' ? value : parseFloat(String(value).replace(/,/g, ''));
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 100) / 100;
}

export function salariesEqual(left: unknown, right: unknown): boolean {
  return normalizeSalaryAmount(left) === normalizeSalaryAmount(right);
}

function displayName(user: { username?: string; userid?: string } | null | undefined): string {
  return String(user?.username || user?.userid || '').trim();
}

function mapChangeRow(row: any) {
  const json = row.toJSON ? row.toJSON() : row;
  return {
    id: json.id,
    user_id: json.user_id,
    employee_name: displayName(json.employee),
    previous_salary: normalizeSalaryAmount(json.previous_salary),
    requested_salary: normalizeSalaryAmount(json.requested_salary),
    status: json.status,
    requested_by: json.requested_by,
    requester_name: displayName(json.requester),
    approver_id: json.approver_id,
    approver_name: displayName(json.approver),
    decided_by: json.decided_by,
    decider_name: displayName(json.decider),
    decided_at: json.decided_at,
    rejection_reason: json.rejection_reason || '',
    created_at: json.created_at,
  };
}

const changeIncludes = [
  { model: User, as: 'employee', attributes: ['id', 'username', 'userid'] },
  { model: User, as: 'requester', attributes: ['id', 'username', 'userid'] },
  { model: User, as: 'approver', attributes: ['id', 'username', 'userid'] },
  { model: User, as: 'decider', attributes: ['id', 'username', 'userid'] },
];

export async function listSalaryApprovers(companyId: number, tenantId: number, requesterId: number) {
  const scope = { tenant_id: tenantId, company_id: companyId };
  const [employees, positions] = await Promise.all([
    User.findAll({
      where: { ...scope, status: 'active' },
      attributes: ['id', 'username', 'userid', 'role', 'is_payment_officer', 'position_id', 'position'],
      order: [['username', 'ASC']],
    }),
    Position.findAll({ where: { ...scope, is_active: true }, attributes: ['id', 'name', 'sort_order'] }),
  ]);
  const byId = new Map(positions.map(position => [position.id, position.sort_order]));
  const byName = new Map(positions.map(position => [position.name.trim().toLowerCase(), position.sort_order]));
  const getRank = (employee: User) => byId.get(Number(employee.position_id))
    ?? byName.get(String(employee.position ?? '').trim().toLowerCase());
  const requester = employees.find(employee => employee.id === requesterId);
  const requesterRank = requester ? getRank(requester) : undefined;
  if (requesterRank == null) return [];

  const eligible = employees.filter(employee => {
    const rank = getRank(employee);
    return employee.id !== requesterId && employee.role !== 'audit' && rank != null && rank < requesterRank;
  });
  return eligible.map(row => ({
    id: row.id,
    name: displayName(row),
    role: row.role,
    is_payment_officer: Boolean(row.is_payment_officer),
  }));
}

export async function isEligibleSalaryApprover(
  approverId: number,
  companyId: number,
  tenantId: number,
  requesterId: number
) {
  if (!Number.isSafeInteger(approverId) || approverId <= 0 || approverId === requesterId) return false;
  const eligible = await listSalaryApprovers(companyId, tenantId, requesterId);
  return eligible.some(row => row.id === approverId);
}

export async function recordInitialSalary(user: {
  id: number;
  tenant_id: number;
  company_id: number;
  salary?: unknown;
}, actorId: number) {
  const amount = normalizeSalaryAmount(user.salary);
  if (amount == null) return;
  await (SalaryChangeRequest as any).create({
    tenant_id: user.tenant_id,
    company_id: user.company_id,
    user_id: user.id,
    previous_salary: null,
    requested_salary: amount,
    status: 'approved',
    requested_by: actorId,
    approver_id: actorId,
    decided_by: actorId,
    decided_at: new Date(),
  });
}

export async function recordApprovedSalaryChange(input: {
  user: { id: number; tenant_id: number; company_id: number; salary?: unknown };
  actorId: number;
  nextSalary: number | null;
}) {
  const previous = normalizeSalaryAmount(input.user.salary);
  await (SalaryChangeRequest as any).update(
    { status: 'cancelled', decided_at: new Date(), decided_by: input.actorId },
    { where: { user_id: input.user.id, status: 'pending' } }
  );
  return (SalaryChangeRequest as any).create({
    tenant_id: input.user.tenant_id,
    company_id: input.user.company_id,
    user_id: input.user.id,
    previous_salary: previous,
    requested_salary: input.nextSalary,
    status: 'approved',
    requested_by: input.actorId,
    approver_id: input.actorId,
    decided_by: input.actorId,
    decided_at: new Date(),
  });
}

export async function queueSalaryChange(input: {
  user: { id: number; tenant_id: number; company_id: number; salary?: unknown };
  actorId: number;
  nextSalary: number | null;
  approverId: number;
}) {
  const previous = normalizeSalaryAmount(input.user.salary);
  await (SalaryChangeRequest as any).update(
    { status: 'cancelled', decided_at: new Date(), decided_by: input.actorId },
    { where: { user_id: input.user.id, status: 'pending' } }
  );
  return (SalaryChangeRequest as any).create({
    tenant_id: input.user.tenant_id,
    company_id: input.user.company_id,
    user_id: input.user.id,
    previous_salary: previous,
    requested_salary: input.nextSalary,
    status: 'pending',
    requested_by: input.actorId,
    approver_id: input.approverId,
  });
}

export async function listSalaryHistory(userId: number, tenantId: number, companyId?: number) {
  const where: Record<string, unknown> = { user_id: userId, tenant_id: tenantId };
  if (companyId) where.company_id = companyId;
  const rows = await (SalaryChangeRequest as any).findAll({
    where,
    include: changeIncludes,
    order: [['created_at', 'DESC']],
  });
  return rows.map(mapChangeRow);
}

export async function listPendingSalaryChanges(actor: { id: number; role: string; tenant_id: number; company_id: number }, assignedOnly = false) {
  const where: Record<string, unknown> = { tenant_id: actor.tenant_id, status: 'pending' };
  if (assignedOnly || actor.role !== 'root') where.approver_id = actor.id;
  if (actor.role !== 'root') where.company_id = actor.company_id;
  const rows = await (SalaryChangeRequest as any).findAll({
    where,
    include: changeIncludes,
    order: [['created_at', 'ASC']],
  });
  return rows.map(mapChangeRow);
}

export async function decideSalaryChange(input: {
  changeId: number;
  actor: { id: number; role: string; tenant_id: number };
  action: 'approve' | 'reject';
  reason?: string;
}) {
  if (input.actor.role === 'audit') {
    return { ok: false as const, status: 403, message: 'This account has read-only access.' };
  }
  const row = await (SalaryChangeRequest as any).findOne({
    where: { id: input.changeId, tenant_id: input.actor.tenant_id, status: 'pending' },
  });
  if (!row) return { ok: false as const, status: 404, message: '승인 대기 중인 급여 변경이 없습니다.' };
  const isAssignee = Number(row.approver_id) === Number(input.actor.id);
  const isRoot = input.actor.role === 'root';
  if (!isAssignee && !isRoot) {
    return { ok: false as const, status: 403, message: '이 급여 변경은 지정된 담당자만 승인할 수 있습니다.' };
  }
  if (Number(row.requested_by) === Number(input.actor.id) && !isRoot) {
    return { ok: false as const, status: 403, message: '본인이 요청한 급여 변경은 승인할 수 없습니다.' };
  }

  if (input.action === 'approve') {
    const employee = await (User as any).findByPk(row.user_id);
    if (!employee) return { ok: false as const, status: 404, message: '사용자를 찾을 수 없습니다.' };
    await employee.update({ salary: normalizeSalaryAmount(row.requested_salary) });
    await row.update({
      status: 'approved',
      decided_by: input.actor.id,
      decided_at: new Date(),
      rejection_reason: null,
    });
  } else {
    await row.update({
      status: 'rejected',
      decided_by: input.actor.id,
      decided_at: new Date(),
      rejection_reason: String(input.reason || '').trim().slice(0, 500) || null,
    });
  }

  const fresh = await (SalaryChangeRequest as any).findByPk(row.id, { include: changeIncludes });
  return { ok: true as const, data: mapChangeRow(fresh) };
}
