import type { Response } from 'express';
import { Op } from 'sequelize';
import sequelize from '../../config/database';
import {
  Company, ExpenseReport, InventoryTransaction, Invoice, Product, User, WorkBoard, WorkBoardCard, WorkBoardMember,
} from '../../models';
import companyRoutes from '../../routes/companies';
import * as cache from '../../utils/redisCache';
import { schemaInitializer } from '../../utils/schemaInitializer';
import type { RequestWithUser } from '../../types';
import { getExpenseReports, getInvoices } from '../accountingController';
import { getInventoryReport } from '../inventoryController';
import { getWorkBoardCardContent, getWorkBoardDetail } from '../workBoardController';

jest.mock('../notificationController', () => ({ pushNotification: jest.fn() }));

const request = (query: Record<string, string> = {}, role = 'root') => ({
  params: { boardId: '3', cardId: '4' },
  query,
  user: { role, tenant_id: 1, id: 9, company_id: 2 },
}) as unknown as RequestWithUser;

const response = () => ({
  status: jest.fn().mockReturnThis(),
  json: jest.fn().mockReturnThis(),
});

afterEach(() => jest.restoreAllMocks());

test('company options limit fields and retain tenant and usage expiry checks', async () => {
  const handler = companyRoutes.stack.find((r: any) => r.route?.path === '/' && r.route.methods.get)!.route!.stack.slice(-1)[0].handle;
  jest.spyOn(cache, 'referenceCacheGet').mockResolvedValue(null);
  jest.spyOn(cache, 'referenceCacheSet').mockResolvedValue(undefined);
  const find = jest.spyOn(Company, 'findAll').mockResolvedValue([
    { id: 2, name: 'Current', tenant_id: 1, company_logo: 'omit' },
    { id: 5, name: 'Expired', tenant_id: 1, login_period_end: '2001-01-01' },
  ] as any);
  const res = response();
  await handler(request({ view: 'options' }, 'audit'), res as unknown as Response, jest.fn());
  expect(find).toHaveBeenCalledWith(expect.objectContaining({
    attributes: ['id', 'name', 'tenant_id', 'login_period_end'], where: { tenant_id: 1 },
  }));
  expect(res.json).toHaveBeenCalledWith({ success: true, data: [{ id: 2, name: 'Current', tenant_id: 1 }] });
});

test('board summaries retain search text and counts and defer original content to an authorized card read', async () => {
  jest.spyOn(sequelize, 'query').mockResolvedValue([[{}], {}] as any);
  jest.spyOn(sequelize.getQueryInterface(), 'describeTable').mockResolvedValue({
    description: {}, assignee_user_id: {}, board_color: {}, board_type: {}, position: {}, parent_id: {},
  } as any);
  const board = { id: 3, tenant_id: 1, company_id: 2 };
  const description = '<p>Searchable <img src="data:image/png;base64,YWJjZA=="> text</p>';
  const attachments = [{ storedName: 'proof.png' }];
  const card = { id: 4, description, attachments, comments: [{ id: 1, created_at: '2026-05-01' }] };
  jest.spyOn(WorkBoard, 'findByPk').mockResolvedValueOnce(board as any)
    .mockResolvedValueOnce({ ...board, lists: [{ cards: [{ ...card }] }] } as any)
    .mockResolvedValue(board as any);
  jest.spyOn(WorkBoardMember, 'findOne').mockResolvedValue(null);
  const read = jest.spyOn(WorkBoardCard, 'findByPk').mockResolvedValue(card as any);
  const res = response();
  await getWorkBoardDetail(request({ light: '1', view: 'summary' }), res as unknown as Response);
  const summary = res.json.mock.calls[0][0].data.lists[0].cards[0];
  expect(summary).toMatchObject({ detail_deferred: true, attachment_count: 1, comment_count: 1, has_unread_comments: true });
  expect(summary.description).toContain('Searchable');
  expect(summary.description).not.toContain('base64');
  expect(summary.attachments).toBeUndefined();
  expect(summary.comments).toBeUndefined();
  await getWorkBoardCardContent(request({}, 'user'), res as unknown as Response);
  expect(res.status).toHaveBeenCalledWith(404);
  expect(read).not.toHaveBeenCalled();
  await getWorkBoardCardContent(request(), res as unknown as Response);
  expect(read).toHaveBeenCalledWith(4, expect.objectContaining({
    include: [expect.objectContaining({ where: { board_id: 3 }, required: true })],
  }));
  expect(res.json).toHaveBeenLastCalledWith({ success: true, data: card });
});

test('concurrent schema checks share one attempt and retry failures', async () => {
  const prepare = jest.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined);
  const ensure = schemaInitializer('test', prepare);
  await Promise.all([ensure(), ensure()]);
  expect(prepare).toHaveBeenCalledTimes(1);
  await ensure();
  await ensure();
  expect(prepare).toHaveBeenCalledTimes(2);
});

test('report rows share the product query and summary skips transaction work', async () => {
  const query = jest.spyOn(sequelize, 'query').mockResolvedValue([] as any);
  const products = [{ id: 7, name: 'Product', stock_quantity: '2', unit_price: '25', min_stock_level: 3 }];
  const getProducts = jest.spyOn(Product, 'findAll').mockResolvedValue(products as any);
  const getTransactions = jest.spyOn(InventoryTransaction, 'findAll').mockResolvedValue([]);
  const res = response();
  await getInventoryReport(request({ view: 'summary' }), res as unknown as Response);
  expect(query).not.toHaveBeenCalled();
  expect(getTransactions).not.toHaveBeenCalled();
  expect(res.json.mock.calls[0][0].data.products).toBeUndefined();
  await getInventoryReport(request({ view: 'products', company_id: '5' }), res as unknown as Response);
  expect(getProducts).toHaveBeenCalledTimes(2);
  expect(getProducts).toHaveBeenLastCalledWith(expect.objectContaining({
    where: { tenant_id: 1, company_id: 5, status: 'active' },
  }));
  expect(res.json.mock.calls[1][0].data).toMatchObject({ products, stats: { totalValue: 50, lowStockItems: 1 } });
});

test('expense list batches missing labels and dashboard omits private report details', async () => {
  const original = {
    company_id: 2, requester_id: 8, requester_department: 'Original', requester_position: 'Lead',
    items: { meta: { approvedById: 9, pettyCashSpendingReport: { private: true } } },
    attachments: [{ path: 'private.pdf', invoiceType: 'tax' }],
  };
  jest.spyOn(ExpenseReport, 'findAll').mockResolvedValue([
    original, { requester_id: 7 }, { requester_id: 7 },
  ] as any);
  const lookup = jest.spyOn(User, 'findAll').mockResolvedValue([
    { id: 7, department: 'Finance', positionEntity: { name: 'Manager' } },
  ] as any);
  const res = response();
  await getExpenseReports(request(), res as unknown as Response);
  expect(lookup).toHaveBeenCalledTimes(1);
  expect((lookup.mock.calls[0][0] as any).where.id[Op.in]).toEqual([7]);
  expect(res.json.mock.calls[0][0].data[0].requester_department).toBe('Original');
  expect(res.json.mock.calls[0][0].data[1]).toMatchObject({ requester_department: 'Finance', requester_position: 'Manager' });
  await getExpenseReports(request({ view: 'dashboard' }), res as unknown as Response);
  expect(lookup).toHaveBeenCalledTimes(1);
  const row = res.json.mock.calls[1][0].data[0];
  expect(row.items).toBeUndefined();
  expect(row.itemMeta.approvedById).toBe(9);
  expect(row.attachments).toEqual([{ invoiceType: 'tax' }]);
});

test('regular invoice pages filter without narrowing the company-wide summary', async () => {
  jest.spyOn(sequelize, 'query').mockResolvedValue([] as any);
  const page = jest.spyOn(Invoice, 'findAndCountAll').mockResolvedValue({ count: 18, rows: [] } as any);
  const totals = jest.spyOn(Invoice, 'findAll').mockResolvedValue([
    { payment_status: 'paid', count: '15' },
    { payment_status: 'pending', approval_status: 'pending_approval', count: '20' },
  ] as any);
  const res = response();
  await getInvoices(request({ view: 'regularList', company_id: '2', page: '2', limit: '15', tab: 'pending',
    payment_status: 'pending', search: '50%_off' }), res as unknown as Response);
  const options = page.mock.calls[0][0] as any;
  expect(options).toMatchObject({ limit: 15, offset: 15, where: { company_id: 2, approver_user_id: 9, payment_status: 'pending' } });
  expect(options.where[Op.and][0][Op.or][1]['$customer.name$'][Op.iLike]).toBe('%50\\%\\_off%');
  expect((totals.mock.calls[0][0] as any).where.approver_user_id).toBeUndefined();
  expect(res.json.mock.calls[0][0]).toMatchObject({
    pagination: { total: 18, totalPages: 2 },
    listStats: { total: 35, paid: 15, pendingPayment: 20, pendingApproval: 20 },
  });
});

test('invoice query includes the customer in search and keeps the assigned customer restriction', async () => {
  const scope = jest.requireActual('../../services/workAssigneeScope');
  jest.spyOn(scope, 'resolveAssignedClientScope').mockResolvedValue({
    enforced: true, customerIds: [42], partnerNamesNormalized: [], partnerIds: [],
  });
  const sql: string[] = [];
  jest.spyOn(sequelize, 'query').mockImplementation((async (statement: string) => {
    sql.push(statement);
    if (statement.includes(' AS "customer.id"') && !statement.includes('invoice_number')) {
      return [{ id: 13, customer_id: 42 }, { id: 14, customer_id: 19 }];
    }
    if (/count\(/i.test(statement) && !statement.includes('GROUP BY')) return { count: 1 };
    return [];
  }) as any);
  const res = response();
  await getInvoices(request({ view: 'regularList', tab: 'requested', search: 'client', limit: '15' }, 'user'), res as unknown as Response);
  expect(res.json.mock.calls[0][0].success).toBe(true);
  const page = sql.find(statement => statement.includes('LIMIT 15'));
  expect(page).toContain('"customer"."name" ILIKE');
  expect(page).toContain('"created_by" IS NULL');
  expect(page).toContain('"created_by" = 9');
  expect(page).toContain('"id" IN (13)');
  expect(page).not.toContain('gst_einvoice_payload');
  expect(sql.find(statement => statement.includes('GROUP BY'))).toContain('"id" IN (13)');
});
