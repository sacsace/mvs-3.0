import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useStore } from '../store';
import { useReferenceDataStore } from '../store/referenceDataStore';
import { shortCompanyName } from '../utils/companyDisplayName';

export type AccountingCompany = { id: number; name: string };

/** 멀티 테넌트 환경에서 회사별 장부·전표 스코프 */
export const useAccountingCompany = () => {
  const { user } = useStore();
  const companiesRevision = useReferenceDataStore((state) => state.companiesRevision);
  const [searchParams, setSearchParams] = useSearchParams();
  const canSelectCompany = user?.role === 'root' || user?.role === 'audit';
  const [companies, setCompanies] = useState<AccountingCompany[]>([]);

  const urlCompanyId = searchParams.get('company_id');
  const parsedUrlCompanyId =
    urlCompanyId && Number(urlCompanyId) > 0 ? Number(urlCompanyId) : undefined;

  const [selectedCompanyId, setSelectedCompanyId] = useState<number | ''>(
    parsedUrlCompanyId ?? user?.company_id ?? ''
  );

  const effectiveCompanyId = selectedCompanyId || user?.company_id || undefined;

  const selectedCompanyName = useMemo(() => {
    if (!effectiveCompanyId) return '';
    const raw = companies.find((c) => c.id === effectiveCompanyId)?.name || `Company ${effectiveCompanyId}`;
    return shortCompanyName(raw) || raw;
  }, [companies, effectiveCompanyId]);

  const companyQuery = useMemo(
    () => (effectiveCompanyId ? { company_id: effectiveCompanyId } : undefined),
    [effectiveCompanyId]
  );

  useEffect(() => {
    if (!canSelectCompany && !user?.company_id) return;
    let cancelled = false;
    const cache = useReferenceDataStore.getState();
    const request = canSelectCompany
      ? cache.fetchCompanies(false, { view: 'options' })
      : cache.fetchCompanyById(Number(user?.company_id)).then((company) => company ? [company] : []);
    void request.then((rows) => {
      if (!cancelled) setCompanies(rows);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [canSelectCompany, companiesRevision, user?.company_id]);

  useEffect(() => {
    if (parsedUrlCompanyId && canSelectCompany) {
      setSelectedCompanyId(parsedUrlCompanyId);
      return;
    }
    if (selectedCompanyId === '' && user?.company_id) {
      setSelectedCompanyId(user.company_id);
    }
  }, [parsedUrlCompanyId, canSelectCompany, user?.company_id, selectedCompanyId]);

  const changeCompany = useCallback(
    (companyId: number) => {
      setSelectedCompanyId(companyId);
      const next = new URLSearchParams(searchParams);
      next.set('company_id', String(companyId));
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams]
  );

  return {
    canSelectCompany,
    companies,
    selectedCompanyId,
    effectiveCompanyId,
    selectedCompanyName,
    companyQuery,
    changeCompany,
  };
};
