import { useEffect, useRef, useState } from 'react';
import {
  Alert, Autocomplete, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent,
  DialogTitle, IconButton, MenuItem, TextField, Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import { useTranslation } from 'react-i18next';
import { api } from '../../services/api';
import HsnSacSearchDialog from './HsnSacSearchDialog';
import { mvsBodyOutlinedBtnSx, mvsBodyPrimaryBtnSx } from '../../theme/mvsLayout';

type PartyOption = { id: number; name: string; address?: string; business_number?: string; city?: string; pin?: string | number };
type Options = { company: PartyOption & { gstins: string[] }; customers: PartyOption[]; approvers: { id: number; username: string }[] };
type Address = { address: string; city: string; pin: string };
type Line = { id: number; item_name: string; hsn_sac: string; quantity: string; unit: string; unit_price: string; tax_rate: string };
const emptyLine = (id: number): Line => ({ id, item_name: '', hsn_sac: '', quantity: '1', unit: 'NOS', unit_price: '', tax_rate: '' });
const blankAddress = { address: '', city: '', pin: '' };
const pinPattern = /\b[1-9]\d{5}\b/;
const stateOrCountry = /^(?:andhra pradesh|arunachal pradesh|assam|bihar|chandigarh|chhattisgarh|delhi|goa|gujarat|haryana|himachal pradesh|jammu and kashmir|jharkhand|karnataka|kerala|ladakh|lakshadweep|madhya pradesh|maharashtra|manipur|meghalaya|mizoram|nagaland|odisha|orissa|puducherry|punjab|rajasthan|sikkim|tamil nadu|telangana|tripura|uttar pradesh|uttarakhand|west bengal|india)$/i;
const getAddress = (option?: PartyOption): Address => {
  const address = option?.address ?? '';
  const pin = pinPattern.exec(address);
  const postalAddress = address.replace(pinPattern, '');
  const segments = postalAddress.split(/[,;\n]+/).map(value => value.trim().replace(/\s*[-–]+$/, '').trim()).filter(Boolean);
  const knownCity = [...postalAddress.matchAll(/\b(Bengaluru|Bangalore|New Delhi|Delhi|Mumbai|Chennai|Hyderabad|Kolkata|Pune|Ahmedabad|Gurugram|Gurgaon|Noida)\b(?!\s+(?:road|highway)\b)/gi)].pop()?.[0];
  const candidate = pin && segments.length >= 2
    ? [...segments].reverse().find(value => !stateOrCountry.test(value))
    : undefined;
  const city = option?.city?.trim() || knownCity ||
    (candidate && /^[\p{L}][\p{L} .'-]{2,49}$/u.test(candidate)
      && !/\b(road|street|lane|sector|block|phase|colony|layout|industrial|post|taluk|district)\b/i.test(candidate) ? candidate : '');
  const registeredPin = String(option?.pin ?? '').trim();
  return { address: address.slice(0, 100), city, pin: /^[1-9]\d{5}$/.test(registeredPin) ? registeredPin : pin?.[0] ?? '' };
};
const fieldRow = { display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, minmax(0, 1fr))' }, gap: 1.5 } as const;
const partyRow = { display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))' }, gap: 2 } as const;
const sectionSx = { border: '1px solid', borderColor: 'divider', borderRadius: 1, p: 1.5, minWidth: 0, display: 'grid', gap: 1.5, alignContent: 'start' } as const;
const itemColumns = 'minmax(0, 2.1fr) minmax(0, 1.55fr) minmax(0, 0.65fr) minmax(0, 0.7fr) minmax(0, 0.9fr) minmax(0, 0.75fr) minmax(0, 0.95fr) 32px';
const itemRow = { display: 'grid', gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: itemColumns }, alignItems: 'center', gap: 1, p: 1 } as const;

const units = ['NOS', 'PCS', 'UNT', 'KGS', 'GMS', 'MTR', 'LTR', 'BOX', 'SET', 'OTH'];
const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const round = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const todayInIndia = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', dateStyle: 'short' }).format(new Date());
const invoiceDueDate = (date: string) => {
  const result = new Date(`${date}T12:00:00Z`);
  if (Number.isNaN(result.getTime())) return '';
  result.setUTCDate(result.getUTCDate() + 30);
  return result.toISOString().slice(0, 10);
};
const gstinPattern = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[A-Z0-9]$/;

export default function EInvoiceDraftDialog({ onClose, onCreated }: {
  onClose: () => void;
  onCreated: (invoice: unknown) => void;
}) {
  const { i18n } = useTranslation();
  const tr = (ko: string, en: string) => i18n.language?.startsWith('en') ? en : ko;
  const [options, setOptions] = useState<Options>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [buyer, setBuyer] = useState<PartyOption | null>(null);
  const [sellerAddress, setSellerAddress] = useState<Address>(blankAddress);
  const [sellerGstin, setSellerGstin] = useState('');
  const [buyerAddress, setBuyerAddress] = useState<Address>(blankAddress);
  const [number, setNumber] = useState('');
  const [numberError, setNumberError] = useState(false);
  const [date, setDate] = useState(todayInIndia);
  const [due, setDue] = useState(() => invoiceDueDate(todayInIndia()));
  const [pos, setPos] = useState('');
  const [approver, setApprover] = useState<Options['approvers'][number] | null>(null);
  const [lines, setLines] = useState([emptyLine(1)]);
  const [searchLine, setSearchLine] = useState<number>();
  const [review, setReview] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const nextId = useRef(2);
  const submitting = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    api.get('/accounting/e-invoices/draft-options', { signal: controller.signal })
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        if (!data.success) return setLoadFailed(true);
        setOptions(data.data);
        setSellerAddress(getAddress(data.data.company));
        setSellerGstin(data.data.company.gstins[0] ?? '');
        if (data.data.approvers.length === 1) setApprover(data.data.approvers[0]);
      })
      .catch(() => { if (!controller.signal.aborted) setLoadFailed(true); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    setNumber('');
    setNumberError(false);
    if (!date) return;
    const controller = new AbortController();
    api.get('/accounting/e-invoices/draft-number', { params: { invoice_date: date }, signal: controller.signal })
      .then(({ data }) => {
        if (!controller.signal.aborted) setNumber(data.data.invoice_number);
      })
      .catch(() => { if (!controller.signal.aborted) setNumberError(true); });
    return () => controller.abort();
  }, [date]);
  const buyerGstin = (buyer?.business_number || '').trim().toUpperCase();
  const itemSubtotal = (item: Line) => round(Number(item.quantity) * Number(item.unit_price));
  const itemTax = (item: Line) => round(itemSubtotal(item) * Number(item.tax_rate) / 100);
  const subtotal = round(lines.reduce((sum, item) => sum + itemSubtotal(item), 0));
  const tax = round(lines.reduce((sum, item) => sum + itemTax(item), 0));
  const intra = Boolean(pos && sellerGstin.slice(0, 2) === pos);
  const cgst = round(lines.reduce((sum, item) => sum + round(itemTax(item) / 2), 0));
  const updateLine = (id: number, key: Exclude<keyof Line, 'id'>, value: string) =>
    setLines(rows => rows.map(row => row.id === id ? { ...row, [key]: value } : row));

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting.current) return;
    setError('');
    if (!review) {
      if (!buyer || !approver || !gstinPattern.test(sellerGstin) || !gstinPattern.test(buyerGstin) || sellerGstin === buyerGstin) {
        setError(tr('공급자·구매자 GSTIN과 승인자를 확인해 주세요.', 'Check the supplier and buyer GSTINs and select an approver.'));
        return;
      }
      setReview(true);
      return;
    }
    submitting.current = true;
    setSaving(true);
    try {
      const { data } = await api.post('/accounting/e-invoices', {
        invoice_date: date, due_date: due, transaction_type: 'B2B',
        customer_id: buyer?.id, approver_user_id: approver?.id,
        gst_details: { seller: sellerAddress, seller_gstin: sellerGstin, buyer: buyerAddress, place_of_supply: pos, auto_number: true },
        items: lines.map(({ id, quantity, unit_price, tax_rate, ...item }) => ({
          ...item, quantity: Number(quantity), unit_price: Number(unit_price), tax_rate: Number(tax_rate),
        })),
      });
      if (!data.success || !data.data) throw new Error('Invoice was not saved');
      onCreated(data.data);
    } catch (error: any) {
      setError(error?.response?.data?.message || tr('전자세금계산서를 저장하지 못했습니다.', 'Could not save the e-invoice.'));
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  };

  const addressFields = (label: string, address: Address, setAddress: (address: Address) => void) => (
    <Box sx={{ ...fieldRow, gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' } }}>
      <TextField required size="small" sx={{ gridColumn: '1 / -1' }} label={tr(label + ' 주소', label === '공급자' ? 'Supplier address' : 'Buyer address')}
        value={address.address} onChange={e => setAddress({ ...address, address: e.target.value })}
        inputProps={{ minLength: 3, maxLength: 100 }} />
      <TextField required size="small" label={tr(label + ' 도시', label === '공급자' ? 'Supplier city' : 'Buyer city')}
        value={address.city} onChange={e => setAddress({ ...address, city: e.target.value })}
        inputProps={{ minLength: 3, maxLength: 50 }} />
      <TextField required size="small" label={tr(label + ' PIN', label === '공급자' ? 'Supplier PIN' : 'Buyer PIN')}
        value={address.pin} onChange={e => setAddress({ ...address, pin: e.target.value })}
        inputProps={{ pattern: '[1-9][0-9]{5}', maxLength: 6, inputMode: 'numeric' }} />
    </Box>
  );

  const itemLabels = [tr('품목명', 'Item'), 'HSN/SAC', tr('수량', 'Qty'), tr('단위', 'Unit'), tr('단가', 'Price'), 'GST %', tr('합계', 'Amount')];
  const itemHeader = (
    <Box sx={{ ...itemRow, display: { xs: 'none', md: 'grid' }, typography: 'caption', fontWeight: 700, bgcolor: 'action.hover' }}>
      {itemLabels.map(label => <Box key={label}>{label}</Box>)}
    </Box>
  );
  const reviewParty = (label: string, name: string | undefined, gstin: string, address: Address) => (
    <Box sx={{ ...sectionSx, gap: 0.5, overflowWrap: 'anywhere' }}>
      <Typography variant="subtitle2" fontWeight={700}>{label}</Typography>
      <Typography variant="body2">{name} · GSTIN {gstin}</Typography>
      <Typography variant="body2" color="text.secondary">{address.address}, {address.city} {address.pin}</Typography>
    </Box>
  );
  const totalRow = (label: string, amount: number, bold = false) => (
    <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, typography: 'body2', fontWeight: bold ? 700 : 400 }}>
      <span>{label}</span><span>{money.format(amount)}</span>
    </Box>
  );

  return (
    <Dialog open onClose={saving ? undefined : onClose} maxWidth="lg" fullWidth aria-labelledby="gst-invoice-title">
      <Box component="form" onSubmit={handleSubmit} sx={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        <DialogTitle id="gst-invoice-title">
          <Typography component="span" variant="h5" sx={{ display: 'block', fontWeight: 700, letterSpacing: 1 }}>TAX INVOICE</Typography>
          <Typography component="span" variant="body2" color="text.secondary">{tr('인도 GST 전자세금계산서 · 국내 B2B', 'India GST e-invoice · Domestic B2B')}</Typography>
        </DialogTitle>
        <DialogContent dividers>
          <Box sx={{ display: 'grid', gap: 2 }}>
            {error && <Alert severity="error">{error}</Alert>}
            {loadFailed && <Alert severity="error">{tr('작성 정보를 불러오지 못했습니다. 창을 닫고 다시 열어 주세요.', 'Could not load invoice options. Close and reopen this dialog.')}</Alert>}
            {!options && !loadFailed && <CircularProgress aria-label={tr('작성 정보 불러오는 중', 'Loading invoice options')} size={24} />}
            {options && !review && <>
              <Box sx={sectionSx}>
                <Typography variant="subtitle2" fontWeight={700}>{tr('송장 정보', 'Invoice details')}</Typography>
                <Box sx={fieldRow}>
                  <TextField label={tr('송장 번호', 'Invoice number')} size="small" value={number}
                    slotProps={{ input: { readOnly: true }, inputLabel: { shrink: true } }}
                    placeholder={tr('저장 시 자동 발번', 'Assigned on save')}
                    helperText={numberError ? tr('저장 시 번호가 자동으로 부여됩니다.', 'A number will be assigned on save.') : undefined} />
                  <TextField required type="date" size="small" label={tr('송장일', 'Invoice date')} value={date}
                    slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: todayInIndia() } }} onChange={e => {
                      if (!due || due === invoiceDueDate(date)) setDue(invoiceDueDate(e.target.value));
                      setDate(e.target.value);
                    }} />
                  <TextField required type="date" size="small" label={tr('만기일', 'Due date')} value={due}
                    slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: date } }} onChange={e => setDue(e.target.value)} />
                  <TextField required size="small" label={tr('공급지 GST 주 코드', 'Place of supply GST state code')}
                    value={pos} inputProps={{ pattern: '(0[1-9]|[12][0-9]|3[0-8]|97)', maxLength: 2, inputMode: 'numeric' }}
                    onChange={e => setPos(e.target.value)} />
                  <Autocomplete options={options.approvers} value={approver} getOptionLabel={option => option.username}
                    onChange={(_, option) => setApprover(option)}
                    renderInput={params => <TextField {...params} required label={tr('승인자', 'Approver')} size="small" />} />
                </Box>
              </Box>
              <Box sx={partyRow}>
                <Box sx={sectionSx}>
                  <Typography variant="subtitle2" fontWeight={700}>{tr('공급자', 'Supplier')}</Typography>
                  <Typography variant="body2" fontWeight={600}>{options.company.name}</Typography>
                  {options.company.gstins.length > 1 ? (
                    <TextField select size="small" label="GSTIN" value={sellerGstin} onChange={e => setSellerGstin(e.target.value)}>
                      {options.company.gstins.map(gstin => <MenuItem key={gstin} value={gstin}>{gstin}</MenuItem>)}
                    </TextField>
                  ) : (
                    <Typography variant="caption" color={sellerGstin ? 'text.secondary' : 'error'}>
                      GSTIN: {sellerGstin || tr('회사에 유효한 GSTIN을 등록해 주세요.', 'Register a valid GSTIN for the supplier company.')}
                    </Typography>
                  )}
                  {addressFields('공급자', sellerAddress, setSellerAddress)}
                </Box>
                <Box sx={sectionSx}>
                  <Typography variant="subtitle2" fontWeight={700}>{tr('청구 대상', 'Bill to')}</Typography>
                  <Autocomplete options={options.customers} value={buyer}
                    getOptionLabel={option => [option.name, option.business_number].filter(Boolean).join(' · ')}
                    onChange={(_, option) => {
                      setBuyer(option);
                      setBuyerAddress(getAddress(option ?? undefined));
                      setPos((option?.business_number || '').trim().slice(0, 2));
                    }}
                    renderInput={params => <TextField {...params} required label={tr('구매자', 'Buyer')} size="small" />} />
                  {addressFields('구매자', buyerAddress, setBuyerAddress)}
                </Box>
              </Box>
              <Typography variant="subtitle2" fontWeight={700}>{tr('품목', 'Items')}</Typography>
              <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 1, overflow: 'hidden' }}>
                {itemHeader}
                {lines.map((line, index) => (
                  <Box key={line.id} sx={{ ...itemRow, borderBottom: '1px solid', borderColor: 'divider', '&:last-child': { borderBottom: 0 } }}>
                    <TextField required size="small" label={tr('품목명', 'Item') + ' ' + (index + 1)} value={line.item_name}
                      inputProps={{ maxLength: 100 }} onChange={e => updateLine(line.id, 'item_name', e.target.value)} />
                    <Box sx={{ display: 'flex', gap: 0.5, minWidth: 0 }}>
                      <TextField required fullWidth size="small" label="HSN/SAC" value={line.hsn_sac} sx={{ minWidth: 0 }}
                        inputProps={{ pattern: '[0-9]{4,8}', maxLength: 8, inputMode: 'numeric' }}
                        onChange={e => updateLine(line.id, 'hsn_sac', e.target.value)} />
                      <Button size="small" sx={{ minWidth: 0, flexShrink: 0, px: 0.5 }} onClick={() => setSearchLine(line.id)}>{tr('검색', 'Find')}</Button>
                    </Box>
                    <TextField required size="small" type="number" label={tr('수량', 'Qty')} value={line.quantity}
                      inputProps={{ min: 0.01, step: 0.01 }} onChange={e => updateLine(line.id, 'quantity', e.target.value)} />
                    <TextField select size="small" label={tr('단위', 'Unit')} value={line.unit} onChange={e => updateLine(line.id, 'unit', e.target.value)}>
                      {units.map(unit => <MenuItem key={unit} value={unit}>{unit}</MenuItem>)}
                    </TextField>
                    <TextField required size="small" type="number" label={tr('단가', 'Price')} value={line.unit_price}
                      inputProps={{ min: 0.01, step: 0.01 }} onChange={e => updateLine(line.id, 'unit_price', e.target.value)} />
                    <TextField required size="small" type="number" label="GST %" value={line.tax_rate}
                      inputProps={{ min: 0, max: 100, step: 0.01 }} onChange={e => updateLine(line.id, 'tax_rate', e.target.value)} />
                    <Typography variant="body2" textAlign="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{money.format(itemSubtotal(line) + itemTax(line))}</Typography>
                    <IconButton aria-label={tr('품목 삭제', 'Remove item')} disabled={lines.length === 1}
                      onClick={() => setLines(rows => rows.filter(row => row.id !== line.id))}><DeleteOutlineIcon /></IconButton>
                  </Box>
                ))}
              </Box>
              <Box><Button variant="outlined" sx={mvsBodyOutlinedBtnSx} startIcon={<AddIcon />} onClick={() => {
                const newLine = emptyLine(nextId.current++);
                setLines(rows => [...rows, newLine]);
              }}>{tr('품목 추가', 'Add item')}</Button></Box>
            </>}
            {review && <>
              <Box sx={sectionSx}>
                <Typography variant="subtitle2" fontWeight={700}>{tr('송장 정보', 'Invoice details')}</Typography>
                <Typography variant="body2">{number || tr('저장 시 자동 발번', 'Assigned on save')} · {date} · {tr('만기일', 'Due date')} {due}</Typography>
                <Typography variant="body2">{tr('공급지', 'Place of supply')} {pos} · {tr('승인자', 'Approver')} {approver?.username}</Typography>
              </Box>
              <Box sx={partyRow}>
                {reviewParty(tr('공급자', 'Supplier'), options?.company?.name, sellerGstin, sellerAddress)}
                {reviewParty(tr('청구 대상', 'Bill to'), buyer?.name, buyerGstin, buyerAddress)}
              </Box>
              <Typography variant="subtitle2" fontWeight={700}>{tr('품목', 'Items')}</Typography>
              <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 1, overflow: 'hidden' }}>
                {itemHeader}
                {lines.map(line => (
                  <Box key={line.id} sx={{ ...itemRow, typography: 'body2', overflowWrap: 'anywhere', borderTop: '1px solid', borderColor: 'divider' }}>
                    {[
                      line.item_name, line.hsn_sac, line.quantity, line.unit,
                      money.format(Number(line.unit_price)), `${line.tax_rate}%`,
                      money.format(itemSubtotal(line) + itemTax(line)),
                    ].map((value, index) => (
                      <Box key={itemLabels[index]} sx={{ fontWeight: index === itemLabels.length - 1 ? 700 : undefined }}>
                        <Typography variant="caption" color="text.secondary" sx={{ display: { xs: 'block', md: 'none' } }}>
                          {itemLabels[index]}
                        </Typography>
                        {value}
                      </Box>
                    ))}
                  </Box>
                ))}
              </Box>
            </>}
            {options && (
              <Box sx={{ ...sectionSx, width: { xs: '100%', sm: 360 }, justifySelf: 'end', gap: 0.75 }}>
                <Typography variant="subtitle2" fontWeight={700}>{tr('세금/합계', 'Tax summary')}</Typography>
                {totalRow(tr('공급가액', 'Taxable value'), subtotal)}
                {intra ? <>{totalRow('CGST', cgst)}{totalRow('SGST', round(tax - cgst))}</> : totalRow('IGST', tax)}
                <Box sx={{ pt: 0.75, borderTop: '1px solid', borderColor: 'divider' }}>
                  {totalRow(tr('최종 합계', 'Grand total'), round(subtotal + tax), true)}
                </Box>
              </Box>
            )}
          </Box>
        </DialogContent>
        <DialogActions>
          <Button variant="outlined" sx={mvsBodyOutlinedBtnSx} onClick={review ? () => { setReview(false); setError(''); } : onClose} disabled={saving}>
            {review ? tr('수정', 'Edit') : tr('닫기', 'Close')}
          </Button>
          <Button type="submit" variant="contained" sx={mvsBodyPrimaryBtnSx} disabled={!options || saving}>
            {saving ? tr('저장 중', 'Saving') : review ? tr('승인 요청', 'Request approval') : tr('검토', 'Review')}
          </Button>
        </DialogActions>
      </Box>
      {searchLine !== undefined && <HsnSacSearchDialog electronic onClose={() => setSearchLine(undefined)} onSelect={code => {
        updateLine(searchLine, 'hsn_sac', code);
        setSearchLine(undefined);
      }} />}
    </Dialog>
  );
}
