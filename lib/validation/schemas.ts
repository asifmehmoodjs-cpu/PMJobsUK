import { z } from 'zod';

export const UK_REGIONS = [
  'London',
  'South East',
  'South West',
  'East of England',
  'West Midlands',
  'East Midlands',
  'North West',
  'North East',
  'Yorkshire and the Humber',
  'Scotland',
  'Wales',
  'Northern Ireland',
  'UK Remote',
] as const;

export const PM_METHODOLOGIES = [
  'PRINCE2',
  'Agile',
  'Scrum',
  'Kanban',
  'SAFe',
  'APM PFQ/PMQ',
  'Waterfall',
  'MSP',
  'ITIL',
  'Hybrid',
] as const;

export const PM_SECTORS = [
  'Financial Services',
  'Public Sector & Gov',
  'Technology & SaaS',
  'Healthcare & NHS',
  'Construction & Infrastructure',
  'Defence & Aerospace',
  'Energy & Utilities',
  'Retail & E-Commerce',
  'Telecoms',
  'Consultancy',
] as const;

export const JobInputSchema = z.object({
  title: z.string().min(3).max(160),
  company: z.string().min(2).max(120),
  location: z.string().min(2).max(120),
  region: z.string().min(2).max(80).default('UK Remote'),
  postcode_area: z.string().max(10).optional().default(''),
  remote_type: z.enum(['onsite', 'hybrid', 'remote']).default('hybrid'),
  job_type: z.enum(['perm', 'contract', 'temp', 'fixed-term']).default('perm'),
  salary_min: z.number().int().nonnegative().nullable().optional(),
  salary_max: z.number().int().nonnegative().nullable().optional(),
  day_rate_min: z.number().int().nonnegative().nullable().optional(),
  day_rate_max: z.number().int().nonnegative().nullable().optional(),
  ir35_status: z.enum(['inside', 'outside', 'both', 'unknown']).default('unknown'),
  sector: z.string().min(2).max(80).default('General'),
  methodology_tags: z.array(z.string()).default([]),
  description: z.string().min(20).max(4000),
  apply_url: z.string().url(),
});

export const NON_UK_COUNTRY_MARKERS = [
  'united states',
  'usa',
  'us only',
  'new york',
  'california',
  'texas',
  'canada',
  'toronto',
  'australia',
  'sydney',
  'melbourne',
  'germany',
  'berlin',
  'france',
  'paris',
  'india',
  'bangalore',
  'singapore',
  'dubai',
  'uae',
  'ireland',
  'dublin',
];

export const UK_LOCATION_MARKERS = [
  'united kingdom',
  'uk',
  'england',
  'scotland',
  'wales',
  'northern ireland',
  'london',
  'manchester',
  'birmingham',
  'leeds',
  'bristol',
  'edinburgh',
  'glasgow',
  'liverpool',
  'sheffield',
  'newcastle',
  'cardiff',
  'belfast',
  'nottingham',
  'cambridge',
  'oxford',
  'reading',
  'milton keynes',
  'brighton',
  'southampton',
  'leicester',
  'coventry',
  'york',
  'aberdeen',
  'swansea',
  'great britain',
];

export function isUkLocation(locationText: string): boolean {
  const lower = locationText.trim().toLowerCase();
  if (!lower) return false;
  if (NON_UK_COUNTRY_MARKERS.some((marker) => lower.includes(marker))) {
    return false;
  }
  return (
    UK_LOCATION_MARKERS.some((marker) => lower.includes(marker)) ||
    /\b[A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2}\b/i.test(locationText)
  );
}
