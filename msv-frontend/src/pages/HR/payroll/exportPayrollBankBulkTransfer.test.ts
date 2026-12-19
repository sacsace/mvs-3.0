import ExcelJS from 'exceljs';
import { addHanaPayrollSheet } from './exportPayrollBankBulkTransfer';

const row = {
  employee_name: 'Sample Employee', emp_id: 'E1', bank_account: '0012345678',
  bank_name: 'Sample Bank', residence_state: 'Tamil Nadu', ifsc: 'HDFC0001234', net_salary_payable: 8750.5,
};

test('writes the Hana salary template with text accounts, state-only addresses, and fixed codes', () => {
  const workbook = new ExcelJS.Workbook();
  addHanaPayrollSheet(workbook, [row], '0010 009352');
  const sheet = workbook.getWorksheet(1)!;
  expect(sheet.getCell('A2').value).toBe('[ 대량 송금 ]');
  expect(sheet.getRow(3).cellCount).toBe(22);
  expect(sheet.getRow(4).values).toEqual([
    , '0010009352', 'INR', 'INR', 8750.5, 'IN', 'HDFC0001234', 'Sample Bank', 'Tamil Nadu', '', '',
    '0012345678', 'Sample Employee', '', '', 'Tamil Nadu', '', '', '', '', '', '', '10',
  ]);
  expect(sheet.getCell('D4').numFmt).toBe('#,##0.00');
});

test('requires the sender account and the beneficiary residence state', () => {
  expect(() => addHanaPayrollSheet(new ExcelJS.Workbook(), [row], '')).toThrow('sender account');
  expect(() => addHanaPayrollSheet(new ExcelJS.Workbook(), [{ ...row, residence_state: '' }], '001')).toThrow('residence state');
});
