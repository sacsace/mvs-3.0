import { useState } from 'react';
import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Typography,
} from '@mui/material';
import { useTranslation } from 'react-i18next';
import { api } from '../../services/api';

export type ImportedIrpResult = {
  gst_irn: string;
  gst_ack_no: string;
  gst_ack_date: string;
  signed_qr_code: string;
  irp_status: 'irn_generated';
  status: 'generated';
};

const requestOptions = { headers: { 'x-skip-error-popup': 'true' } };
const portalLogin = 'https://einvoice6.gst.gov.in/login';
const maxFileSize = 5 * 1024 * 1024;

export default function EInvoiceIrpPortalDialog({ invoice, onClose, onImported, onApiIssue }: {
  invoice: { id: string; invoiceNumber: string };
  onClose: () => void;
  onImported: (result: ImportedIrpResult) => void;
  onApiIssue: () => Promise<void>;
}) {
  const { i18n } = useTranslation();
  const tr = (ko: string, en: string) => i18n.language?.startsWith('en') ? en : ko;
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [file, setFile] = useState<File>();

  const download = async () => {
    setBusy(true);
    setMessage('');
    try {
      const { data } = await api.get('/accounting/e-invoices/' + invoice.id + '/irp-draft', requestOptions);
      const url = URL.createObjectURL(new Blob([JSON.stringify(data.data, null, 2)], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = invoice.invoiceNumber.replace(/[^A-Za-z0-9_-]/g, '-') + '-IRP.json';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error: any) {
      setMessage(error?.response?.data?.message || tr('제출 파일을 내려받지 못했습니다.', 'Could not download the submission file.'));
    } finally {
      setBusy(false);
    }
  };

  const importResult = async () => {
    if (!file || busy) return;
    setMessage('');
    if (file.size > maxFileSize) {
      setMessage(tr('5MB 이하의 IRP JSON 파일을 선택해 주세요.', 'Select an IRP JSON file of 5 MB or less.'));
      return;
    }
    setBusy(true);
    try {
      let result: unknown;
      try {
        result = JSON.parse((await file.text()).replace(/^\uFEFF/, ''));
      } catch {
        setMessage(tr('IRP에서 내려받은 발급 결과 JSON 파일을 선택해 주세요.', 'Select the result JSON downloaded from the IRP.'));
        return;
      }
      const { data } = await api.post('/accounting/e-invoices/' + invoice.id + '/irp-result', { result }, requestOptions);
      onImported(data.data);
    } catch (error: any) {
      setMessage(error?.response?.data?.message || tr('발급 결과를 가져오지 못했습니다.', 'Could not import the IRP result.'));
    } finally {
      setBusy(false);
    }
  };

  const issueViaApi = async () => {
    setBusy(true);
    setMessage('');
    try {
      await onApiIssue();
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onClose={busy ? undefined : onClose} maxWidth="sm" fullWidth aria-labelledby="irp-portal-title">
      <DialogTitle id="irp-portal-title">{tr('IRN 발급', 'Issue IRN')} · {invoice.invoiceNumber}</DialogTitle>
      <DialogContent dividers>
        <Box sx={{ display: 'grid', gap: 2 }}>
          {message && <Alert severity="error">{message}</Alert>}
          <Box>
            <Typography fontWeight={700}>{tr('1. IRP 제출 파일 준비', '1. Prepare the IRP submission')}</Typography>
            <Button variant="outlined" onClick={() => void download()} disabled={busy} sx={{ mt: 0.75 }}>
              {tr('송장 JSON 다운로드', 'Download invoice JSON')}
            </Button>
          </Box>
          <Box>
            <Typography fontWeight={700}>{tr('2. 공식 포털에서 발급', '2. Issue on the official portal')}</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              {tr('포털에 로그인한 뒤 Generate → Bulk Operations에서 송장 JSON을 업로드하고, 발급 성공 결과를 JSON으로 다운로드하세요.',
                'Sign in, upload the invoice JSON under Generate → Bulk Operations, then download the successful result as JSON.')}
            </Typography>
            <Button href={portalLogin} target="_blank" rel="noopener noreferrer" variant="outlined" sx={{ mt: 0.75 }}>
              {tr('IRIS IRP 열기', 'Open IRIS IRP')}
            </Button>
          </Box>
          <Box>
            <Typography fontWeight={700}>{tr('3. 발급 결과 가져오기', '3. Import the result')}</Typography>
            <Button component="label" variant="outlined" disabled={busy} sx={{ mt: 0.75 }}>
              {tr('결과 JSON 선택', 'Choose result JSON')}
              <input hidden type="file" accept=".json,application/json" onChange={event => {
                setFile(event.target.files?.[0]);
                setMessage('');
                event.target.value = '';
              }} />
            </Button>
            {file && <Typography variant="body2" sx={{ mt: 0.75, overflowWrap: 'anywhere' }}>{file.name}</Typography>}
          </Box>
        </Box>
      </DialogContent>
      <DialogActions sx={{ flexWrap: 'wrap' }}>
        <Button disabled={busy} onClick={onClose}>{tr('닫기', 'Close')}</Button>
        <Button disabled={busy} onClick={() => void issueViaApi()}>{tr('API로 발급', 'Issue via API')}</Button>
        <Button variant="contained" disabled={busy || !file} onClick={() => void importResult()}>
          {tr('발급 결과 가져오기', 'Import result')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
