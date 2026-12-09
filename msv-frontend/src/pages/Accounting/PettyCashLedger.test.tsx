import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { accountingService } from '../../services/api';
import PettyCashLedger from './PettyCashLedger';

jest.mock('../../services/api', () => ({
  accountingService: { getPettyCashLedger: jest.fn(), addPettyCashExpense: jest.fn() },
}));
jest.mock('react-i18next', () => {
  const t = (key: string) => key.split('.').pop();
  return { useTranslation: () => ({ t, i18n: { language: 'en-IN' } }) };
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
  expect(screen.getByText('ongoingPeriod')).toBeInTheDocument();
  expect(screen.getByLabelText('fromDate')).toHaveValue('2026-12-06');
  expect(screen.getByLabelText('toDate')).toHaveValue('');
  expect(screen.queryByText('PV-2026-0001')).not.toBeInTheDocument();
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
  expect(requestFunds).toHaveBeenCalledTimes(1);
});
