import { useState } from 'react';
import { X } from 'lucide-react';
import { FoundationPanel } from './components/FoundationPanel';
import { JobBoardPreview } from './components/JobBoardPreview';
import { SeededToolkitPreview } from './components/SeededToolkitPreview';

type ActiveView = 'foundation' | 'jobs' | 'benchmarks';

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>('foundation');
  const [showSignupModal, setShowSignupModal] = useState(false);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-4">
          <button
            type="button"
            onClick={() => setActiveView('foundation')}
            className="whitespace-nowrap shrink-0 font-display text-lg font-bold tracking-tight text-slate-900"
          >
            PMJobsUK
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => setActiveView('foundation')}
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-slate-900 ${
                activeView === 'foundation' ? 'text-slate-900 underline decoration-teal-600 decoration-2 underline-offset-8' : ''
              }`}
            >
              Step 1 Foundation
            </button>
            <button
              type="button"
              onClick={() => setActiveView('jobs')}
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-slate-900 ${
                activeView === 'jobs' ? 'text-slate-900 underline decoration-teal-600 decoration-2 underline-offset-8' : ''
              }`}
            >
              UK Job Board
            </button>
            <button
              type="button"
              onClick={() => setActiveView('benchmarks')}
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-slate-900 ${
                activeView === 'benchmarks' ? 'text-slate-900 underline decoration-teal-600 decoration-2 underline-offset-8' : ''
              }`}
            >
              Seeded Toolkit
            </button>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setShowSignupModal(true)}
              className="whitespace-nowrap shrink-0 rounded-md bg-teal-700 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-teal-800"
            >
              Create free account
            </button>
          </div>
        </div>
      </header>

      {/* Mobile View Switcher */}
      <div className="border-b border-slate-200 bg-white px-6 py-2 md:hidden">
        <div className="flex items-center gap-1 rounded-md bg-slate-100 p-1">
          {[
            { id: 'foundation' as const, label: 'Step 1 Setup' },
            { id: 'jobs' as const, label: 'UK Jobs' },
            { id: 'benchmarks' as const, label: 'Toolkit Seed' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveView(item.id)}
              className={`flex-1 whitespace-nowrap rounded py-1.5 text-xs font-medium ${
                activeView === item.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-10">
        <div className="mb-8 flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 md:flex-row md:items-end">
          <div className="max-w-2xl">
            <p className="text-xs font-medium text-teal-700">
              United Kingdom · Project, Programme & Delivery Management
            </p>
            <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl text-balance">
              {activeView === 'foundation' && 'Step 1: Database Schema, RLS & Encryption Foundation'}
              {activeView === 'jobs' && 'UK Project Management Jobs (Seeded Preview)'}
              {activeView === 'benchmarks' && 'UK Salary Benchmarks, Certifications & Interview Bank'}
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              {activeView === 'foundation' &&
                '23 Supabase PostgreSQL tables with Row Level Security, AES-256-GCM credential encryption, and zero browser exposure for secrets.'}
              {activeView === 'jobs' &&
                'UK-only permanent and contract roles across London, Manchester, Bristol, Edinburgh, and remote UK teams.'}
              {activeView === 'benchmarks' &&
                'Grounded UK compensation figures (£), chartered certification pathways, and STAR interview competencies.'}
            </p>
          </div>
        </div>

        {activeView === 'foundation' && <FoundationPanel />}
        {activeView === 'jobs' && <JobBoardPreview />}
        {activeView === 'benchmarks' && <SeededToolkitPreview />}
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 bg-white py-6">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-2 px-6 text-xs text-slate-500 sm:flex-row sm:items-center">
          <span>PMJobsUK · UK Project Management Careers & Toolkit</span>
          <span>Step 1 Complete · Ready for Step 2 (Supabase Auth & User Dashboard)</span>
        </div>
      </footer>

      {/* Account Readiness Modal (Step 2 Preview) */}
      {showSignupModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4"
          onClick={() => setShowSignupModal(false)}
        >
          <div
            className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Candidate Accounts (Step 2)</h2>
                <p className="mt-1 text-xs text-slate-600">
                  The database <span className="font-mono">profiles</span> table and auto-creation trigger are ready in Step 1.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setShowSignupModal(false)}
                className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-4 text-sm leading-relaxed text-slate-700">
              Confirm Step 1 to proceed to Step 2, which wires Supabase email/password sign-up, verification, onboarding wizard, UK GDPR export/deletion, and server-side admin protection.
            </p>
            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setShowSignupModal(false)}
                className="rounded-md bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
