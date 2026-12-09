import { act, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { accountingService, companyService } from '../../services/api';
import ExpenseApproval from './ExpenseApproval';

jest.mock('../../services/api', () => ({
  accountingService: { getExpenseReports: jest.fn() },
  companyService: { getCompanies: jest.fn(), getCompanyGstNumbers: async () => null },
  partnerService: { getPartners: async () => [] },
  workAssigneeListService: { getMyScope: async () => null },
}));
jest.mock('../../store', () => {
  const user = { id: 1, role: 'root', company_id: 10, tenant_id: 1 };
  return { useStore: () => ({ user }), useMenuStore: () => ({ menus: [] }) };
});
jest.mock('../../store/referenceDataStore', () => ({
  useReferenceDataStore: {
    getState: () => ({ fetchCompanyById: async () => null, fetchUsers: async () => [] }),
  },
}));
jest.mock('../../context/MenuPermissionContext', () => ({
  usePageMenuPermission: () => ({ canRead: true, menusLoading: false }),
}));
jest.mock('../../hooks/useMenuActionGuard', () => ({
  useMenuActionGuard: () => ({ allowed: true, disabled: false, tooltipTitle: '' }),
}));
jest.mock('react-i18next', () => {
  const t = (key: string) => key;
  const i18n = { language: 'en', t };
  return { useTranslation: () => ({ t, i18n }) };
});

test('waits for the default company before loading expenses and shows only the active status on first paint', async () => {
  let resolveCompanies!: (companies: Array<{ id: number; name: string }>) => void;
  (companyService.getCompanies as jest.Mock).mockReturnValue(new Promise(resolve => {
    resolveCompanies = resolve;
  }));
  (accountingService.getExpenseReports as jest.Mock).mockResolvedValue({
    success: true,
    data: [
      { id: 1, title: 'Submitted expense', status: 'submitted', company_id: 20, created_at: '2026-12-03' },
      { id: 2, title: 'Approved expense', status: 'approved', company_id: 20, created_at: '2026-12-03' },
    ],
  });

  render(<MemoryRouter><ExpenseApproval /></MemoryRouter>);
  expect(screen.getByText('common.loading')).toBeInTheDocument();
  expect(accountingService.getExpenseReports).not.toHaveBeenCalled();

  await act(async () => resolveCompanies([{ id: 20, name: 'Minsub Ventures' }]));

  expect(await screen.findByText('Submitted expense')).toBeInTheDocument();
  expect(screen.queryByText('Approved expense')).not.toBeInTheDocument();
  expect(accountingService.getExpenseReports).toHaveBeenCalledTimes(1);
  expect(accountingService.getExpenseReports).toHaveBeenCalledWith({ company_id: 20 });
});
