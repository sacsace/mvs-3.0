import React, { lazy, Suspense, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { PageLoader, prefetchRoute } from '../Common/LazyPage';

const AppLayout = lazy(() => import('./AppLayout'));

export default function DeferredAppLayout({ children }: React.PropsWithChildren) {
  const { pathname } = useLocation();

  useEffect(() => {
    prefetchRoute(pathname);
  }, [pathname]);

  return (
    <Suspense fallback={<PageLoader />}>
      <AppLayout>{children}</AppLayout>
    </Suspense>
  );
}
