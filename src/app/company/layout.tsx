import React, { Suspense } from 'react';
import Sidebar from '@/components/Sidebar';
import TopNavbar from '@/components/TopNavbar';
import AlertBanner from '@/components/AlertBanner';
import { MobileQuickNav } from '@/components/MobileWorkspaceNav';
import { OfflineWorkspace } from '@/components/OfflineWorkspace';

export default function CompanyLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <OfflineWorkspace cloudMode={process.env.ERP_SERVER_MODE === 'cloud'}>
    <div className="workspace-shell flex h-screen h-[100dvh] w-screen overflow-hidden bg-zinc-100 font-sans print:h-auto print:w-auto print:overflow-visible print:block print:bg-white">
      {/* Sidebar with Suspense boundary for usePathname - Hidden when printing */}
      <div className="hidden xl:block print:hidden h-full">
        <Suspense fallback={<div className="w-56 h-full bg-[#420f48] shrink-0" />}>
          <Sidebar />
        </Suspense>
      </div>

      {/* Main Content Area */}
      <div className="flex flex-col flex-1 min-w-0 h-full overflow-hidden print:overflow-visible print:h-auto print:w-full print:block">
        {/* Top Header - Hidden when printing */}
        <div className="print:hidden sticky top-0 z-40 shrink-0">
          <Suspense fallback={<div className="h-14 bg-white border-b border-zinc-200" />}>
            <TopNavbar />
          </Suspense>
        </div>

        {/* Yellow Banner - Hidden when printing */}
        <div className="hidden xl:block print:hidden shrink-0">
          <AlertBanner />
        </div>

        {/* Main Scrolling Body */}
        <main className="min-h-0 flex-1 overflow-y-auto bg-zinc-100 print:overflow-visible print:bg-white print:p-0 print:m-0 print:h-auto print:w-full print:block">
          <Suspense
            fallback={
              <div className="p-8 text-center text-xs text-zinc-500">
                <div className="inline-block animate-spin rounded-full h-6 w-6 border-2 border-[#420f48] border-t-transparent mb-2" />
                <p>Loading view...</p>
              </div>
            }
          >
            {children}
          </Suspense>
        </main>
        <Suspense><MobileQuickNav /></Suspense>
      </div>
    </div>
    </OfflineWorkspace>
  );
}
