import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  Alert, Box, Button, Card, CardContent, Dialog, DialogActions, DialogContent, DialogTitle, LinearProgress, MenuItem,
  Stack, Table, TableBody, TableCell, TableContainer, TableHead, TablePagination, TableRow, TextField, Typography, useTheme,
} from '@mui/material';
import { useTranslation } from 'react-i18next';
import { accountingService } from '../../services/api';
import { getMvsDialogPaperSx } from '../../components/Common/mvsDialogShell';
import QRCode from 'qrcode';

type Ledger = Awaited<ReturnType<typeof accountingService.getPettyCashLedger>>;
type Participant = { id: number; name: string };
type FundingShortfall = { plannedAmount: number; amount: number; description: string };

const isReceiptImage = (type: string) => type === 'image/png' || type === 'image/jpeg';
const receiptExtension = /\.(pdf|png|jpe?g)$/i;
const receiptExtensions: Record<string, string> = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' };
const ledgerRefreshIntervalMs = 10_000;

export default function PettyCashLedger({ companyId, canRecord, today, onRequestFunds, onOpenVoucher, viewerId, people = [], viewAll = false, onRequestForRecipient }: {
  companyId: number; canRecord: boolean; today: string; onRequestFunds: (shortfall?: FundingShortfall) => void;
  onOpenVoucher: (id: number) => void;
  onRequestForRecipient?: (id?: number) => void;
  viewerId?: number; people?: Participant[]; viewAll?: boolean;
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
  const [historyReceipt, setHistoryReceipt] = useState<{ id: number; description: string } | null>(null);
  const [historyPreview, setHistoryPreview] = useState<{ url: string; type: string } | 'failed' | null>(null);
  const [receiptUploadId, setReceiptUploadId] = useState<string>();
  const [qrUpload, setQrUpload] = useState<{ id: string; url: string; image: string } | null>(null);
  const [qrLoading, setQrLoading] = useState(false);
  const [error, setError] = useState('');
  const [ledgerLoadError, setLedgerLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const ledgerRead = useRef<AbortController | null>(null);
  const [reloadCount, setReloadCount] = useState(0);
  const [customRange, setCustomRange] = useState<{ start: string; end: string } | null>(null);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [selectedCustodian, setSelectedCustodian] = useState('');
  const request = useRef<{
    kind: typeof kind; amount: number; description: string; date: string; receipt: File | null; receiptUploadId?: string;
    key: string;
  } | null>(null);
  const returning = kind === 'return';
  const exceedsBalance = ledger !== null && Number(amount) > 0 &&
    Math.round(Number(amount) * 100) > Math.round(ledger.balance * 100);
  const shortfall = !returning && exceedsBalance && ledger && Number.isSafeInteger(Math.round(Number(amount) * 100))
    ? { plannedAmount: Math.round(Number(amount) * 100) / 100,
        amount: (Math.round(Number(amount) * 100) - Math.round(ledger.balance * 100)) / 100,
        description: description.trim() }
    : undefined;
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
    let loaded = false;
    setLedger(null);
    setLedgerLoadError(false);
    const refresh = async () => {
      if (ledgerRead.current || savingRef.current) return;
      const read = new AbortController();
      ledgerRead.current = read;
      try {
        const data = await accountingService.getPettyCashLedger(companyId, read.signal);
        if (read.signal.aborted) return;
        loaded = true;
        setLedger(data);
        setLedgerLoadError(false);
      } catch {
        if (!read.signal.aborted && !loaded) setLedgerLoadError(true);
      } finally {
        if (ledgerRead.current === read) ledgerRead.current = null;
      }
    };
    const refreshWhenVisible = () => {
      if (!document.hidden) void refresh();
    };
    void refresh();
    const timer = window.setInterval(refreshWhenVisible, ledgerRefreshIntervalMs);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    window.addEventListener('focus', refreshWhenVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
      window.removeEventListener('focus', refreshWhenVisible);
      ledgerRead.current?.abort();
      ledgerRead.current = null;
    };
  }, [companyId, reloadCount]);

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
    if (savingRef.current || !canRecord || (!receipt && !receiptUploadId)) return;
    savingRef.current = true;
    ledgerRead.current?.abort();
    ledgerRead.current = null;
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
      setLedger(current => ({ ...data, fundingApprovers: data.fundingApprovers ?? current?.fundingApprovers }));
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
      savingRef.current = false;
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

  useEffect(() => {
    if (!historyReceipt) return;
    let active = true;
    let url: string | undefined;
    accountingService.downloadPettyCashReceipt(companyId, historyReceipt.id).then(blob => {
      if (!active) return;
      if (!receiptExtensions[blob.type]) throw new Error('INVALID_PETTY_CASH_RECEIPT');
      url = URL.createObjectURL(blob);
      setHistoryPreview({ url, type: blob.type });
    }).catch(() => {
      if (active) setHistoryPreview('failed');
    });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [companyId, historyReceipt]);

  const openHistoryReceipt = (entry: { id: number; description: string }) => {
    setHistoryPreview(null);
    setHistoryReceipt({ id: entry.id, description: entry.description });
  };

  const downloadReceipt = async (id: number) => {
    setError('');
    try {
      const blob = await accountingService.downloadPettyCashReceipt(companyId, id);
      const extension = receiptExtensions[blob.type];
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
  const peopleById = new Map(people.map(person => [person.id, person.name]));
  const personName = (id?: number | null) => id ? (peopleById.get(id) ?? `#${id}`) : '—';
  const fundingApprovers = ledger?.fundingApprovers ?? [];
  const custodianIds = [...new Set([
    viewerId,
    ...(ledger?.entries.map(entry => entry.custodian_id) ?? []),
    ...fundingApprovers.map(entry => entry.custodian_id),
  ])]
    .filter((id): id is number => id != null);
  const showCustodian = viewAll || custodianIds.some(id => id !== viewerId);
  const selectedId = selectedCustodian === 'all'
    ? undefined
    : custodianIds.find(id => String(id) === selectedCustodian) ?? viewerId;
  const viewingOther = selectedId != null && selectedId !== viewerId;
  const approverLabel = selectedId != null
    ? fundingApprovers.find(entry => entry.custodian_id === selectedId)?.approver_name
    : fundingApprovers.map(entry =>
      `${personName(entry.custodian_id)} — ${entry.approver_name ?? label('fundingApproverUnassigned')}`).join(' · ');
  const visibleEntries = useMemo(() => (ledger?.entries ?? []).filter(entry =>
    selectedId == null || entry.custodian_id === selectedId), [ledger, selectedId]);
  const displayedBalance = viewingOther
    ? visibleEntries.some(entry => entry.kind === 'funding')
      ? visibleEntries.reduce((total, entry) =>
        total + Math.round(Number(entry.amount) * 100) * (entry.kind === 'funding' ? 1 : -1), 0) / 100
      : undefined
    : ledger?.balance;
  const displayedFromDate = customRange?.start ?? '';
  const displayedToDate = customRange?.end ?? '';
  const updateDateRange = (start: string, end: string) => {
    setCustomRange({ start, end });
    setPage(0);
  };
  const invalidRange = Boolean(displayedFromDate && displayedToDate && displayedFromDate > displayedToDate);
  const entries = invalidRange ? [] : visibleEntries.filter(entry =>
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
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} useFlexGap flexWrap="wrap"
              justifyContent="space-between" alignItems={{ sm: 'center' }}>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ sm: 'center' }}>
                <Typography id="petty-cash-title" variant="h6">{label('title')}</Typography>
                {showCustodian && (
                  <TextField select size="small" label={label('selectCustodian')} sx={{ minWidth: { sm: 200 } }}
                    value={selectedId == null ? 'all' : String(selectedId)} onChange={event => {
                      setSelectedCustodian(event.target.value);
                      setCustomRange(null);
                      setSearch('');
                      setPage(0);
                    }}>
                    <MenuItem value="all">{label('allCustodians')}</MenuItem>
                    {custodianIds.map(id => (
                      <MenuItem key={id} value={String(id)}>{id === viewerId ? label('myLedger') : personName(id)}</MenuItem>
                    ))}
                  </TextField>
                )}
              </Stack>
              {(onRequestForRecipient || (canRecord && !viewingOther)) && (
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
                  {canRecord && !viewingOther && <><Button variant="outlined" onClick={toggleReturn}
                    disabled={saving || qrLoading || (!returning && !(ledger && ledger.balance > 0))}>
                    {label(returning ? 'cancelReturn' : 'returnBalance')}
                  </Button>
                  <Button variant="contained" onClick={() => onRequestFunds(shortfall)}
                    disabled={saving || (ledger?.balance !== 0 && !shortfall)}>
                    {label('requestFunds')}
                  </Button></>}
                  {onRequestForRecipient && (
                    <Button variant="outlined" disabled={saving} onClick={() => onRequestForRecipient(selectedId)}>
                      {label('requestForRecipient')}
                    </Button>
                  )}
                </Stack>
              )}
            </Stack>
            {(error || ledgerLoadError) && (
              <Alert severity="error" action={!ledger && (
                <Button color="inherit" size="small" onClick={() => setReloadCount(count => count + 1)}>
                  {label('retry')}
                </Button>
              )}>
                {error || label('loadFailed')}
              </Alert>
            )}
            {!ledger && !ledgerLoadError && <LinearProgress />}
            {ledger && (
              <Typography variant="body2">
                <Box component="strong" sx={{ mr: 1 }}>{label('fundingApprover')}</Box>
                {approverLabel || label('fundingApproverUnassigned')}
              </Typography>
            )}
            {ledger && visibleEntries.length === 0 && (
              <Typography role="status" variant="body2" color="text.secondary">
                {label('empty')}
              </Typography>
            )}
            {ledger && ledger.entries.length > 0 && (
              <>
                {displayedBalance != null && <Stack spacing={0.75} sx={{ p: 2, bgcolor: 'action.hover', borderRadius: 1 }}>
                  <Typography variant="h6" color="error.main"
                    sx={{ fontVariantNumeric: 'tabular-nums' }}>
                    {label(showCustodian && !viewingOther ? 'ownBalance' : 'balance')} <Box component="strong" sx={{ fontWeight: 700 }}>{money(displayedBalance)}</Box>
                  </Typography>
                  {!viewingOther && <Typography variant="body2" color="text.secondary">{label('fundingHint')}</Typography>}
                </Stack>}
                {canRecord && !viewingOther && (ledger.balance > 0 || returning) && (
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
                    {exceedsBalance && (
                      <Alert severity="warning">
                        {shortfall ? t('expenseApproval.pettyCash.shortfallRequestHint', { amount: money(shortfall.amount) })
                          : label(returning ? 'returnExceedsBalance' : 'shortfallHint')}
                      </Alert>
                    )}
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
      {ledger && visibleEntries.length > 0 && (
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
                    helperText={invalidRange ? label('invalidRange') : undefined}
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
                          {showCustodian && <TableCell>{label('custodian')}</TableCell>}
                          <TableCell>{label('description')}</TableCell>
                          <TableCell>{label('entryApprover')}</TableCell>
                          <TableCell>{label('entryReferences')}</TableCell>
                          <TableCell align="right">{label('amount')}</TableCell>
                          <TableCell>{label('historyProof')}</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {entries.slice(currentPage * pageSize, (currentPage + 1) * pageSize).map(entry => {
                          const hasReceipt = entry.kind !== 'funding' && Boolean(entry.receipt_type);
                          return (
                            <TableRow key={entry.entry_key ?? `${entry.kind}-${entry.id}`}
                              hover={hasReceipt} sx={hasReceipt ? { cursor: 'pointer' } : undefined}
                              onClick={hasReceipt ? () => openHistoryReceipt(entry) : undefined}>
                              <TableCell sx={{ whiteSpace: 'nowrap' }}>{entry.date}</TableCell>
                              <TableCell sx={{ whiteSpace: 'nowrap' }}>{label(entry.kind)}</TableCell>
                              {showCustodian && <TableCell>{personName(entry.custodian_id)}</TableCell>}
                              <TableCell>
                                {entry.description || '—'}
                                {entry.funding_voucher_id && (
                                  <Button size="small" onClick={event => {
                                    event.stopPropagation();
                                    onOpenVoucher(entry.funding_voucher_id!);
                                  }}>
                                    {label('openShortfallVoucher')}
                                  </Button>
                                )}
                              </TableCell>
                              <TableCell>{personName(entry.approver_id)}</TableCell>
                              <TableCell>{entry.cc_user_ids?.map(personName).join(', ') || '—'}</TableCell>
                              <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                                {entry.kind === 'funding' ? '+' : '−'}{money(Number(entry.amount))}
                              </TableCell>
                              <TableCell sx={{ whiteSpace: 'nowrap' }}>
                                {entry.kind !== 'funding' && (hasReceipt
                                  ? <>
                                    <Button size="small" aria-haspopup="dialog" onClick={event => {
                                      event.stopPropagation();
                                      openHistoryReceipt(entry);
                                    }}>{label('previewReceipt')}</Button>
                                    <Button size="small" onClick={event => {
                                      event.stopPropagation();
                                      void downloadReceipt(entry.id);
                                    }}>{label('downloadReceipt')}</Button>
                                  </>
                                  : label('receiptMissing'))}
                              </TableCell>
                            </TableRow>
                          );
                        })}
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
        <Dialog open={Boolean(historyReceipt)} onClose={() => setHistoryReceipt(null)} fullWidth maxWidth="md"
          slotProps={{ paper: { sx: getMvsDialogPaperSx(theme) } }} aria-labelledby="petty-cash-history-preview-title">
          <DialogTitle id="petty-cash-history-preview-title">{label('previewReceipt')}</DialogTitle>
          <DialogContent dividers>
            {historyReceipt?.description && <Typography variant="body2" sx={{ mb: 1 }}>{historyReceipt.description}</Typography>}
            {!historyPreview ? <LinearProgress aria-label={label('previewReceipt')} />
              : historyPreview === 'failed' ? <Alert severity="error">{label('previewFailed')}</Alert>
              : isReceiptImage(historyPreview.type) ? (
                <Box component="img" src={historyPreview.url} alt={label('previewReceipt')}
                  sx={{ display: 'block', maxWidth: '100%', maxHeight: '65vh', mx: 'auto', objectFit: 'contain' }} />
              ) : (
                <Box component="iframe" src={historyPreview.url} title={label('previewReceipt')}
                  sx={{ display: 'block', width: '100%', height: '65vh', border: 0 }} />
              )}
          </DialogContent>
          <DialogActions>
            {historyReceipt && historyPreview && historyPreview !== 'failed' && (
              <Button component="a" href={historyPreview.url}
                download={`petty-cash-${historyReceipt.id}.${receiptExtensions[historyPreview.type]}`}>
                {label('downloadReceipt')}
              </Button>
            )}
            <Button onClick={() => setHistoryReceipt(null)}>{label('close')}</Button>
          </DialogActions>
        </Dialog>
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
