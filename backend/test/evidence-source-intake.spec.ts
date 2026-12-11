import { afterEach, expect, it, vi } from 'vitest';
import { EvidenceIntelligenceController } from '../src/evidence-intelligence/evidence-intelligence.controller';
import type { EvidenceIntelligenceRepository } from '../src/evidence-intelligence/evidence-intelligence.repository';
import type { EvidenceIntelligenceService } from '../src/evidence-intelligence/evidence-intelligence.service';
import { read_file_chunk } from '@/lib/services/repo-interrogator';
import { extractTextFromBase64 } from '@/lib/services/resume-service';
import { localPrivateClient } from '@/lib/supabase/local-private-client';

vi.mock('@/lib/services/resume-service', () => ({ extractTextFromBase64: vi.fn() }));
vi.mock('@/lib/supabase/local-private-client', () => ({ localPrivateClient: vi.fn() }));

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

const commitSha = 'a'.repeat(40);
it('collects the selected commit without forwarding a GitHub token', async () => {
  vi.stubEnv('GITHUB_TOKEN', 'fixture-token');
  const fetcher = vi.fn().mockResolvedValue(Response.json({
    type: 'file', path: 'src/server.ts', encoding: 'base64',
    content: Buffer.from('first\nsecond\nthird').toString('base64'),
  }));
  vi.stubGlobal('fetch', fetcher);
  await expect(read_file_chunk('example', 'repo', 'src/server.ts', 2, 2, commitSha))
    .resolves.toMatchObject({ content: 'second', startLine: 2, endLine: 2 });
  expect(fetcher).toHaveBeenCalledWith(
    'https://api.github.com/repos/example/repo/contents/src/server.ts?ref=' + commitSha,
    expect.objectContaining({ redirect: 'error', headers: expect.not.objectContaining({ Authorization: expect.anything() }) }),
  );
});

it('checks fixture and candidate authorization before making a repository request', async () => {
  vi.stubEnv('NODE_ENV', 'development');
  vi.stubEnv('VECTORHIRE_LOCAL_FIXTURES', 'true');
  vi.stubEnv('VECTORHIRE_LOCAL_EVIDENCE_INGESTION', 'true');
  vi.stubEnv('VECTORHIRE_LOCAL_PUBLIC_GITHUB_INTAKE', 'true');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://127.0.0.1:54321');
  vi.stubEnv('SUPABASE_URL', '');
  const fetcher = vi.fn();
  vi.stubGlobal('fetch', fetcher);
  const repository = { missingEmbeddings: vi.fn().mockRejectedValue(new Error('Denied')) };
  const controller = new EvidenceIntelligenceController(repository as unknown as EvidenceIntelligenceRepository, {} as EvidenceIntelligenceService);
  await expect(controller.ingestRepository({
    id: 'fixture', workspaceId: 'fixture', role: 'admin', email: '', workspaceName: '',
  }, { authorization: 'Bearer fixture' }, {
    candidateId: 1, owner: 'example', repository: 'repo', commitSha, path: 'src/server.ts',
  })).rejects.toThrow('Denied');
  expect(fetcher).not.toHaveBeenCalled();
});

it('downloads the scoped PDF, uses the shared extractor and submits indexed document provenance', async () => {
  vi.stubEnv('NODE_ENV', 'development');
  vi.stubEnv('VECTORHIRE_LOCAL_FIXTURES', 'true');
  vi.stubEnv('VECTORHIRE_LOCAL_EVIDENCE_INGESTION', 'true');
  vi.stubEnv('VECTORHIRE_LOCAL_RESUME_EXTRACTION', 'true');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://127.0.0.1:54321');
  vi.stubEnv('SUPABASE_URL', '');
  const documentId = 'ed000000-0000-4000-8000-000000000001';
  const repository = {
    authorizeResume: vi.fn().mockResolvedValue(true),
    missingEmbeddings: vi.fn().mockResolvedValue([]),
    ingest: vi.fn().mockResolvedValue({ current: true }),
  };
  const download = vi.fn().mockResolvedValue({ data: new Blob(['%PDF-fixture']), error: null });
  vi.mocked(localPrivateClient).mockReturnValue({ client: { storage: { from: () => ({ download }) } } } as never);
  vi.mocked(extractTextFromBase64).mockResolvedValue('Implemented TypeScript services.');
  const controller = new EvidenceIntelligenceController(repository as unknown as EvidenceIntelligenceRepository, {} as EvidenceIntelligenceService);
  await expect(controller.ingestResume({
    id: 'fixture', workspaceId: 'workspace', role: 'admin', email: '', workspaceName: '',
  }, { authorization: 'Bearer fixture' }, { candidateId: 1, documentId })).resolves.toEqual({ current: true });
  expect(download).toHaveBeenCalledWith('workspace/candidates/1/' + documentId);
  expect(extractTextFromBase64).toHaveBeenCalledWith(Buffer.from('%PDF-fixture').toString('base64'), 'application/pdf');
  expect(repository.ingest).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
    documentId, sourceKey: 'document:' + documentId, sourceType: 'resume', requireIndexed: true,
    revision: expect.stringMatching(/^sha256:[a-f0-9]{64}$/),
  }));
});
