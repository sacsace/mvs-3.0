import { fireEvent, render, screen } from '@testing-library/react';
import TdsReferenceInput from './TdsReferenceInput';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));

test('searches a legacy alias for a current code and selects a section-code pair', async () => {
  const onManualEntry = jest.fn();
  const onSelect = jest.fn();
  render(<TdsReferenceInput field="code" value="" date="2026-12-09" onManualEntry={onManualEntry} onSelect={onSelect} />);
  const input = screen.getByRole('combobox', { name: 'expenseApproval.voucher.tdsColCode' });

  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: '194-C' } });

  expect(onManualEntry).not.toHaveBeenCalled();
  fireEvent.click(await screen.findByRole('option', { name: /firm, company.*1024/ }));
  expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ section: '393(1) 6(i).D(b)', code: '1024' }));
});

test('suggests the prior section and code for a date before April 2026', async () => {
  render(<TdsReferenceInput field="section" value="" date="2026-03-31" onManualEntry={jest.fn()} onSelect={jest.fn()} />);
  const input = screen.getByRole('combobox', { name: 'expenseApproval.voucher.tdsColSection' });

  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: '94C' } });

  expect(await screen.findByRole('option', { name: /194C · 94C/ })).toBeInTheDocument();
  expect(screen.queryByRole('option', { name: /1024/ })).not.toBeInTheDocument();
});

test('accepts a manually entered code only after pressing Enter', () => {
  const onManualEntry = jest.fn();
  render(<TdsReferenceInput field="code" value="" date="2026-12-09" onManualEntry={onManualEntry} onSelect={jest.fn()} />);
  const input = screen.getByRole('combobox', { name: 'expenseApproval.voucher.tdsColCode' });

  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: '1059' } });
  expect(onManualEntry).not.toHaveBeenCalled();
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(onManualEntry).toHaveBeenCalledWith('1059');
});
