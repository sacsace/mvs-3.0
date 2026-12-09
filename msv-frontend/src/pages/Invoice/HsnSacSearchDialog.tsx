import { useEffect, useState } from 'react';
import {
  Alert, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent,
  DialogTitle, List, ListItemButton, ListItemText, TextField, Typography,
} from '@mui/material';
import { useTranslation } from 'react-i18next';
import { api } from '../../services/api';

interface CodeResult {
  code: string;
  description: string;
  kind: 'HSN' | 'SAC';
}

export default function HsnSacSearchDialog({ onClose, onSelect, electronic = false }: {
  onClose: () => void;
  onSelect: (code: string) => void;
  electronic?: boolean;
}) {
  const { i18n } = useTranslation();
  const tr = (ko: string, en: string) => i18n.language.startsWith('ko') ? ko : en;
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<{ query: string; rows: CodeResult[]; failed: boolean }>();
  const term = query.trim();

  useEffect(() => {
    if (term.length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await api.get(electronic ? '/accounting/e-invoices/hsn-sac' : '/accounting/invoices/hsn-sac', {
          params: { q: term },
          signal: controller.signal,
        });
        if (!controller.signal.aborted) {
          setResult({ query: term, rows: response.data.data, failed: false });
        }
      } catch {
        if (!controller.signal.aborted) setResult({ query: term, rows: [], failed: true });
      }
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [term, electronic]);

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" aria-labelledby="invoice-hsn-search-title">
      <DialogTitle id="invoice-hsn-search-title">{tr('HSN/SAC 코드 검색', 'Find HSN/SAC code')}</DialogTitle>
      <DialogContent>
        <TextField
          fullWidth autoFocus size="small"
          label={tr('코드 또는 품목 설명', 'Code or item description')}
          helperText={tr('두 글자 이상 입력하세요.', 'Enter at least two characters.')}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          inputProps={{ maxLength: 100, autoComplete: 'off' }}
        />
        {term.length >= 2 && (result?.query !== term ? (
          <Box role="status" sx={{ py: 2, textAlign: 'center' }}>
            <CircularProgress size={20} aria-label={tr('검색 중', 'Searching')} />
          </Box>
        ) : result.failed ? (
          <Alert severity="error" sx={{ mt: 1 }}>{tr('목록을 불러오지 못했습니다. 코드 직접 입력은 가능합니다.', 'Could not load the catalog. You can still enter a code manually.')}</Alert>
        ) : result.rows.length === 0 ? (
          <Typography sx={{ mt: 1 }} variant="body2">{tr('검색 결과가 없습니다. 코드를 직접 입력할 수 있습니다.', 'No matches. You can enter the code manually.')}</Typography>
        ) : (
          <List dense disablePadding sx={{ mt: 1 }}>
            {result.rows.map(row => (
              <ListItemButton key={`${row.kind}-${row.code}`} onClick={() => onSelect(row.code)}>
                <ListItemText primary={`${row.code} · ${row.kind}`} secondary={row.description || undefined} />
              </ListItemButton>
            ))}
          </List>
        ))}
      </DialogContent>
      <DialogActions><Button onClick={onClose}>{tr('닫기', 'Close')}</Button></DialogActions>
    </Dialog>
  );
}
