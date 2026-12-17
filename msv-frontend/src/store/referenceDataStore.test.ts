import { companyService } from '../services/api';
import { useReferenceDataStore } from './referenceDataStore';

jest.mock('../services/api', () => ({ companyService: { getCompanies: jest.fn() } }));

const fetchOptions = () => useReferenceDataStore.getState().fetchCompanies(false, { view: 'options' });

beforeEach(() => {
  jest.resetAllMocks();
  useReferenceDataStore.getState().invalidate();
});

test('coalesces company selector requests and isolates detail and expired lists', async () => {
  const getCompanies = companyService.getCompanies as jest.Mock;
  getCompanies.mockResolvedValueOnce({ data: [{ id: 1, name: 'A' }] })
    .mockResolvedValueOnce([{ id: 1, logo: 'logo' }])
    .mockResolvedValueOnce([{ id: 2 }]);
  const [first, second] = await Promise.all([fetchOptions(), fetchOptions()]);
  expect(second).toEqual(first);
  expect(await fetchOptions()).toEqual([{ id: 1, name: 'A' }]);
  expect(getCompanies).toHaveBeenCalledTimes(1);
  expect(getCompanies).toHaveBeenCalledWith({ view: 'options' });
  const { fetchCompanies } = useReferenceDataStore.getState();
  expect(await fetchCompanies()).toEqual([{ id: 1, logo: 'logo' }]);
  expect(await fetchCompanies(false, { includeExpired: true })).toEqual([{ id: 2 }]);
  expect(await fetchOptions()).toEqual(first);
  expect(getCompanies).toHaveBeenCalledTimes(3);
});

test('an old request cannot refill the cache after an edit or logout', async () => {
  let resolve!: (rows: any[]) => void;
  (companyService.getCompanies as jest.Mock)
    .mockReturnValueOnce(new Promise(done => { resolve = done; }))
    .mockResolvedValueOnce([{ id: 1, name: 'edited' }])
    .mockResolvedValueOnce([{ id: 2, name: 'other' }]);
  const pending = fetchOptions();
  useReferenceDataStore.getState().invalidateCompanies([1]);
  await fetchOptions();
  resolve([{ id: 1, name: 'old' }]);
  await pending;
  expect(await fetchOptions()).toEqual([{ id: 1, name: 'edited' }]);
  useReferenceDataStore.getState().invalidate();
  expect(await fetchOptions()).toEqual([{ id: 2, name: 'other' }]);
});
