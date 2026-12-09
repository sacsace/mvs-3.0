import { fireEvent, render, screen } from '@testing-library/react';
import PettyCashSpendingReport from './PettyCashSpendingReport';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key.split('.').pop(), i18n: { language: 'en-IN' } }),
}));

test('shows the prior expenses and opens only their linked receipts', () => {
  const onDownload = jest.fn();
  render(<PettyCashSpendingReport report={{
    start: '2026-11-01',
    end: '2026-12-06',
    total: 175.5,
    rows: [
      { id: 7, date: '2026-11-08', amount: '100.50', description: 'Supplies', hasReceipt: true },
      { id: 8, date: '2026-11-09', amount: '75.00', description: 'Transport', hasReceipt: false },
    ],
  }} onDownload={onDownload} />);

  expect(screen.getByText('2026-11-01 — 2026-12-06')).toBeInTheDocument();
  expect(screen.getByText(/spendingReportTotal.*175.50/)).toBeInTheDocument();
  expect(screen.getByText('Transport')).toBeInTheDocument();
  expect(screen.getByText('receiptMissing')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'downloadReceipt' }));
  expect(onDownload).toHaveBeenCalledWith(7);
});
