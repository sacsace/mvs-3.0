import type { Components, Theme } from '@mui/material/styles';

export const dialogComponents: Components<Theme> = {
  MuiDialog: {
    styleOverrides: {
      paper: ({ theme, ownerState }) => ({
        backgroundImage: 'none',
        fontSize: '1rem',
        lineHeight: 1.5,
        ...(!ownerState.fullScreen && {
          borderRadius: 8,
          border: `1px solid ${theme.palette.divider}`,
          boxShadow: '0 8px 24px rgba(15, 23, 42, 0.12)',
        }),
      }),
    },
  },
  MuiDialogTitle: {
    styleOverrides: {
      root: ({ theme }) => ({
        padding: theme.spacing(2, 2.5),
        fontSize: '1.125rem',
        fontWeight: 700,
        borderBottom: `1px solid ${theme.palette.divider}`,
      }),
    },
  },
  MuiDialogContent: {
    styleOverrides: {
      root: ({ theme }) => ({
        padding: theme.spacing(2, 2.5),
        '.MuiDialogTitle-root + &': { paddingTop: theme.spacing(2) },
      }),
    },
  },
  MuiDialogActions: {
    defaultProps: { disableSpacing: true },
    styleOverrides: {
      root: ({ theme }) => ({
        padding: theme.spacing(1, 2.5, 2.5),
        gap: theme.spacing(1.5),
        flexWrap: 'wrap',
      }),
    },
  },
};
