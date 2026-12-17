import { create } from 'zustand';
import { companyService, partnerService, userService } from '../services/api';

const CACHE_TTL_MS = 5 * 60 * 1000;

type CacheBucket<T> = {
  data: T;
  fetchedAt: number;
  promise: Promise<T> | null;
};

type FetchCompaniesOptions = {
  /** 회사 관리: 사용 종료 회사 포함 */
  includeExpired?: boolean;
  view?: 'options';
};

interface ReferenceDataState {
  companies: CacheBucket<any[]> | null;
  companiesAll: CacheBucket<any[]> | null;
  companyOptions: CacheBucket<any[]> | null;
  users: CacheBucket<any[]> | null;
  partners: CacheBucket<any[]> | null;
  companyById: Record<number, CacheBucket<any>>;
  companiesRevision: number;
  invalidateCompanies: (ids?: readonly number[]) => void;
  fetchCompanies: (force?: boolean, options?: FetchCompaniesOptions) => Promise<any[]>;
  fetchUsers: (params?: { company_id?: number; search?: string }, force?: boolean) => Promise<any[]>;
  fetchPartners: (force?: boolean) => Promise<any[]>;
  fetchCompanyById: (id: number, force?: boolean) => Promise<any | null>;
  invalidate: () => void;
}

const isFresh = <T,>(bucket: CacheBucket<T> | null | undefined) =>
  bucket != null && Date.now() - bucket.fetchedAt < CACHE_TTL_MS;

const usersCacheKey = (params?: { company_id?: number; search?: string }) =>
  JSON.stringify({ company_id: params?.company_id ?? null, search: params?.search ?? '' });

const unwrapList = (res: any): any[] => {
  if (Array.isArray(res?.data)) return res.data;
  if (Array.isArray(res)) return res;
  return [];
};

export const useReferenceDataStore = create<ReferenceDataState>((set, get) => ({
  companies: null,
  companiesAll: null,
  companyOptions: null,
  users: null,
  partners: null,
  companyById: {},
  companiesRevision: 0,
  invalidateCompanies: (ids) => set((state) => {
    const companyById = ids ? { ...state.companyById } : {};
    ids?.forEach((id) => delete companyById[id]);
    return { companyById, companies: null, companiesAll: null, companyOptions: null, companiesRevision: state.companiesRevision + 1 };
  }),

  fetchCompanies: async (force = false, options) => {
    const includeExpired = Boolean(options?.includeExpired);
    const optionsOnly = !includeExpired && options?.view === 'options';
    const bucketKey = includeExpired ? 'companiesAll' : optionsOnly ? 'companyOptions' : 'companies';
    const existing = get()[bucketKey];
    // 진행 중이면 빈 캐시를 새로고침한 것처럼 반환하지 말고 같은 promise를 기다림
    if (!force && existing?.promise) return existing.promise;
    if (!force && existing && isFresh(existing) && existing.promise == null) {
      return existing.data;
    }

    const promise = (async () => {
      const res = await companyService.getCompanies(
        includeExpired ? { include_expired: true } : optionsOnly ? { view: 'options' } : undefined
      );
      return unwrapList(res);
    })();

    set({
      [bucketKey]: {
        data: force ? [] : (existing?.data ?? []),
        // 완료 전에는 fresh로 취급하지 않음 (빈 배열이 캐시로 굳는 것 방지)
        fetchedAt: existing?.fetchedAt ?? 0,
        promise,
      },
    } as Partial<ReferenceDataState>);

    try {
      const data = await promise;
      if (get()[bucketKey]?.promise === promise) {
        set({ [bucketKey]: { data, fetchedAt: Date.now(), promise: null } } as Partial<ReferenceDataState>);
      }
      return data;
    } catch (e) {
      if (get()[bucketKey]?.promise === promise) {
        set({
          [bucketKey]: existing?.data ? { ...existing, promise: null } : null,
        } as Partial<ReferenceDataState>);
      }
      throw e;
    }
  },

  fetchUsers: async (params, force = false) => {
    const key = usersCacheKey(params);
    const existing = get().users;
    const sameKey = existing && (existing as any)._key === key;

    if (!force && sameKey && isFresh(existing)) return existing!.data;
    if (sameKey && existing?.promise) return existing.promise;

    const promise = userService.getUsers(params).then(unwrapList);
    set({ users: { data: [], fetchedAt: 0, promise, _key: key } as any });

    try {
      const data = await promise;
      if (get().users?.promise === promise) {
        set({ users: { data, fetchedAt: Date.now(), promise: null, _key: key } as any });
      }
      return data;
    } catch (e) {
      if (get().users?.promise === promise) {
        set({ users: existing?.data && sameKey ? { ...existing, promise: null } : null });
      }
      throw e;
    }
  },

  fetchPartners: async (force = false) => {
    const existing = get().partners;
    // 진행 중이면 빈 캐시를 그대로 반환하지 말고 같은 promise를 기다림
    if (!force && existing?.promise) return existing.promise;
    if (!force && existing && isFresh(existing) && existing.promise == null) {
      return existing.data;
    }

    const promise = (async () => {
      const res = await partnerService.getPartners();
      return unwrapList(res);
    })();

    set({
      partners: {
        data: force ? [] : (existing?.data ?? []),
        // 완료 전에는 fresh로 취급하지 않음 (빈 배열이 캐시로 굳는 것 방지)
        fetchedAt: existing?.fetchedAt ?? 0,
        promise,
      },
    });

    try {
      const data = await promise;
      if (get().partners?.promise === promise) set({ partners: { data, fetchedAt: Date.now(), promise: null } });
      return data;
    } catch (e) {
      if (get().partners?.promise === promise) {
        set({ partners: existing?.data ? { ...existing, promise: null } : null });
      }
      throw e;
    }
  },

  fetchCompanyById: async (id: number, force = false) => {
    if (!Number.isFinite(id) || id <= 0) return null;
    const existing = get().companyById[id];
    if (!force && isFresh(existing)) return existing.data;
    if (existing?.promise) return existing.promise;

    const promise = companyService.getCompany(id).then((res) => res?.success ? res.data ?? null : null);

    set((s) => ({
      companyById: {
        ...s.companyById,
        [id]: { data: existing?.data ?? null, fetchedAt: 0, promise },
      },
    }));

    try {
      const data = await promise;
      if (get().companyById[id]?.promise !== promise) return data;
      set((s) => ({
        companyById: {
          ...s.companyById,
          [id]: { data, fetchedAt: Date.now(), promise: null },
        },
      }));
      return data;
    } catch (e) {
      if (get().companyById[id]?.promise !== promise) throw e;
      set((s) => {
        const prev = s.companyById[id];
        const next = { ...s.companyById };
        if (prev?.data != null) {
          next[id] = { ...prev, promise: null };
        } else {
          delete next[id];
        }
        return { companyById: next };
      });
      throw e;
    }
  },

  invalidate: () =>
    set({ companies: null, companiesAll: null, companyOptions: null, users: null, partners: null, companyById: {} }),
}));

/** 회사 목록에서 현재 사용자 회사 또는 첫 회사 정보 추출 */
export async function resolveHeaderCompanyInfo(
  user: { company_id?: number } | null
): Promise<{ name: string; logo: string }> {
  const store = useReferenceDataStore.getState();
  try {
    if (user?.company_id) {
      const company = await store.fetchCompanyById(Number(user.company_id));
      if (company) {
        return { name: company.name || '', logo: company.company_logo || '' };
      }
    }
    const companies = await store.fetchCompanies();
    if (companies.length > 0) {
      const company = companies[0];
      return { name: company.name || '', logo: company.company_logo || '' };
    }
  } catch {
    /* ignore */
  }
  return { name: '', logo: '' };
}

/** 활성 사용자 목록 — 회사·테넌트·본인 제외 필터 */
export function filterActiveCompanyUsers(
  users: any[],
  opts: { companyId?: number; tenantId?: number | null; excludeUserId?: number }
): any[] {
  const { companyId, tenantId, excludeUserId } = opts;
  return users.filter((u) => {
    if (u.status !== 'active') return false;
    if (companyId != null && companyId > 0 && Number(u.company_id) !== companyId) return false;
    if (
      tenantId != null &&
      Number.isInteger(tenantId) &&
      u.tenant_id != null &&
      Number(u.tenant_id) !== tenantId
    ) {
      return false;
    }
    if (excludeUserId != null && Number(u.id) === excludeUserId) return false;
    return true;
  });
}
