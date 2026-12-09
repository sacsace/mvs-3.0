import { Autocomplete, Box, TextField, Typography, type SxProps, type Theme } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { filterTdsReferences, getTdsReferences, type TdsReference } from './tdsReference';

interface TdsReferenceInputProps {
  field: 'section' | 'code';
  value: string;
  date: string;
  onManualEntry: (value: string) => void;
  onSelect: (option: TdsReference) => void;
  sx?: SxProps<Theme>;
}

export default function TdsReferenceInput({ field, value, date, onManualEntry, onSelect, sx }: TdsReferenceInputProps) {
  const { t, i18n } = useTranslation();
  const language = i18n.language?.startsWith('ko') ? 'ko' : 'en';
  const label = t(field === 'section' ? 'expenseApproval.voucher.tdsColSection' : 'expenseApproval.voucher.tdsColCode');

  return (
    <Autocomplete<TdsReference, false, false, true>
      freeSolo
      clearOnBlur
      openOnFocus
      selectOnFocus
      forcePopupIcon={false}
      fullWidth
      size="small"
      options={getTdsReferences(date)}
      value={value || null}
      getOptionKey={(option) => typeof option === 'string' ? option : option.code}
      getOptionLabel={(option) => typeof option === 'string' ? option : option[field]}
      filterOptions={(options, { inputValue }) => filterTdsReferences(options, inputValue)}
      onChange={(_, option) => {
        if (option && typeof option !== 'string') onSelect(option);
        else onManualEntry(option || '');
      }}
      slotProps={{ popper: { sx: { width: 'min(25rem, calc(100vw - 24px)) !important' } } }}
      renderOption={(props, option) => {
        const { key, ...itemProps } = props;
        return (
          <li key={key} {...itemProps}>
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="body2">{option[language]}</Typography>
              <Typography variant="caption" color="text.secondary">
                {option.section} · {option.code}
              </Typography>
            </Box>
          </li>
        );
      }}
      renderInput={(params) => (
        <TextField
          {...params}
          inputProps={{ ...params.inputProps, 'aria-label': label, title: value }}
          placeholder={t('common.search')}
          sx={sx}
        />
      )}
    />
  );
}
