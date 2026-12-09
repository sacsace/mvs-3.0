import type { Transaction } from 'sequelize';
import { Company, Partner, PartnerGstNumber } from '../models';
import { registerExpensePartner } from './expensePartnerRegistration';

jest.mock('../models', () => ({
  Company: { findOne: jest.fn() },
  Partner: { findAll: jest.fn(), create: jest.fn() },
  PartnerGstNumber: { create: jest.fn() },
}));
jest.mock('./gstEInvoiceService', () => ({ isPlausibleGstin: () => true }));

const transaction = { LOCK: { UPDATE: 'UPDATE' } } as unknown as Transaction;
const vendor = {
  newPartnerName: 'Example Pvt Ltd',
  acHolder: 'Example',
  bank: 'Bank',
  accountNumber: '0123 456',
  ifsc: 'TEST0123456',
  gstNumber: '29AANCM3695F1ZW',
};

beforeEach(() => {
  (Company.findOne as jest.Mock).mockResolvedValue({ id: 20 });
});

test('creates the vendor and GST record in the expense transaction', async () => {
  (Partner.findAll as jest.Mock).mockResolvedValue([]);
  (Partner.create as jest.Mock).mockResolvedValue({ id: 42 });

  await expect(registerExpensePartner(vendor, 1, 20, transaction)).resolves.toEqual({ id: 42 });
  expect(Partner.create).toHaveBeenCalledWith(expect.objectContaining({
    tenant_id: 1, company_id: 20, company_name: 'Example Private Limited', account_number: '0123456',
  }), { transaction });
  expect(PartnerGstNumber.create).toHaveBeenCalledWith({
    partner_id: 42, gst_number: vendor.gstNumber,
  }, { transaction });
});

test('rejects a duplicate GSTIN without creating a vendor', async () => {
  (Partner.findAll as jest.Mock).mockResolvedValue([{
    company_name: 'Other Name',
    get: () => [{ gst_number: vendor.gstNumber }],
  }]);

  await expect(registerExpensePartner(vendor, 1, 20, transaction)).rejects.toMatchObject({ status: 409 });
  expect(Partner.create).not.toHaveBeenCalled();
});

test('registers a vendor with no payout account details', async () => {
  (Partner.findAll as jest.Mock).mockResolvedValue([]);
  (Partner.create as jest.Mock).mockResolvedValue({ id: 43 });

  await expect(registerExpensePartner({ newPartnerName: 'Example Vendor' }, 1, 20, transaction))
    .resolves.toEqual({ id: 43 });
  expect(Partner.create).toHaveBeenCalledWith(expect.objectContaining({
    company_name: 'Example Vendor', account_holder: undefined, bank_name: undefined,
    account_number: undefined, bank_ifsc: undefined,
  }), { transaction });
});
