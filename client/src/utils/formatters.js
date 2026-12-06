export const CATEGORY_OPTIONS = [
  { value: 'PAYMENT_DELAY', label: 'Payment delay' },
  { value: 'RFI_INSPECTION_DELAY', label: 'RFI or inspection delay' },
  { value: 'DRAWING_APPROVAL_DELAY', label: 'Drawing approval delay' },
  { value: 'LAND_SITE_HINDRANCE', label: 'Land or site hindrance' },
  { value: 'UTILITY_SHIFTING', label: 'Utility shifting' },
  { value: 'EXTENSION_OF_TIME', label: 'Extension of time' },
  { value: 'OTHER', label: 'Other' },
];

export const CATEGORY_LABELS = Object.fromEntries(
  CATEGORY_OPTIONS.map((c) => [c.value, c.label])
);

export const STATUS_LABELS = {
  SUBMITTED: 'Submitted',
  ACKNOWLEDGED: 'Acknowledged',
  UNDER_REVIEW: 'Under review',
  AWAITING_CONTRACTOR: 'Awaiting contractor',
  IN_PROGRESS: 'In progress',
  PAUSED: 'Paused',
  ESCALATED: 'Escalated',
  RESOLVED: 'Resolved',
  REOPENED: 'Reopened',
  BREACHED: 'Breached',
  CLOSED: 'Closed',
  REJECTED: 'Rejected',
};

export const STATUS_BADGE_CLASSES = {
  SUBMITTED: 'bg-sky-50 text-sky-700 border-sky-200',
  ACKNOWLEDGED: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  UNDER_REVIEW: 'bg-amber-50 text-amber-800 border-amber-200',
  AWAITING_CONTRACTOR: 'bg-orange-50 text-orange-800 border-orange-200',
  RESOLVED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  REOPENED: 'bg-rose-50 text-rose-700 border-rose-200',
  BREACHED: 'bg-red-100 text-red-800 border-red-300',
  CLOSED: 'bg-slate-100 text-slate-700 border-slate-300',
  ESCALATED: 'bg-red-50 text-red-700 border-red-200',
};

export function formatISTDateTime(isoString) {
  if (!isoString) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(isoString));
}

export function formatINR(amount) {
  if (amount === null || amount === undefined || amount === '') return '—';
  const num = Number(amount);
  if (Number.isNaN(num)) return '—';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(num);
}
