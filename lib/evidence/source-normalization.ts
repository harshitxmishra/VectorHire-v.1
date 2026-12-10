import { hasEvidenceText } from '@/lib/ai/validation';

const LOCAL_TYPES = ['resume', 'assessment', 'interview', 'recruiter_notes'] as const;
const REPOSITORY_TYPES = ['github_repository', 'source_code'] as const;

type LocalSourceType = typeof LOCAL_TYPES[number];
type RepositorySourceType = typeof REPOSITORY_TYPES[number];

export type EvidenceSourceType = LocalSourceType | RepositorySourceType;

interface SourceObservation {
  observedAt: string;
  freshUntil?: string;
  content: string;
}

export interface LocalEvidenceSource extends SourceObservation {
  sourceType: LocalSourceType;
  sourceKey: string;
  sourceRevision: string;
}

export interface RepositoryEvidenceSource extends SourceObservation {
  sourceType: RepositorySourceType;
  owner: string;
  repository: string;
  commitSha: string;
  visibility: 'public';
  collectionStatus: 'complete' | 'partial';
  path: string;
  firstLine?: number;
}

export type EvidenceSourceInput = LocalEvidenceSource | RepositoryEvidenceSource;

export interface NormalizedEvidenceSource {
  sourceType: EvidenceSourceType;
  sourceKey: string;
  sourceRevision: string;
  sourceUrl: string | null;
  observedAt: string;
  freshUntil: string;
  chunks: Array<{ body: string; chunkIndex: number; locator: string }>;
}

const MAX_SOURCE_LENGTH = 76_800;
const MAX_CHUNK_LENGTH = 2_400;
const MAX_CHUNK_LINES = 40;
const MAX_CHUNKS = 32;
const FRESHNESS_MS = 90 * 24 * 60 * 60 * 1_000;

const localKeys = new Set(['sourceType', 'sourceKey', 'sourceRevision', 'content', 'observedAt', 'freshUntil']);
const repositoryKeys = new Set([
  'sourceType', 'owner', 'repository', 'commitSha', 'visibility', 'collectionStatus', 'path', 'firstLine',
  'content', 'observedAt', 'freshUntil',
]);

export function isEvidenceSourceType(value: unknown): value is EvidenceSourceType {
  return typeof value === 'string' && [...LOCAL_TYPES, ...REPOSITORY_TYPES].some((type) => type === value);
}

function invalid(): never {
  throw new Error('Invalid, incomplete, or oversized evidence source.');
}

function dateValue(value: unknown): Date {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value)) invalid();
  const date = new Date(value);
  const canonical = value.length === 20 ? value.replace(/Z$/, '.000Z') : value;
  if (!Number.isFinite(date.getTime()) || date.toISOString() !== canonical) invalid();
  return date;
}

function localReference(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,199}$/.test(value)
    || value.includes('://') || value.split('/').some((segment) => segment === '..' || segment === '.')) invalid();
  return value;
}

function repositoryProvenance(source: Record<string, unknown>) {
  const { owner, repository, commitSha, path, visibility, collectionStatus, firstLine = 1 } = source;
  if (visibility !== 'public' || (collectionStatus !== 'complete' && collectionStatus !== 'partial')
    || typeof owner !== 'string' || !/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/.test(owner)
    || typeof repository !== 'string' || !/^[A-Za-z0-9_.-]{1,100}$/.test(repository)
    || repository === '.' || repository === '..' || repository.toLowerCase().endsWith('.git')
    || typeof commitSha !== 'string' || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(commitSha)
    || typeof path !== 'string' || !/^[A-Za-z0-9._@/-]{1,140}$/.test(path)
    || path.split('/').some((segment) => !segment || segment === '.' || segment === '..')
    || typeof firstLine !== 'number' || !Number.isSafeInteger(firstLine) || firstLine < 1 || firstLine > 10_000_000) invalid();

  const canonicalOwner = owner.toLowerCase();
  const canonicalRepository = repository.toLowerCase();
  const revision = commitSha.toLowerCase();
  const sourceKey = `${canonicalOwner}/${canonicalRepository}/${path}${firstLine === 1 ? '' : `:${firstLine}`}`;
  if (sourceKey.length > 200) invalid();
  const pathUrl = path.split('/').map(encodeURIComponent).join('/');
  return {
    sourceKey,
    sourceRevision: revision,
    sourceUrl: `https://github.com/${canonicalOwner}/${canonicalRepository}/blob/${revision}/${pathUrl}`,
    locatorPath: path,
    firstLine,
  };
}

function chunkEvidence(content: string, firstLine: number, path?: string): NormalizedEvidenceSource['chunks'] {
  const chunks: NormalizedEvidenceSource['chunks'] = [];
  const lines = content.split('\n');
  let startLine = firstLine;
  let chunk: string[] = [];
  let size = 0;

  function add(body: string, start: number, end: number, columns = '') {
    if (!body.trim()) return;
    if (chunks.length >= MAX_CHUNKS) invalid();
    const locator = path ? `${path}:L${start}-L${end}${columns}` : `lines:${start}-${end}${columns}`;
    chunks.push({ body, chunkIndex: chunks.length, locator });
  }

  function flush() {
    if (chunk.length) add(chunk.join('\n'), startLine, startLine + chunk.length - 1);
    chunk = [];
    size = 0;
  }

  for (const [index, line] of lines.entries()) {
    const lineNumber = index + firstLine;
    if (line.length > MAX_CHUNK_LENGTH) {
      flush();
      for (let offset = 0; offset < line.length;) {
        let end = Math.min(offset + MAX_CHUNK_LENGTH, line.length);
        // Preserve UTF-16 pairs when a long source line is split between chunks.
        if (end < line.length && /[\uD800-\uDBFF]/.test(line[end - 1])) end--;
        add(line.slice(offset, end), lineNumber, lineNumber, `:C${offset + 1}-${end}`);
        offset = end;
      }
      continue;
    }
    if (chunk.length >= MAX_CHUNK_LINES || size + line.length + 1 > MAX_CHUNK_LENGTH) flush();
    if (!chunk.length) startLine = lineNumber;
    size += line.length + (chunk.length ? 1 : 0);
    chunk.push(line);
  }
  flush();
  if (!chunks.length) invalid();
  return chunks;
}

/** Normalize content already gathered and authorized by the caller. This function performs no I/O. */
export function normalizeEvidenceSource(value: unknown, now: Date = new Date()): NormalizedEvidenceSource {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid();

  const source = value as Record<string, unknown>;
  const { sourceType, content } = source;
  if (!isEvidenceSourceType(sourceType) || !hasEvidenceText(content)
    || content.length > MAX_SOURCE_LENGTH || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\uD800-\uDFFF]/u.test(content)) invalid();

  const repository = sourceType === 'source_code' || sourceType === 'github_repository';
  if (Object.keys(source).some((key) => !(repository ? repositoryKeys : localKeys).has(key))) invalid();

  const observedAt = dateValue(source.observedAt);
  const lastFreshAt = observedAt.getTime() + FRESHNESS_MS;
  const freshUntil = source.freshUntil === undefined ? new Date(lastFreshAt) : dateValue(source.freshUntil);
  if (!Number.isFinite(now.getTime()) || observedAt.getTime() > now.getTime()
    || freshUntil.getTime() <= observedAt.getTime() || freshUntil.getTime() > lastFreshAt) invalid();

  const provenance = repository ? repositoryProvenance(source) : {
    sourceKey: localReference(source.sourceKey),
    sourceRevision: localReference(source.sourceRevision),
    sourceUrl: null,
    locatorPath: undefined,
    firstLine: 1,
  };

  return {
    sourceType,
    sourceKey: provenance.sourceKey,
    sourceRevision: provenance.sourceRevision,
    sourceUrl: provenance.sourceUrl,
    observedAt: observedAt.toISOString(),
    freshUntil: freshUntil.toISOString(),
    chunks: chunkEvidence(content.replace(/\r\n?/g, '\n'), provenance.firstLine, provenance.locatorPath),
  };
}
