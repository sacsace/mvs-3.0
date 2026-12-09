import type { Transaction } from 'sequelize';
import { RecurringBoardClient, RecurringTaskAssignment, RecurringTaskTemplate } from '../models';

export async function inheritRecurringTemplateAssignments(
  board: { id: number; tenant_id: number; company_id: number },
  templateIds: number[],
  createdBy: number,
  transaction: Transaction
): Promise<void> {
  if (!templateIds.length) return;

  const scope = { board_id: board.id, tenant_id: board.tenant_id, company_id: board.company_id, is_active: true };
  const [clients, assignments] = await Promise.all([
    RecurringBoardClient.findAll({ where: scope, attributes: ['customer_id'], transaction }),
    RecurringTaskAssignment.findAll({
      where: scope,
      attributes: ['customer_id', 'assigned_user_id', 'reviewer_user_id'],
      include: [{
        model: RecurringTaskTemplate,
        as: 'template',
        attributes: [],
        where: scope,
        required: true,
      }],
      transaction,
    }),
  ]);

  const byCustomer = new Map<number, { assignees: Set<number>; reviewers: Set<number> }>();
  for (const { customer_id } of clients) {
    byCustomer.set(customer_id, { assignees: new Set(), reviewers: new Set() });
  }
  for (const assignment of assignments) {
    const roles = byCustomer.get(assignment.customer_id);
    if (!roles) continue;
    if (assignment.assigned_user_id && assignment.assigned_user_id > 0) {
      roles.assignees.add(assignment.assigned_user_id);
    }
    if (assignment.reviewer_user_id && assignment.reviewer_user_id > 0) {
      roles.reviewers.add(assignment.reviewer_user_id);
    }
  }

  // A role is a customer-wide default only when its existing values agree.
  const rows = Array.from(byCustomer).flatMap(([customerId, { assignees, reviewers }]) => {
    const assignedUserId = assignees.size === 1 ? [...assignees][0] : null;
    const reviewerUserId = reviewers.size === 1 ? [...reviewers][0] : null;
    if (assignedUserId == null && reviewerUserId == null) return [];
    return templateIds.map((templateId) => ({
      ...scope,
      customer_id: customerId,
      template_id: templateId,
      assigned_user_id: assignedUserId,
      reviewer_user_id: reviewerUserId,
      created_by: createdBy,
    }));
  });
  if (rows.length) await RecurringTaskAssignment.bulkCreate(rows, { transaction });
}
