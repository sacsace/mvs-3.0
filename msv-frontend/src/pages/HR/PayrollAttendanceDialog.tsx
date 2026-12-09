import { useEffect, useState } from 'react';
import {
  Alert, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle,
  Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography, useTheme,
} from '@mui/material';
import { useTranslation } from 'react-i18next';
import { getMvsDialogPaperSx } from '../../components/Common/mvsDialogShell';
import { hrService, type PayrollAttendanceDetails } from '../../services/api/domains/hr';
import type { PayrollGridRow } from './payroll/payrollGridTypes';

const statusLabels: Record<string, string> = {
  normal: 'statusNormal',
  late: 'statusLate',
  early: 'statusEarly',
  overtime: 'statusOvertime',
  absent: 'statusAbsent',
};

export default function PayrollAttendanceDialog({ row, companyId, onClose }: {
  row: PayrollGridRow;
  companyId?: number | string | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const [result, setResult] = useState<PayrollAttendanceDetails | 'failed' | null>(null);

  useEffect(() => {
    let cancelled = false;
    hrService.getPayrollAttendance(row.id, companyId).then((response) => {
      if (!cancelled) setResult(response.success && response.data ? response.data : 'failed');
    }).catch(() => {
      if (!cancelled) setResult('failed');
    });
    return () => { cancelled = true; };
  }, [companyId, row.id]);

  const details = result && result !== 'failed' ? result : null;
  const recordsByDate = new Map<string, PayrollAttendanceDetails['records']>();
  for (const record of details?.records ?? []) {
    const date = record.date.slice(0, 10);
    const records = recordsByDate.get(date) ?? [];
    records.push(record);
    recordsByDate.set(date, records);
  }
  const dates = details
    ? Array.from({ length: Number(details.end.slice(-2)) }, (_, index) =>
        `${details.period}-${String(index + 1).padStart(2, '0')}`)
    : [];

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" aria-labelledby="payroll-attendance-title"
      slotProps={{ paper: { sx: getMvsDialogPaperSx(theme) } }}
    >
      <DialogTitle id="payroll-attendance-title">{t('payrollManagement.attendanceDetails.title')}</DialogTitle>
      <DialogContent dividers sx={{ p: 0 }}>
        <Typography variant="body2" sx={{ px: 2.5, py: 1.5 }}>
          {[row.employee_name, details?.period ?? row.working_month].filter(Boolean).join(' · ')}
        </Typography>
        {result === null && <Box sx={{ display: 'grid', placeItems: 'center', py: 3 }}><CircularProgress size={24} /></Box>}
        {result === 'failed' && <Alert severity="error">{t('payrollManagement.attendanceDetails.loadFailed')}</Alert>}
        {details && (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>{t('payrollManagement.attendanceDetails.date')}</TableCell>
                  <TableCell>{t('payrollManagement.attendanceDetails.status')}</TableCell>
                  <TableCell>{t('attendanceManagement.checkInTime')}</TableCell>
                  <TableCell>{t('attendanceManagement.checkOutTime')}</TableCell>
                  <TableCell align="right">{t('payrollManagement.attendanceDetails.hours')}</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {dates.map((date) => (recordsByDate.get(date) ?? [null]).map((record) => (
                  <TableRow key={record?.id ?? date}>
                    <TableCell>{date}</TableCell>
                    <TableCell>
                      {record
                        ? (statusLabels[record.status] ? t(`attendanceManagement.${statusLabels[record.status]}`) : record.status || '—')
                        : t('payrollManagement.attendanceDetails.noRecord')}
                    </TableCell>
                    <TableCell>{record?.check_in_display ?? '—'}</TableCell>
                    <TableCell>{record?.check_out_display ?? '—'}</TableCell>
                    <TableCell align="right">{record?.work_hours ?? '—'}</TableCell>
                  </TableRow>
                )))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </DialogContent>
      <DialogActions><Button onClick={onClose}>{t('common.close')}</Button></DialogActions>
    </Dialog>
  );
}
