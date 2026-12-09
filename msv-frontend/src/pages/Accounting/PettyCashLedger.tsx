import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  Alert, Box, Button, Card, CardContent, Dialog, DialogActions, DialogContent, DialogTitle, LinearProgress,
  Stack, Table, TableBody, TableCell, TableContainer, TableHead, TablePagination, TableRow, TextField, Typography, useTheme,
} from '@mui/material';
import { useTranslation } from 'react-i18next';
import { accountingService } from '../../services/api';
import { getMvsDialogPaperSx } from '../../components/Common/mvsDialogShell';
import QRCode from 'qrcode';

type Ledger = Awaited<ReturnType<typeof accountingService.getPettyCashLedger>>;
type Entry = Ledger['entries'][number];
type FundingPeriod = { start: string; end: string; entries: Entry[] };

const isReceiptImage = (type: string) => type === 'image/png' || type === 'image/jpeg';
const receiptExtension = /\.(pdf|png|jpe?g)$/i;

function getLatestFundingPeriod(entries: Entry[]) {
  const chronological = [...entries].sort((a, b) => a.date.localeCompare(b.date) ||
    ((a.occurred_at && b.occurred_at)
      ? a.occurred_at.localeCompare(b.occurred_at)
      : (a.kind === b.kind ? 0 : a.kind === 'funding' ? -1 : 1)) || a.id - b.id);
  let latest: FundingPeriod | undefined;
  let active: FundingPeriod | undefined;
  let balance = 0;
  for (const entry of chronological) {
    if (!active && entry.kind === 'funding') {
      active = { start: entry.date, end: '', entries: [] };
      latest = active;
    }
    const cents = Math.round(Number(entry.amount) * 100);
    balance += entry.kind === 'funding' ? cents : -cents;
    if (!active) continue;
    active.entries.push(entry);
    if (balance <= 0) {
      active.end = entry.date;
      active = undefined;
    }
  }
  return latest;
}

export default function PettyCashLedger({ companyId, canRecord, today, onRequestFunds, onOpenVoucher }: {
  companyId: number; canRecord: boolean; today: string; onRequestFunds: () => void;
  onOpenVoucher: (id: number) => void;
}) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const label = (name: string) => t(`expenseApproval.pettyCash.${name}`);
  const [ledger, setLedger] = useState<Ledger | null>(null);
  const [kind, setKind] = useState<'expense' | 'return'>('expense');
  const [date, setDate] = useState(today);
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [receipt, setReceipt] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<{ file: File; url: string } | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [receiptUploadId, setReceiptUploadId] = useState<string>();
  const [qrUpload, setQrUpload] = useState<{ id: string; url: string; image: string } | null>(null);
  const [qrLoading, setQrLoading] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [reloadCount, setReloadCount] = useState(0);
  const [customRange, setCustomRange] = useState<{ start: string; end: string } | null>(null);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const request = useRef<{
    kind: typeof kind; amount: number; description: string; date: string; receipt: File | null; receiptUploadId?: string; key: string;
  } | null>(null);
  const returning = kind === 'return';
  const exceedsBalance = ledger !== null && Number(amount) > 0 &&
    Math.round(Number(amount) * 100) > Math.round(ledger.balance * 100);
  const previewUrl = imagePreview && imagePreview.file === receipt ? imagePreview.url : undefined;

  useEffect(() => {
    setPreviewOpen(false);
    if (!receipt || !(isReceiptImage(receipt.type) ||
      (!receipt.type && /\.(png|jpe?g)$/i.test(receipt.name)))) {
      setImagePreview(null);
      return;
    }
    const url = URL.createObjectURL(receipt);
    setImagePreview({ file: receipt, url });
    return () => URL.revokeObjectURL(url);
  }, [receipt]);

  useEffect(() => {
    const request = new AbortController();
    setLedger(null);
    setError('');
    accountingService.getPettyCashLedger(companyId, request.signal).then(data => {
      if (!request.signal.aborted) setLedger(data);
    }).catch(() => {
      if (!request.signal.aborted) setError(t('expenseApproval.pettyCash.loadFailed'));
    });
    return () => request.abort();
  }, [companyId, reloadCount, t]);

  useEffect(() => {
    if (!qrUpload) return;
    let stopped = false;
    let timer: number;
    const check = async () => {
      try {
        const ready = await accountingService.checkPettyCashReceiptUpload(companyId, qrUpload.id);
        if (stopped) return;
        if (ready) {
          setReceipt(null);
          setReceiptUploadId(qrUpload.id);
          setQrUpload(null);
          return;
        }
      } catch (error: any) {
        if (stopped) return;
        if (error?.response?.status === 404) {
          setError(t('expenseApproval.pettyCash.qrExpired'));
          setQrUpload(null);
          return;
        }
      }
      timer = window.setTimeout(check, 2000);
    };
    timer = window.setTimeout(check, 1000);
    return () => { stopped = true; window.clearTimeout(timer); };
  }, [companyId, qrUpload, t]);

  const attachReceipt = (file: File) => {
    if (!isReceiptImage(file.type) && file.type !== 'application/pdf' &&
      (file.type || !receiptExtension.test(file.name))) {
      setError(label('receiptUnsupported'));
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError(label('receiptTooLarge'));
      return;
    }
    setReceiptUploadId(undefined);
    setError('');
    setReceipt(file);
  };

  const openQrUpload = async () => {
    setQrLoading(true);
    setError('');
    try {
      const { id, token, lanHost } = await accountingService.createPettyCashReceiptUpload(companyId);
      const url = new URL('/expense-receipt-upload', window.location.origin);
      if (lanHost && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(url.hostname)) url.hostname = lanHost;
      url.search = new URLSearchParams({ token, purpose: 'petty-cash' }).toString();
      const image = await QRCode.toDataURL(url.href, { width: 220, margin: 2 });
      setQrUpload({ id, url: url.href, image });
    } catch {
      setError(label('qrFailed'));
    } finally {
      setQrLoading(false);
    }
  };

  const addEntry = async (event: FormEvent) => {
    event.preventDefault();
    if (saving || !canRecord || (!receipt && !receiptUploadId)) return;
    setSaving(true);
    setError('');
    try {
      const numericAmount = Number(amount);
      const previous = request.current;
      if (!previous || previous.kind !== kind || previous.amount !== numericAmount || previous.description !== description ||
          previous.date !== date || previous.receipt !== receipt || previous.receiptUploadId !== receiptUploadId) {
        const hex = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
        const key = [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
        request.current = { kind, amount: numericAmount, description, date, receipt, receiptUploadId, key };
      }
      const data = await accountingService.addPettyCashExpense(companyId, {
        kind, amount: numericAmount, description, spent_on: date, receipt: receipt ?? undefined, receiptUploadId,
        requestKey: request.current!.key,
      });
      request.current = null;
      setLedger(data);
      setDescription('');
      setAmount('');
      setReceipt(null);
      setReceiptUploadId(undefined);
      setKind('expense');
      if (data.fundingVoucherId) onOpenVoucher(data.fundingVoucherId);
    } catch (err: any) {
      const response = err.response?.data;
      if (response?.code === 'PETTY_CASH_INSUFFICIENT_BALANCE' && Number.isFinite(response.balance)) {
        setLedger(current => current && { ...current, balance: response.balance });
      } else {
        setError(response?.message || label('saveFailed'));
      }
    } finally {
      setSaving(false);
    }
  };

  const toggleReturn = () => {
    setKind(returning ? 'expense' : 'return');
    setDate(today);
    setDescription('');
    setAmount('');
    setReceipt(null);
    setReceiptUploadId(undefined);
    setError('');
  };

  const downloadReceipt = async (id: number) => {
    setError('');
    try {
      const blob = await accountingService.downloadPettyCashReceipt(companyId, id);
      const extensions: Record<string, string> = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' };
      const extension = extensions[blob.type];
      if (!extension) throw new Error('INVALID_PETTY_CASH_RECEIPT');
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `petty-cash-${id}.${extension}`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setError(label('downloadFailed'));
    }
  };
  const money = (value: number) => value.toLocaleString(i18n.language, { style: 'currency', currency: 'INR' });
  const query = search.trim().toLocaleLowerCase();
  const latestFundingPeriod = useMemo(() => getLatestFundingPeriod(ledger?.entries ?? []), [ledger]);
  const selectedPeriod = customRange ? undefined : latestFundingPeriod;
  const displayedFromDate = customRange?.start ?? selectedPeriod?.start ?? '';
  const displayedToDate = customRange?.end ?? selectedPeriod?.end ?? '';
  const updateDateRange = (start: string, end: string) => {
    setCustomRange({ start, end });
    setPage(0);
  };
  const periodEntries = selectedPeriod ? [...selectedPeriod.entries].reverse() : (ledger?.entries ?? []);
  const invalidRange = Boolean(displayedFromDate && displayedToDate && displayedFromDate > displayedToDate);
  const entries = invalidRange ? [] : periodEntries.filter(entry =>
    (!customRange || ((!customRange.start || entry.date >= customRange.start) && (!customRange.end || entry.date <= customRange.end))) &&
    (!query || entry.description.toLocaleLowerCase().includes(query))
  );
  const pageSize = 15;
  const currentPage = Math.min(page, Math.max(0, Math.ceil(entries.length / pageSize) - 1));

  return (
    <Stack spacing={2}>
      <Card variant="outlined" component="section" aria-labelledby="petty-cash-title" sx={{ borderColor: 'common.black' }}>
        <CardContent>
          <Stack spacing={2}>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} justifyContent="space-between" alignItems={{ sm: 'center' }}>
              <Typography id="petty-cash-title" variant="h6">{label('title')}</Typography>
              {canRecord && (
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
                  <Button variant="outlined" onClick={toggleReturn}
                    disabled={saving || qrLoading || (!returning && !(ledger && ledger.balance > 0))}>
                    {label(returning ? 'cancelReturn' : 'returnBalance')}
                  </Button>
                  <Button variant="contained" onClick={onRequestFunds} disabled={saving}>
                    {label('requestFunds')}
                  </Button>
                </Stack>
              )}
            </Stack>
            {error && (
              <Alert severity="error" action={!ledger && (
                <Button color="inherit" size="small" onClick={() => setReloadCount(count => count + 1)}>
                  {label('retry')}
                </Button>
              )}>
                {error}
              </Alert>
            )}
            {!ledger && !error && <LinearProgress />}
            {ledger?.entries.length === 0 && (
              <Typography role="status" variant="body2" color="text.secondary">
                {label('empty')}
              </Typography>
            )}
            {ledger && ledger.entries.length > 0 && (
              <>
                <Stack spacing={0.75} sx={{ p: 2, bgcolor: 'action.hover', borderRadius: 1 }}>
                  <Typography variant="h6" color="error.main"
                    sx={{ fontVariantNumeric: 'tabular-nums' }}>
                    {label('balance')} <Box component="strong" sx={{ fontWeight: 700 }}>{money(ledger.balance)}</Box>
                  </Typography>
                  <Typography variant="body2" color="text.secondary">{label('fundingHint')}</Typography>
                  {!exceedsBalance && <Typography variant="body2" color="text.secondary">{label('shortfallHint')}</Typography>}
                </Stack>
                {canRecord && (
                  <Stack component="form" onSubmit={addEntry} spacing={1.5} onPaste={event => {
                    if (saving || qrLoading || qrUpload) return;
                    const clipboard = event.clipboardData;
                    const image = Array.from(clipboard.files).find(file => file.type.startsWith('image/')) ??
                      Array.from(clipboard.items).find(item => item.kind === 'file' && item.type.startsWith('image/'))?.getAsFile();
                    if (!image) return;
                    event.preventDefault();
                    attachReceipt(image);
                  }}>
                    {returning && <Alert severity="info">{label('returnHint')}</Alert>}
                    {exceedsBalance && <Alert severity="warning">{label(returning ? 'returnExceedsBalance' : 'shortfallHint')}</Alert>}
                    <Stack spacing={1.5} direction={{ xs: 'column', sm: 'row' }}>
                      <TextField required size="small" type="date" label={label(returning ? 'depositDate' : 'date')} value={date}
                        sx={{ width: { xs: '100%', sm: 180 }, flexShrink: 0 }}
                        slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: today } }}
                        onChange={event => setDate(event.target.value)} />
                      <TextField required={!returning} size="small" fullWidth label={label(returning ? 'depositReference' : 'description')} value={description}
                        slotProps={{ htmlInput: { maxLength: 500 } }}
                        onChange={event => setDescription(event.target.value)} />
                      <TextField required size="small" type="number" label={label('amount')} value={amount}
                        sx={{ minWidth: 125 }}
                        slotProps={{ htmlInput: { min: 0.01, step: 0.01 } }}
                        onChange={event => setAmount(event.target.value)} />
                    </Stack>
                    <Stack spacing={1} direction={{ xs: 'column', sm: 'row' }} alignItems={{ sm: 'center' }}>
                      <Button component="label" variant="outlined" disabled={saving} sx={{ flexShrink: 0 }}>
                        {label(returning ? 'attachDepositProof' : 'attachReceipt')}
                        <input hidden type="file" accept=".pdf,.jpg,.jpeg,.png"
                          aria-label={label(returning ? 'attachDepositProof' : 'attachReceipt')}
                          onChange={event => {
                            const file = event.target.files?.[0];
                            event.target.value = '';
                            if (file) attachReceipt(file);
                          }} />
                      </Button>
                      <Button variant="outlined" disabled={saving || qrLoading} onClick={() => void openQrUpload()} sx={{ flexShrink: 0 }}>
                        {label('qrUpload')}
                      </Button>
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        {previewUrl ? (
                          <Button type="button" variant="outlined" onClick={() => setPreviewOpen(true)} aria-haspopup="dialog"
                            sx={{ gap: 1, maxWidth: '100%' }}>
                            <Box component="img" src={previewUrl} alt=""
                              sx={{ width: 32, height: '1.4em', objectFit: 'contain', flexShrink: 0 }} />
                            <Box component="span" sx={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {receipt?.name} · {label('previewReceipt')}
                            </Box>
                          </Button>
                        ) : (
                          <Typography variant="caption" sx={{ overflowWrap: 'anywhere' }}>
                            {receipt?.name || label(receiptUploadId ? 'qrReceiptReady' : 'receiptFormats')}
                          </Typography>
                        )}
                      </Box>
                      <Button type="submit" variant="contained" disabled={saving || exceedsBalance || (!receipt && !receiptUploadId)}
                        sx={{ flexShrink: 0 }}>{label(returning ? 'recordReturn' : 'addExpense')}</Button>
                    </Stack>
                    <Typography variant="caption" color="error.main" tabIndex={0}>
                      {label('pasteReceiptHint')}
                    </Typography>
                  </Stack>
                )}
              </>
            )}
          </Stack>
        </CardContent>
      </Card>
      {ledger && ledger.entries.length > 0 && (
        <Card variant="outlined" component="section" aria-labelledby="petty-cash-history-title" sx={{ minWidth: 0 }}>
          <CardContent>
            <Stack spacing={2}>
                <Typography id="petty-cash-history-title" variant="h6">{label('historyTitle')}</Typography>
                <Stack component="section" aria-label={label('searchHistory')} spacing={1} useFlexGap flexWrap="wrap"
                  direction={{ xs: 'column', sm: 'row' }} alignItems={{ sm: 'flex-start' }}>
                  <TextField type="date" size="small" label={label('fromDate')} value={displayedFromDate}
                    sx={{ minWidth: 165 }}
                    slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: displayedToDate || undefined } }}
                    onChange={event => updateDateRange(event.target.value, displayedToDate)} />
                  <TextField type="date" size="small" label={label('toDate')} value={displayedToDate}
                    sx={{ minWidth: 165 }} error={invalidRange}
                    helperText={invalidRange ? label('invalidRange') : selectedPeriod && !displayedToDate ? label('ongoingPeriod') : undefined}
                    slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: displayedFromDate || undefined } }}
                    onChange={event => updateDateRange(displayedFromDate, event.target.value)} />
                  <TextField size="small" label={label('searchHistory')} value={search}
                    onChange={event => { setSearch(event.target.value); setPage(0); }} />
                </Stack>
                {entries.length ? (
                  <>
                  <TableContainer>
                    <Table size="small" sx={{
                      '& .MuiTableBody-root .MuiTableRow-root': { height: 48 },
                      '& .MuiTableCell-body': { py: 0.75 },
                      '& .MuiTableCell-body .MuiButton-root': { minHeight: 32, py: 0.5, px: 1 },
                    }}>
                      <TableHead>
                        <TableRow>
                          <TableCell>{label('historyDate')}</TableCell>
                          <TableCell>{label('type')}</TableCell>
                          <TableCell>{label('description')}</TableCell>
                          <TableCell align="right">{label('amount')}</TableCell>
                          <TableCell>{label('historyProof')}</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {entries.slice(currentPage * pageSize, (currentPage + 1) * pageSize).map(entry => (
                          <TableRow key={entry.entry_key ?? `${entry.kind}-${entry.id}`}>
                            <TableCell sx={{ whiteSpace: 'nowrap' }}>{entry.date}</TableCell>
                            <TableCell sx={{ whiteSpace: 'nowrap' }}>{label(entry.kind)}</TableCell>
                            <TableCell>
                              {entry.description || '—'}
                              {entry.funding_voucher_id && (
                                <Button size="small" onClick={() => onOpenVoucher(entry.funding_voucher_id!)}>
                                  {label('openShortfallVoucher')}
                                </Button>
                              )}
                            </TableCell>
                            <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                              {entry.kind === 'funding' ? '+' : '−'}{money(Number(entry.amount))}
                            </TableCell>
                            <TableCell sx={{ whiteSpace: 'nowrap' }}>
                              {entry.kind !== 'funding' && (entry.receipt_type
                                ? <Button size="small" onClick={() => void downloadReceipt(entry.id)}>{label('downloadReceipt')}</Button>
                                : label('receiptMissing'))}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </TableContainer>
                  {entries.length > pageSize && (
                    <TablePagination component="div" count={entries.length} page={currentPage}
                      rowsPerPage={pageSize} rowsPerPageOptions={[]}
                      onPageChange={(_, nextPage) => setPage(nextPage)}
                      getItemAriaLabel={type => label(type === 'previous' ? 'previousPage' : 'nextPage')} />
                  )}
                  </>
                ) : !invalidRange && (
                  <Typography variant="body2" color="text.secondary">
                    {label(search || (customRange && (customRange.start || customRange.end)) ? 'noMatches' : 'empty')}
                  </Typography>
                )}
            </Stack>
          </CardContent>
        </Card>
      )}
        {previewUrl && (
          <Dialog open={previewOpen} onClose={() => setPreviewOpen(false)} fullWidth maxWidth="md"
            slotProps={{ paper: { sx: getMvsDialogPaperSx(theme) } }} aria-labelledby="petty-cash-preview-title">
            <DialogTitle id="petty-cash-preview-title">{label('previewReceipt')}</DialogTitle>
            <DialogContent dividers>
              <Box component="img" src={previewUrl} alt={receipt?.name}
                sx={{ display: 'block', maxWidth: '100%', maxHeight: '65vh', mx: 'auto', objectFit: 'contain' }} />
            </DialogContent>
            <DialogActions><Button onClick={() => setPreviewOpen(false)}>{label('close')}</Button></DialogActions>
          </Dialog>
        )}
        {qrUpload && (
          <Dialog open onClose={() => setQrUpload(null)} aria-labelledby="petty-cash-qr-title">
            <DialogTitle id="petty-cash-qr-title">{label('qrUpload')}</DialogTitle>
            <DialogContent>
              <Stack spacing={2} alignItems="center">
                <Typography variant="body2">{label('qrInstructions')}</Typography>
                <Box component="img" src={qrUpload.image} alt={label('qrUpload')} width={220} height={220} />
                <Button component="a" href={qrUpload.url} target="_blank" rel="noopener noreferrer">{label('qrOpenLink')}</Button>
              </Stack>
            </DialogContent>
            <DialogActions><Button onClick={() => setQrUpload(null)}>{label('close')}</Button></DialogActions>
          </Dialog>
        )}
    </Stack>
  );
}
