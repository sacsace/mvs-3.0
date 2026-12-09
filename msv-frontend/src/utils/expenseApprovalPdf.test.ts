import { sanitizeExpenseCloneForPdf } from './expenseApprovalPdf';

test('merges empty rate cells for PDF summary rows and preserves GST rates and amounts', () => {
  const doc = document.implementation.createHTMLDocument();
  doc.body.innerHTML = `
    <main class="expense-pdf-root">
      <section class="expense-pdf-tax">
        <table class="MuiTable-root"><tbody>
          <tr><td class="MuiTableCell-root" data-expense-pdf-merge-label>Subtotal</td><td></td><td>100</td></tr>
          <tr><td>CGST</td><td>9%</td><td>9</td></tr>
          <tr><td data-expense-pdf-merge-label>Grand total</td><td></td><td>118</td></tr>
          <tr><td data-expense-pdf-merge-label>Paid 2026-12-09 23:11:08</td><td></td><td>118</td></tr>
          <tr><td data-expense-pdf-merge-label>Balance</td><td></td><td>0</td></tr>
        </tbody></table>
      </section>
    </main>`;

  sanitizeExpenseCloneForPdf(doc);

  const rows = Array.from(doc.querySelectorAll('tr'));
  expect(rows.map((row) => Array.from(row.cells, (cell) => cell.colSpan))).toEqual([
    [2, 1], [1, 1, 1], [2, 1], [2, 1], [2, 1],
  ]);
  expect(rows[1].cells[1].textContent).toBe('9%');
  expect(rows[3].cells[0].textContent).toBe('Paid 2026-12-09 23:11:08');
  expect(rows.map((row) => row.cells[row.cells.length - 1].textContent)).toEqual(['100', '9', '118', '118', '0']);
});
