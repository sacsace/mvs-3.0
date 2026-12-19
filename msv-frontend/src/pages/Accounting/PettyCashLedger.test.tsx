import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { accountingService } from '../../services/api';
import PettyCashLedger from './PettyCashLedger';

jest.mock('../../services/api', () => ({
  accountingService: { getPettyCashLedger: jest.fn(), addPettyCashExpense: jest.fn(), downloadPettyCashReceipt: jest.fn() },
}));
jest.mock('react-i18next', () => {
  const t = (key: string) => key.split('.').pop();
  return { useTranslation: () => ({ t, i18n: { language: 'en-IN' } }) };
});

test.each(['image/png', 'application/pdf'])('previews a saved %s receipt when clicking the transaction', async type => {
  const { createObjectURL, revokeObjectURL } = URL;
  URL.createObjectURL = jest.fn(() => 'blob:history-receipt');
  URL.revokeObjectURL = jest.fn();
  try {
    (accountingService.getPettyCashLedger as jest.Mock).mockResolvedValue({
      balance: 50,
      entries: [{ id: 7, kind: 'expense', date: '2026-12-06', amount: 10, description: 'Taxi fare', receipt_type: type }],
    });
    (accountingService.downloadPettyCashReceipt as jest.Mock).mockResolvedValue(new Blob(['receipt'], { type }));
    render(<PettyCashLedger companyId={1} canRecord={false} today="2026-12-06"
      onRequestFunds={jest.fn()} onOpenVoucher={jest.fn()} />);

    fireEvent.click(await screen.findByText('Taxi fare'));
    expect(screen.getByRole('dialog', { name: 'previewReceipt' })).toBeInTheDocument();
    const preview = type === 'application/pdf'
      ? await screen.findByTitle('previewReceipt')
      : await screen.findByRole('img', { name: 'previewReceipt' });
    expect(preview).toHaveAttribute('src', 'blob:history-receipt');
    expect(accountingService.downloadPettyCashReceipt).toHaveBeenLastCalledWith(1, 7);
    fireEvent.click(screen.getByRole('button', { name: 'close' }));
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:history-receipt');
  } finally {
    cleanup();
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = revokeObjectURL;
  }
});

test('distinguishes a failed ledger request from an empty ledger after retry', async () => {
  (accountingService.getPettyCashLedger as jest.Mock)
    .mockRejectedValueOnce(new Error('Request failed'))
    .mockResolvedValueOnce({ balance: 0, entries: [] });
  render(<PettyCashLedger companyId={1} canRecord today="2026-12-06"
    onRequestFunds={jest.fn()} onOpenVoucher={jest.fn()} />);

  expect(await screen.findByRole('alert')).toHaveTextContent('loadFailed');
  fireEvent.click(screen.getByRole('button', { name: 'retry' }));
  expect(await screen.findByRole('status')).toHaveTextContent('empty');
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'requestFunds' })).toBeEnabled();
});

test('refreshes the selected applicant balance, approver and transactions while preserving search', async () => {
  jest.useFakeTimers();
  try {
    const funding = { id: 1, kind: 'funding', date: '2026-12-06', amount: 200, description: 'Operating funds', custodian_id: 2 };
    (accountingService.getPettyCashLedger as jest.Mock)
      .mockResolvedValueOnce({
        balance: 0, entries: [funding], fundingApprovers: [{ custodian_id: 2, approver_name: 'Previous approver' }],
      })
      .mockResolvedValueOnce({
        balance: 0,
        entries: [{ id: 2, kind: 'expense', date: '2026-12-06', amount: 30, description: 'Taxi fare', custodian_id: 2 }, funding],
        fundingApprovers: [{ custodian_id: 2, approver_name: 'Current approver' }],
      });
    render(<PettyCashLedger companyId={1} canRecord today="2026-12-06" viewerId={1}
      people={[{ id: 2, name: 'Applicant' }]} onRequestFunds={jest.fn()} onOpenVoucher={jest.fn()} />);

    await screen.findByRole('status');
    fireEvent.mouseDown(screen.getByRole('combobox', { name: /selectCustodian/ }));
    fireEvent.click(await screen.findByRole('option', { name: 'Applicant' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'searchHistory' }), { target: { value: 'Taxi' } });
    expect(screen.getByText('Previous approver')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /balance.*200/ })).toBeInTheDocument();

    await act(async () => { jest.advanceTimersByTime(10_000); });

    expect(screen.getByText('Taxi fare')).toBeInTheDocument();
    expect(screen.getByText('Current approver')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /balance.*170/ })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: /selectCustodian/ })).toHaveTextContent('Applicant');
    expect(screen.getByRole('textbox', { name: 'searchHistory' })).toHaveValue('Taxi');
    expect(screen.queryByText('Operating funds')).not.toBeInTheDocument();
  } finally {
    cleanup();
    jest.useRealTimers();
  }
});

test('blocks spending above the balance and records a return with deposit proof', async () => {
  const originalCrypto = Object.getOwnPropertyDescriptor(window, 'crypto');
  const { createObjectURL, revokeObjectURL } = URL;
  URL.createObjectURL = jest.fn(() => 'blob:receipt');
  URL.revokeObjectURL = jest.fn();
  Object.defineProperty(window, 'crypto', {
    configurable: true,
    value: { getRandomValues: (bytes: Uint8Array) => bytes.fill(1) },
  });
  try {
    const funding = { id: 1, kind: 'funding', date: '2026-12-06', description: 'Operating funds', amount: 100 };
    (accountingService.getPettyCashLedger as jest.Mock).mockResolvedValue({ balance: 100, entries: [funding] });
    (accountingService.addPettyCashExpense as jest.Mock).mockResolvedValue({
      balance: 0,
      entries: [funding, { id: 2, kind: 'return', date: '2026-12-06', description: '', amount: 100, receipt_type: 'application/pdf' }],
    });
    render(<PettyCashLedger companyId={1} canRecord today="2026-12-06"
      onRequestFunds={jest.fn()} onOpenVoucher={jest.fn()} />);

    await screen.findByText('Operating funds');
    const proof = new File(['%PDF-'], 'deposit.pdf', { type: 'application/pdf' });
    const attachProof = (label: string) => fireEvent.change(screen.getByLabelText(label, { selector: 'input' }), {
      target: { files: [proof] },
    });
    fireEvent.change(screen.getByRole('spinbutton', { name: 'amount' }), { target: { value: '101' } });
    attachProof('attachReceipt');
    expect(screen.getByRole('button', { name: 'addExpense' })).toBeDisabled();
    fireEvent.change(screen.getByRole('spinbutton', { name: 'amount' }), { target: { value: '50' } });
    expect(screen.queryByRole('combobox', { name: 'entryApprover' })).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'entryReferences' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'addExpense' })).toBeEnabled();

    fireEvent.click(screen.getByRole('button', { name: 'returnBalance' }));
    fireEvent.change(screen.getByRole('spinbutton', { name: 'amount' }), { target: { value: '100' } });
    expect(screen.getByRole('button', { name: 'recordReturn' })).toBeDisabled();
    const image = new File(['image'], 'deposit.png', { type: 'image/png' });
    fireEvent.paste(screen.getByText('pasteReceiptHint'), {
      clipboardData: {
        files: [],
        items: [{ kind: 'file', type: 'image/png', getAsFile: () => image }],
      },
    });
    fireEvent.click(screen.getByRole('button', { name: /deposit\.png.*previewReceipt/ }));
    expect(screen.getByRole('dialog', { name: 'previewReceipt' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'deposit.png' })).toHaveAttribute('src', 'blob:receipt');
    fireEvent.click(screen.getByRole('button', { name: 'close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    fireEvent.paste(screen.getByText('pasteReceiptHint'), {
      clipboardData: { files: [new File(['image'], 'deposit.gif', { type: 'image/gif' })], items: [] },
    });
    expect(screen.getByText('receiptUnsupported')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'recordReturn' }));

    expect(await screen.findByText('return')).toBeInTheDocument();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:receipt');
    expect(screen.getByRole('button', { name: 'downloadReceipt' })).toBeInTheDocument();
    expect(accountingService.addPettyCashExpense).toHaveBeenCalledWith(1, expect.objectContaining({
      kind: 'return', amount: 100, receipt: image,
    }));
  } finally {
    cleanup();
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = revokeObjectURL;
    if (originalCrypto) Object.defineProperty(window, 'crypto', originalCrypto);
    else Reflect.deleteProperty(window, 'crypto');
  }
});

test('offers a top-up for only the shortfall when a planned expense exceeds a positive balance', async () => {
  (accountingService.getPettyCashLedger as jest.Mock).mockResolvedValue({
    balance: 9778.25,
    entries: [{ id: 1, kind: 'funding', date: '2026-12-06', description: 'Operating funds', amount: 9778.25 }],
  });
  const onRequestFunds = jest.fn();
  render(<PettyCashLedger companyId={1} canRecord today="2026-12-06"
    onRequestFunds={onRequestFunds} onOpenVoucher={jest.fn()} />);
  expect(await screen.findByText('Operating funds')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'requestFunds' })).toBeDisabled();
  fireEvent.change(screen.getByRole('textbox', { name: 'description' }), { target: { value: 'Supplier invoice' } });
  fireEvent.change(screen.getByRole('spinbutton', { name: 'amount' }), { target: { value: '10000' } });
  fireEvent.click(screen.getByRole('button', { name: 'requestFunds' }));
  expect(onRequestFunds).toHaveBeenCalledWith({ plannedAmount: 10000, amount: 221.75, description: 'Supplier invoice' });
  expect(screen.getByRole('button', { name: 'addExpense' })).toBeDisabled();
});

test('shows the ledger in the page and filters history without changing the current balance', async () => {
  (accountingService.getPettyCashLedger as jest.Mock).mockResolvedValue({
    balance: 1000,
    entries: [
      { id: 1, kind: 'funding', date: '2026-01-10', description: 'PV-2026-0001', amount: 500 },
      { id: 2, kind: 'expense', date: '2026-01-20', description: 'Prior supplies', amount: 500 },
      { id: 3, kind: 'funding', date: '2026-12-06', description: 'PV-2026-0003', amount: 1500 },
      { id: 4, kind: 'expense', date: '2026-12-06', description: 'Office supplies', amount: 500 },
    ],
  });
  const requestFunds = jest.fn();
  render(<PettyCashLedger companyId={1} canRecord today="2026-12-06"
    onRequestFunds={requestFunds} onOpenVoucher={jest.fn()} />);

  expect(await screen.findByText('PV-2026-0003')).toBeInTheDocument();
  const ledger = screen.getByRole('region', { name: 'title' });
  const history = screen.getByRole('region', { name: 'historyTitle' });
  expect(ledger).toContainElement(screen.getByRole('button', { name: 'requestFunds' }));
  expect(history).toContainElement(screen.getByRole('table'));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.queryByRole('combobox', { name: 'fundingPeriod' })).not.toBeInTheDocument();
  expect(screen.getByLabelText('fromDate')).toHaveValue('');
  expect(screen.getByLabelText('toDate')).toHaveValue('');
  expect(screen.getByText('PV-2026-0001')).toBeInTheDocument();
  expect(screen.getByText('Prior supplies')).toBeInTheDocument();
  expect(screen.getByText('Office supplies')).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: /balance.*1,000/ })).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('fromDate'), { target: { value: '2026-01-10' } });
  fireEvent.change(screen.getByLabelText('toDate'), { target: { value: '2026-01-20' } });
  expect(screen.getByText('Prior supplies')).toBeInTheDocument();
  expect(screen.queryByText('Office supplies')).not.toBeInTheDocument();
  expect(screen.getByLabelText('fromDate')).toHaveValue('2026-01-10');
  expect(screen.getByLabelText('toDate')).toHaveValue('2026-01-20');
  fireEvent.change(screen.getByLabelText('fromDate'), { target: { value: '2026-01-20' } });
  expect(screen.getByLabelText('toDate')).toHaveValue('2026-01-20');
  expect(screen.getByText('Prior supplies')).toBeInTheDocument();
  expect(screen.queryByText('PV-2026-0001')).not.toBeInTheDocument();
  expect(screen.queryByText('Office supplies')).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('toDate'), { target: { value: '2026-01-19' } });
  expect(screen.getByText('invalidRange')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('fromDate'), { target: { value: '' } });
  fireEvent.change(screen.getByLabelText('toDate'), { target: { value: '' } });
  fireEvent.change(screen.getByRole('textbox', { name: 'searchHistory' }), { target: { value: 'pv-2026-0001' } });
  expect(screen.getByText('PV-2026-0001')).toBeInTheDocument();
  expect(screen.queryByText('Office supplies')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'requestFunds' }));
  expect(screen.getByRole('button', { name: 'requestFunds' })).toBeDisabled();
  expect(requestFunds).not.toHaveBeenCalled();
});

test('defaults to the user ledger and lets authorized users select other ledgers', async () => {
  (accountingService.getPettyCashLedger as jest.Mock).mockResolvedValue({
    balance: 0,
    fundingApprovers: [
      { custodian_id: 1, approver_name: 'Own funding approver' },
      { custodian_id: 2, approver_name: 'Writer funding approver' },
    ],
    entries: [
      { id: 1, kind: 'expense', date: '2026-11-30', description: 'Equipment transport', amount: 350,
        custodian_id: 2, approver_id: 3, cc_user_ids: [4] },
      { id: 2, kind: 'funding', date: '2026-12-06', description: 'Operating funds', amount: 1000,
        custodian_id: 2 },
    ],
  });
  const requestFunds = jest.fn();
  render(<PettyCashLedger companyId={1} canRecord today="2026-12-06" viewAll viewerId={1}
    people={[{ id: 2, name: 'Writer' }, { id: 3, name: 'Reviewer' }, { id: 4, name: 'Observer' }]}
    onRequestFunds={requestFunds} onOpenVoucher={jest.fn()} />);

  expect(await screen.findByRole('heading', { name: /ownBalance.*0/ })).toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: /selectCustodian/ })).toHaveTextContent('myLedger');
  expect(screen.getByText('Own funding approver')).toBeInTheDocument();
  expect(screen.queryByText('Writer funding approver')).not.toBeInTheDocument();
  expect(screen.queryByText('Equipment transport')).not.toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent('empty');
  fireEvent.mouseDown(screen.getByRole('combobox', { name: /selectCustodian/ }));
  fireEvent.click(await screen.findByRole('option', { name: 'allCustodians' }));
  expect(screen.getByText('Equipment transport')).toBeInTheDocument();
  expect(screen.getAllByRole('cell', { name: 'Writer' })).toHaveLength(2);
  expect(screen.getByText('Reviewer')).toBeInTheDocument();
  expect(screen.getByText('Observer')).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: /ownBalance.*0/ })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'addExpense' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'requestFunds' }));
  expect(requestFunds).toHaveBeenCalledTimes(1);
  fireEvent.mouseDown(screen.getByRole('combobox', { name: /selectCustodian/ }));
  fireEvent.click(await screen.findByRole('option', { name: 'Writer' }));
  expect(screen.getByText('Writer funding approver')).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: /balance.*650/ })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'requestFunds' })).not.toBeInTheDocument();
});
