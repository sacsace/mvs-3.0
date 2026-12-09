import {
  Box, Button, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography,
} from '@mui/material';
import { useTranslation } from 'react-i18next';
import type { PettyCashSpendingReport as SpendingReport } from '../../services/api/domains/accounting';

export default function PettyCashSpendingReport({ report, onDownload, compact = false }: {
  report: SpendingReport;
  onDownload: (id: number) => void;
  compact?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const label = (key: string) => t(`expenseApproval.pettyCash.${key}`);
  const money = (amount: number) => amount.toLocaleString(i18n.language, { style: 'currency', currency: 'INR' });
  return (
    <Box component="section" aria-label={label('spendingReportTitle')} className="expense-pdf-section"
      sx={{ border: '1px solid', borderColor: 'common.black', borderRadius: 1, p: compact ? 1 : 1.5, my: compact ? 0 : 1.5 }}>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" spacing={1} sx={{ mb: 1 }}>
        <Box>
          <Typography variant="subtitle2" sx={{ fontSize: '0.8125rem' }}>{label('spendingReportTitle')}</Typography>
          <Typography variant="caption" color="text.secondary">
            {report.start || label('firstRecordedExpense')} — {report.end}
          </Typography>
        </Box>
        <Typography variant="body2" fontWeight={600} sx={{ fontSize: '0.8125rem' }}>
          {label('spendingReportTotal')} {money(report.total)}
        </Typography>
      </Stack>
      {report.rows.length ? (
        <TableContainer>
          <Table size="small" sx={{
            '& .MuiTableRow-root': { height: compact ? 36 : 48 },
            '& .MuiTableCell-root': { py: compact ? 0.375 : 0.75 },
            '& .MuiTableCell-body': { fontSize: '0.8125rem' },
            '& .MuiTableCell-body .MuiButton-root': { minHeight: 32, py: 0.5, fontSize: '0.8125rem' },
          }}>
            <TableHead>
              <TableRow>
                <TableCell>{label('date')}</TableCell>
                <TableCell>{label('description')}</TableCell>
                <TableCell align="right">{label('amount')}</TableCell>
                <TableCell>{label('receipt')}</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {report.rows.map(row => (
                <TableRow key={row.id}>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>{row.date}</TableCell>
                  <TableCell sx={{ overflowWrap: 'anywhere' }}>{row.description}</TableCell>
                  <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>{money(Number(row.amount))}</TableCell>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>
                    {row.hasReceipt ? (
                      <Button size="small" onClick={() => onDownload(row.id)} className="expense-no-print">
                        {label('downloadReceipt')}
                      </Button>
                    ) : label('receiptMissing')}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      ) : <Typography variant="body2" color="text.secondary">{label('spendingReportEmpty')}</Typography>}
    </Box>
  );
}
