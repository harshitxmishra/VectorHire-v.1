export const SENSITIVE_READS = '/api/v1/sensitive-reads';

export interface DatasetSummary {
  id: number;
  created_at: string;
  dataset_name: string;
  mode: 'replace' | 'append';
  total_candidates: number;
  archived_at: string | null;
}

export interface DatasetSummaryPage {
  rows: DatasetSummary[];
  nextBefore: number | null;
}

export interface DocumentSummary {
  id: string;
  kind: 'resume' | 'supporting_document';
  created_at: string;
}

export interface DocumentSummaryPage {
  rows: DocumentSummary[];
  nextBefore: string | null;
}

export interface DocumentDownloadLink {
  url: string;
  expiresIn: number;
}

export interface OfferCapabilityDetails {
  candidateName: string;
  roleTitle: string;
  annualSalary: number;
  currency: string;
  startDate: string;
  expirationDate: string;
  status: 'sent' | 'accepted' | 'declined';
}
