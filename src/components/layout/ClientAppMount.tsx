'use client';

import { useEffect, useState } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import App from '@/App';
import { createStudioQueryClient, setSharedQueryClient } from '@/utils/core/queryClient';
import { StudioErrorBoundary } from '@/components/diagnostics/StudioErrorBoundary';
import { initClientCrashReporter } from '@/utils/diagnostics/clientReporter';

const WorkstationLoadingShell = () => (
  <div className="min-h-screen flex text-[#111113] dark:text-[#F4F4F6] font-sans">
    <aside
      aria-hidden="true"
      className="hidden md:flex md:w-[232px] lg:w-[248px] shrink-0 flex-col bg-[var(--fv-sidebar-bg)] border-r border-[var(--fv-border)] h-screen"
    >
      <div className="h-14 px-3.5 flex items-center gap-2.5 border-b border-[var(--fv-border)]">
        <div className="w-7 h-7 rounded-lg fv-shimmer shrink-0" />
        <div className="h-4 w-28 rounded fv-shimmer" />
      </div>
      <div className="px-3 pt-3.5 pb-2">
        <div className="h-9 rounded-xl fv-shimmer" />
      </div>
      <div className="px-3 py-2 space-y-2">
        {Array.from({ length: 7 }).map((_, idx) => (
          <div key={idx} className="h-9 rounded-lg fv-shimmer" />
        ))}
      </div>
    </aside>

    <div className="flex-1 min-w-0 flex flex-col min-h-screen">
      <header className="h-12 md:h-14 fv-glass border-b border-[var(--fv-border)] px-3 sm:px-6 lg:px-8 flex items-center justify-between">
        <div className="h-4 w-44 rounded fv-shimmer" />
        <div className="h-9 w-36 rounded-lg fv-shimmer" />
      </header>

      <main className="flex-1 w-full px-3 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-5">
        <div className="fv-surface rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="h-7 w-72 max-w-full rounded-lg fv-shimmer" />
          <div className="h-4 w-96 max-w-full rounded fv-shimmer" />
          <div className="h-11 w-full rounded-xl fv-shimmer" />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          <div className="md:col-span-7 h-56 rounded-2xl fv-surface fv-shimmer" />
          <div className="md:col-span-5 h-56 rounded-2xl fv-surface fv-shimmer" />
        </div>
      </main>
    </div>
  </div>
);

export function ClientAppMount() {
  const [mounted, setMounted] = useState(false);
  const [queryClient] = useState(() => {
    const client = createStudioQueryClient();
    setSharedQueryClient(client);
    return client;
  });

  useEffect(() => {
    setSharedQueryClient(queryClient);
    const cleanupReporter = initClientCrashReporter();
    setMounted(true);
    return () => {
      cleanupReporter();
      setSharedQueryClient(null);
    };
  }, [queryClient]);

  if (!mounted) {
    return <WorkstationLoadingShell />;
  }

  return (
    <StudioErrorBoundary scopeLabel="FrameVault Workspace" fullViewport>
      <QueryClientProvider client={queryClient}>
        <App />
      </QueryClientProvider>
    </StudioErrorBoundary>
  );
}
