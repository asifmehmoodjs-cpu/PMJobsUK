import { Link } from 'react-router-dom';
import { Wrench } from 'lucide-react';
import { EmptyState } from '../ui/EmptyState';
import { SalaryCheckerTool } from './SalaryCheckerTool';
import { DayRateCalculatorTool } from './DayRateCalculatorTool';
import { CertificationExplorerTool } from './CertificationExplorerTool';
import { CvOptimiserTool } from './CvOptimiserTool';
import { CoverLetterTool } from './CoverLetterTool';
import { InterviewPrepTool } from './InterviewPrepTool';
import { CertificationTrackerTool } from './CertificationTrackerTool';
import { JobAlertsTool } from './JobAlertsTool';
import { ApplicationsView } from '../dashboard/ApplicationsView';

export function ToolRenderer({ slug }: { slug: string }) {
  const normalized = slug.trim().toLowerCase();

  switch (normalized) {
    case 'salary-checker':
      return <SalaryCheckerTool />;
    case 'day-rate-calculator':
      return <DayRateCalculatorTool />;
    case 'certification-explorer':
      return <CertificationExplorerTool />;
    case 'cv-optimiser':
      return <CvOptimiserTool />;
    case 'cover-letter-generator':
      return <CoverLetterTool />;
    case 'interview-prep':
      return <InterviewPrepTool />;
    case 'certification-tracker':
      return <CertificationTrackerTool />;
    case 'job-alerts':
      return <JobAlertsTool />;
    case 'application-tracker':
      return <ApplicationsView />;
    default:
      return (
        <EmptyState
          icon={Wrench}
          title="Tool module not recognised"
          description={`No interactive component is registered for "${slug}".`}
          action={
            <Link
              to="/tools"
              className="rounded-md bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-950"
            >
              Browse all UK PM tools
            </Link>
          }
        />
      );
  }
}
