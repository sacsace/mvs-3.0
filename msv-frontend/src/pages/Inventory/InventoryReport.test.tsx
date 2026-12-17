import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { companyService, inventoryService } from '../../services/api';
import InventoryReport from './InventoryReport';
import { useReferenceDataStore } from '../../store/referenceDataStore';

let mockRole = 'root';

jest.mock('../../store', () => ({
  useStore: (select: (state: unknown) => unknown) => select({ user: { role: mockRole, company_id: 1 } }),
}));
jest.mock('../../hooks/useMenuRoutePermissionFlags', () => ({
  useMenuRoutePermissionFlags: () => ({ canRead: true, menusLoading: false }),
}));
jest.mock('../../components/Common/MvsPageHeader', () => () => null);
jest.mock('../../services/api', () => ({
  companyService: { getCompanies: jest.fn() },
  inventoryService: { getInventoryReport: jest.fn(), getProducts: jest.fn(), getInventoryTransactions: jest.fn() },
}));
jest.mock('react-i18next', () => {
  const t = (key: string) => key;
  return { useTranslation: () => ({ t, i18n: { language: 'en' } }) };
});
jest.mock('recharts', () => ({ ...jest.requireActual('recharts'), ResponsiveContainer: () => null }));

beforeEach(() => {
  jest.clearAllMocks();
  useReferenceDataStore.getState().invalidate();
  mockRole = 'root';
  (companyService.getCompanies as jest.Mock).mockResolvedValue({ data: [
    { id: 1, name: 'Main company' }, { id: 2, name: 'Branch company' },
  ] });
  (inventoryService.getInventoryReport as jest.Mock).mockResolvedValue({ success: false });
  (inventoryService.getInventoryTransactions as jest.Mock).mockResolvedValue({ success: true, data: [] });
  (inventoryService.getProducts as jest.Mock).mockImplementation(async ({ company_id }) => ({
    success: true,
    data: [{ id: company_id ?? 1, name: company_id === 2 ? 'Branch product' : 'Main product', stock_quantity: 10 }],
  }));
});

test('loads the selected company report, products and transaction history for root', async () => {
  render(<InventoryReport />);
  expect(await screen.findByText('Main product')).toBeInTheDocument();
  expect(inventoryService.getInventoryReport).toHaveBeenCalledWith(1, 'products');

  fireEvent.mouseDown(screen.getByRole('combobox', { name: /inventoryManagement\.company/ }));
  fireEvent.click(await screen.findByRole('option', { name: 'Branch company' }));

  expect(await screen.findByText('Branch product')).toBeInTheDocument();
  expect(screen.queryByText('Main product')).not.toBeInTheDocument();
  expect(inventoryService.getInventoryReport).toHaveBeenLastCalledWith(2, 'products');
  expect(inventoryService.getProducts).toHaveBeenLastCalledWith(expect.objectContaining({ company_id: 2 }));

  fireEvent.click(screen.getByText('Branch product'));
  await waitFor(() => expect(inventoryService.getInventoryTransactions).toHaveBeenCalledWith(
    expect.objectContaining({ company_id: 2, product_id: 2 }),
  ));
});

test('uses the default company scope for a regular employee', async () => {
  mockRole = 'employee';
  render(<InventoryReport />);
  expect(await screen.findByText('Main product')).toBeInTheDocument();
  expect(screen.queryByRole('combobox', { name: /inventoryManagement\.company/ })).not.toBeInTheDocument();
  expect(companyService.getCompanies).not.toHaveBeenCalled();
  expect(inventoryService.getProducts).toHaveBeenCalledWith(expect.not.objectContaining({ company_id: expect.anything() }));
});

test('reuses the report product rows without fetching the full product list', async () => {
  (inventoryService.getInventoryReport as jest.Mock).mockResolvedValue({
    success: true,
    data: {
      stats: { totalProducts: 1, totalValue: 25, lowStockItems: 0, outOfStockItems: 0, averageTurnover: 0 },
      products: [{ id: 5, name: 'Compact product', stock_quantity: 1, unit_price: 25 }],
    },
  });
  render(<InventoryReport />);
  expect(await screen.findByText('Compact product')).toBeInTheDocument();
  expect(inventoryService.getProducts).not.toHaveBeenCalled();
});
