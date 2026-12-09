import type { Transaction } from 'sequelize';
import { RecurringBoardClient, RecurringTaskAssignment } from '../models';
import { inheritRecurringTemplateAssignments } from './recurringTemplateAssignments';

jest.mock('../models', () => ({
  RecurringBoardClient: { findAll: jest.fn() },
  RecurringTaskAssignment: { findAll: jest.fn(), bulkCreate: jest.fn() },
  RecurringTaskTemplate: {},
}));

test('inherits each customer’s unambiguous defaults for new templates only', async () => {
  const board = { id: 1, tenant_id: 2, company_id: 3 };
  const transaction = {} as Transaction;
  (RecurringBoardClient.findAll as jest.Mock).mockResolvedValue([
    { customer_id: 10 }, { customer_id: 20 }, { customer_id: 30 },
  ]);
  (RecurringTaskAssignment.findAll as jest.Mock).mockResolvedValue([
    { customer_id: 10, assigned_user_id: 7, reviewer_user_id: 8 },
    { customer_id: 10, assigned_user_id: 7, reviewer_user_id: null },
    { customer_id: 20, assigned_user_id: 9, reviewer_user_id: 8 },
    { customer_id: 20, assigned_user_id: 11, reviewer_user_id: 8 },
    { customer_id: 40, assigned_user_id: 7, reviewer_user_id: 8 },
  ]);

  await inheritRecurringTemplateAssignments(board, [21, 22], 5, transaction);

  expect(RecurringTaskAssignment.bulkCreate).toHaveBeenCalledWith([
    expect.objectContaining({ customer_id: 10, template_id: 21, assigned_user_id: 7, reviewer_user_id: 8 }),
    expect.objectContaining({ customer_id: 10, template_id: 22, assigned_user_id: 7, reviewer_user_id: 8 }),
    expect.objectContaining({ customer_id: 20, template_id: 21, assigned_user_id: null, reviewer_user_id: 8 }),
    expect.objectContaining({ customer_id: 20, template_id: 22, assigned_user_id: null, reviewer_user_id: 8 }),
  ], { transaction });
});
