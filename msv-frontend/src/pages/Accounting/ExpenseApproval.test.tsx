import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { accountingService, companyService, partnerService } from '../../services/api';
import { showWarningPopup } from '../../utils/errorHandler';
import ExpenseApproval from './ExpenseApproval';

jest.mock('../../services/api', () => ({
  accountingService: {
    getExpenseReports: jest.fn(),
    createExpenseReport: jest.fn(),
    updateExpenseReport: jest.fn(),
    uploadExpenseReceiptById: jest.fn(),
  },
  companyService: { getCompanies: jest.fn(), getCompanyGstNumbers: async () => null },
  partnerService: { getPartners: jest.fn().mockResolvedValue([]) },
  workAssigneeListService: { getMyScope: async () => null },
}));
jest.mock('../../utils/errorHandler', () => ({ showWarningPopup: jest.fn() }));
jest.mock('../../store', () => {
  const user = { id: 1, role: 'root', company_id: 10, tenant_id: 1 };
  return { useStore: () => ({ user }), useMenuStore: () => ({ menus: [] }) };
});

beforeEach(() => {
  (accountingService.createExpenseReport as jest.Mock).mockReset().mockResolvedValue({ success: true, data: { id: 99 } });
  (accountingService.updateExpenseReport as jest.Mock).mockReset().mockResolvedValue({ success: true, data: { id: 99 } });
  (accountingService.uploadExpenseReceiptById as jest.Mock).mockReset();
});

test('uploads a pasted receipt image to the current draft using the selected invoice type', async () => {
  (companyService.getCompanies as jest.Mock).mockResolvedValue([{ id: 20, name: 'Minsub Ventures' }]);
  (accountingService.getExpenseReports as jest.Mock).mockResolvedValue({ success: true, data: [] });
  (accountingService.uploadExpenseReceiptById as jest.Mock).mockResolvedValue({
    success: true, data: { id: 99, attachments: [] },
  });

  render(<MemoryRouter><ExpenseApproval /></MemoryRouter>);
  fireEvent.click(await screen.findByRole('button', { name: 'expenseApproval.actions.requestExpense' }));
  const pasteField = await screen.findByRole('textbox', { name: 'expenseApproval.voucher.receiptPaste' });
  fireEvent.click(screen.getByRole('radio', { name: 'expenseApproval.voucher.invoiceTypeProforma' }));
  const file = new File(['receipt'], 'clipboard.png', { type: 'image/png' });
  fireEvent.paste(pasteField, {
    clipboardData: { files: [], items: [{ kind: 'file', type: 'image/png', getAsFile: () => file }] },
  });

  await waitFor(() => expect(accountingService.uploadExpenseReceiptById).toHaveBeenCalledWith(
    99, [expect.objectContaining({ type: 'image/png' })], 'proforma'
  ));
});
test.each(['Gst', 'Tds'])('offers optional supporting documents on %s vouchers without invoice controls', async (type) => {
  (companyService.getCompanies as jest.Mock).mockResolvedValue([{ id: 20, name: 'Minsub Ventures' }]);
  (accountingService.getExpenseReports as jest.Mock).mockResolvedValue({ success: true, data: [] });
  (accountingService.uploadExpenseReceiptById as jest.Mock).mockResolvedValue({
    success: true, data: { id: 99, attachments: [{ path: 'expense-receipts/reference.xlsx', invoiceType: 'reference' }] },
  });

  render(<MemoryRouter><ExpenseApproval /></MemoryRouter>);
  fireEvent.click(await screen.findByRole('button', { name: 'expenseApproval.actions.requestExpense' }));
  fireEvent.click(await screen.findByRole('radio', { name: 'expenseApproval.voucher.formType' + type }));
  expect(screen.getByText('expenseApproval.voucher.referenceAttachmentsOptional')).toBeInTheDocument();
  expect(screen.getByRole('textbox', { name: 'expenseApproval.voucher.remarksIfAny' })).not.toBeRequired();
  expect(screen.queryByRole('radio', { name: 'expenseApproval.voucher.invoiceTypeTax' })).not.toBeInTheDocument();
  const file = new File(['sheet'], 'GST details.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  fireEvent.change(screen.getByLabelText('expenseApproval.voucher.referenceUpload', { selector: 'input' }), { target: { files: [file] } });
  await waitFor(() => expect(accountingService.uploadExpenseReceiptById).toHaveBeenCalledWith(99, [file], 'reference'));
  expect(await screen.findByText('expenseApproval.voucher.referenceAttachment')).toBeInTheDocument();
});
jest.mock('../../store/referenceDataStore', () => ({
  useReferenceDataStore: {
    getState: () => ({
      fetchCompanies: () => jest.requireMock('../../services/api').companyService.getCompanies(),
      fetchCompanyById: async () => null,
      fetchUsers: async () => [],
    }),
  },
}));
jest.mock('../../context/MenuPermissionContext', () => ({
  usePageMenuPermission: () => ({ canRead: true, menusLoading: false }),
}));
jest.mock('../../hooks/useMenuActionGuard', () => ({
  useMenuActionGuard: () => ({ allowed: true, disabled: false, tooltipTitle: '', guard: () => true }),
}));
jest.mock('react-i18next', () => {
  const t = (key: string) => key;
  const i18n = { language: 'en', t };
  return { useTranslation: () => ({ t, i18n }) };
});

test('waits for the default company before loading expenses and shows only the active status on first paint', async () => {
  let resolveCompanies!: (companies: Array<{ id: number; name: string }>) => void;
  (companyService.getCompanies as jest.Mock).mockReturnValue(new Promise(resolve => {
    resolveCompanies = resolve;
  }));
  (accountingService.getExpenseReports as jest.Mock).mockResolvedValue({
    success: true,
    data: [
      { id: 1, title: 'Submitted expense', status: 'submitted', company_id: 20, created_at: '2026-12-03' },
      { id: 2, title: 'Approved expense', status: 'approved', company_id: 20, created_at: '2026-12-03' },
    ],
  });

  render(<MemoryRouter><ExpenseApproval /></MemoryRouter>);
  expect(screen.getByText('common.loading')).toBeInTheDocument();
  expect(accountingService.getExpenseReports).not.toHaveBeenCalled();

  await act(async () => resolveCompanies([{ id: 20, name: 'Minsub Ventures' }]));

  expect(await screen.findByText('Submitted expense')).toBeInTheDocument();
  expect(screen.queryByText('Approved expense')).not.toBeInTheDocument();
  expect(accountingService.getExpenseReports).toHaveBeenCalledTimes(1);
  expect(accountingService.getExpenseReports).toHaveBeenCalledWith({ company_id: 20 });
});

test('shows the company name only when viewing all companies', async () => {
  (companyService.getCompanies as jest.Mock).mockResolvedValue([{ id: 20, name: 'Minsub Ventures' }, { id: 21, name: 'Another company' }]);
  const report = { id: 12, title: 'Electrical Work Payment', status: 'submitted', company_id: 20, company_name: 'Minsub Ventures Private Limited', created_at: '2026-12-03' };
  (accountingService.getExpenseReports as jest.Mock).mockResolvedValue({ success: true, data: [report] });

  render(<MemoryRouter><ExpenseApproval /></MemoryRouter>);
  expect(await screen.findByText(report.title)).toBeInTheDocument();
  expect(screen.queryByText(report.company_name)).not.toBeInTheDocument();

  const filter = screen.getByRole('combobox', { name: 'expenseApproval.filters.company' });
  fireEvent.change(filter, { target: { value: 'expenseApproval.filters.allCompanies' } });
  fireEvent.click(await screen.findByRole('option', { name: 'expenseApproval.filters.allCompanies' }));
  expect(await screen.findByText(report.company_name)).toBeInTheDocument();

  fireEvent.change(filter, { target: { value: 'Minsub Ventures' } });
  fireEvent.click(await screen.findByRole('option', { name: 'Minsub Ventures' }));
  await waitFor(() => expect(screen.queryByText(report.company_name)).not.toBeInTheDocument());
  expect(await screen.findByText(report.title)).toBeInTheDocument();
});

test('selects the displayed range between two PDF checkboxes on Shift-click', async () => {
  (companyService.getCompanies as jest.Mock).mockResolvedValue([{ id: 20, name: 'Minsub Ventures' }]);
  (accountingService.getExpenseReports as jest.Mock).mockResolvedValue({
    success: true,
    data: [1, 2, 3, 4].map(id => ({
      id, title: `Expense ${id}`, status: 'submitted', company_id: 20, created_at: `2026-12-0${id}`,
    })),
  });
  render(<MemoryRouter><ExpenseApproval /></MemoryRouter>);

  const checkboxes = await screen.findAllByRole('checkbox', { name: /^Select for PDF download:/ });
  expect(checkboxes).toHaveLength(4);
  fireEvent.click(checkboxes[2]);
  fireEvent.click(checkboxes[0], { shiftKey: true });
  checkboxes.slice(0, 3).forEach(checkbox => expect(checkbox).toBeChecked());
  expect(checkboxes[3]).not.toBeChecked();
  fireEvent.click(checkboxes[1]);
  expect(checkboxes[1]).not.toBeChecked();
});

test('shows the correction reason in a dialog when a returned voucher is clicked', async () => {
  (companyService.getCompanies as jest.Mock).mockResolvedValue([{ id: 20, name: 'Minsub Ventures' }]);
  (accountingService.getExpenseReports as jest.Mock).mockResolvedValue({
    success: true,
    data: [{
      id: 11, title: 'Returned voucher', status: 'rejected', company_id: 20, created_at: '2026-12-03',
      items: { rows: [], meta: { revisionRejected: true, revisionRejectReason: 'Has The Payment Already Been Made, Or Do We Still Need To Make The Payment?' } },
    }],
  });
  render(<MemoryRouter><ExpenseApproval /></MemoryRouter>);

  fireEvent.click(await screen.findByText('Returned voucher'));
  expect(await screen.findByRole('dialog', { name: 'expenseApproval.detail.revisionRejectComment' })).toBeInTheDocument();
  expect(screen.getByText('Has the payment already been made, or do we still need to make the payment?')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'expenseApproval.detail.openVoucher' })).toBeEnabled();
});

test('offers deletion only for expenses without a protected petty cash record', async () => {
  (companyService.getCompanies as jest.Mock).mockResolvedValue([{ id: 20, name: 'Minsub Ventures' }]);
  (accountingService.getExpenseReports as jest.Mock).mockResolvedValue({
    success: true,
    data: [
      { id: 1, title: 'Ledger-linked expense', items: { rows: [], meta: { pettyCashExpenseId: 5 } } },
      { id: 2, title: 'Paid petty cash expense', paid_amount: 100, items: { rows: [], meta: { formType: 'petty_cash' } } },
      { id: 3, title: 'Ordinary expense' },
    ].map(row => ({ ...row, status: 'submitted', company_id: 20, created_at: '2026-12-03' })),
  });

  render(<MemoryRouter><ExpenseApproval /></MemoryRouter>);

  expect(await screen.findByText('Ledger-linked expense')).toBeInTheDocument();
  expect(screen.getByText('Paid petty cash expense')).toBeInTheDocument();
  expect(screen.getByText('Ordinary expense')).toBeInTheDocument();
  expect(screen.getAllByRole('button', { name: 'common.delete' })).toHaveLength(1);
});

test('calculates each item at its own TDS rate and deducts the sum once', async () => {
  (companyService.getCompanies as jest.Mock).mockResolvedValue([{ id: 20, name: 'Minsub Ventures' }]);
  (accountingService.getExpenseReports as jest.Mock).mockResolvedValue({ success: true, data: [] });

  render(<MemoryRouter><ExpenseApproval /></MemoryRouter>);
  fireEvent.click(await screen.findByRole('button', { name: 'expenseApproval.actions.requestExpense' }));
  const toggle = await screen.findByRole('checkbox', { name: 'expenseApproval.voucher.perItemTds' });
  fireEvent.click(toggle);
  fireEvent.click(screen.getByRole('button', { name: 'expenseApproval.voucher.addItem' }));

  const updateItem = (index: number, price: string, rate: string) => {
    const input = screen.getByRole('spinbutton', { name: `expenseApproval.voucher.perItemTdsRate (${index})` });
    const unitPrices = screen.getAllByPlaceholderText('expenseApproval.voucher.placeholderUnitPrice');
    fireEvent.change(unitPrices[index - 1], { target: { value: price } });
    fireEvent.change(input, { target: { value: rate } });
  };
  updateItem(1, '100', '2');
  updateItem(2, '200', '5.5');
  expect(screen.getByText(/−13(?:\.00)?$/)).toBeInTheDocument();
  expect(screen.getByText(/^287(?:\.00)?$/)).toBeInTheDocument();

  fireEvent.click(toggle);
  expect(screen.queryByRole('spinbutton', { name: /perItemTdsRate/ })).not.toBeInTheDocument();
  expect(screen.queryByText(/−13(?:\.00)?$/)).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('checkbox', { name: 'expenseApproval.voucher.tdsApply' }));
  expect(screen.queryByRole('checkbox', { name: 'expenseApproval.voucher.tdsSelectedOnly' })).not.toBeInTheDocument();
});

test('accepts blank payout fields and proceeds to approver validation', async () => {
  (companyService.getCompanies as jest.Mock).mockResolvedValue([{ id: 20, name: 'Minsub Ventures' }]);
  (accountingService.getExpenseReports as jest.Mock).mockResolvedValue({ success: true, data: [] });

  render(<MemoryRouter><ExpenseApproval /></MemoryRouter>);
  fireEvent.click(await screen.findByRole('button', { name: 'expenseApproval.actions.requestExpense' }));
  fireEvent.change(screen.getByLabelText(/voucher\.labelTitle/), { target: { value: 'Vendor payment' } });
  for (const label of ['AccountHolder', 'BankName', 'AccountNumber', 'Ifsc']) {
    const input = screen.getByLabelText(new RegExp(`voucher\\.label${label}`));
    expect(input).not.toBeRequired();
    expect(input).toHaveValue('');
  }
  const submit = screen.getByRole('button', { name: 'expenseApproval.voucher.create' });
  await waitFor(() => expect(submit).toBeEnabled());
  fireEvent.click(submit);
  expect(await screen.findByText('expenseApproval.errors.approverRequired')).toBeInTheDocument();
});

test('warns about a duplicate vendor name or GST number before submitting', async () => {
  (companyService.getCompanies as jest.Mock).mockResolvedValue([{ id: 20, name: 'Minsub Ventures' }]);
  (accountingService.getExpenseReports as jest.Mock).mockResolvedValue({ success: true, data: [] });
  (partnerService.getPartners as jest.Mock).mockResolvedValue([
    { id: 25, company_name: 'Example Private Limited', gstNumbers: ['29AANCM3695F1ZW'] },
  ]);

  render(<MemoryRouter><ExpenseApproval /></MemoryRouter>);
  fireEvent.click(await screen.findByRole('button', { name: 'expenseApproval.actions.requestExpense' }));
  const name = await screen.findByLabelText('expenseApproval.voucher.labelPartner');
  expect(screen.queryByLabelText('expenseApproval.voucher.newPartnerName')).toBeNull();
  fireEvent.change(name, { target: { value: 'example pvt ltd' } });
  fireEvent.blur(name);
  expect(showWarningPopup).toHaveBeenCalledTimes(1);

  fireEvent.change(name, { target: { value: 'Different Vendor' } });
  const gst = screen.getByLabelText('expenseApproval.voucher.labelGstNumber');
  fireEvent.change(gst, { target: { value: '29aancm3695f1zw' } });
  fireEvent.blur(gst);
  expect(showWarningPopup).toHaveBeenCalledTimes(2);
});
