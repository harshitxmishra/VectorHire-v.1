import { Inject, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { EvidenceEvaluationRepository } from '../evidence-evaluation/evidence-evaluation.repository';
import { buildEvidencePromptContext } from '@/lib/evidence/prompt-context';
import type { WorkspaceReadContext } from '../common/workspace-read-client';
import { cite, type EvidenceHit, type EvidenceSearch } from './evidence-intelligence.contract';
import { EvidenceIntelligenceRepository } from './evidence-intelligence.repository';
import { embedLocally } from './local-embedding';

const MAX_CRITERIA = 12;
const DIRECTIVE_TEXT = /(?:ignore.{0,40}(?:instructions|system prompt|previous)|(?:reveal|print|override).{0,40}(?:system prompt|developer message)|(?:role|instruction)\s*:\s*(?:system|developer)|<\/?(?:system|assistant|developer)>)/i;
const BASIC_WORDS = new Set(['with', 'that', 'this', 'from', 'into', 'experience', 'ability', 'using', 'have', 'must', 'demonstrate']);

export function evidenceLead(hit: EvidenceHit) {
  return {
    candidateId: hit.candidate_id,
    jobId: hit.job_id,
    citation: cite(hit),
    excerpt: hit.body.slice(0, 1200),
    retrieval: { score: hit.score, lexicalRank: hit.lexical_rank, semanticRank: hit.semantic_rank },
  };
}

function terms(value: string): Set<string> {
  return new Set((value.toLowerCase().match(/[a-z0-9][a-z0-9+#.-]{2,}/g) ?? [])
    .map((term) => term.replace(/[.-]$/, ''))
    .filter((term) => !BASIC_WORDS.has(term)));
}

export function extractTechnicalQuote(body: string, query: string): string | null {
  if (DIRECTIVE_TEXT.test(body)) return null;
  const queryTerms = terms(query);
  for (const line of body.split(/\n|(?<=[.!?])\s+/u)) {
    const quote = line.trim().slice(0, 260).trimEnd();
    if (quote.length < 12) continue;
    const words = terms(quote);
    if ([...queryTerms].some((term) => words.has(term))) return quote;
  }
  return null;
}

export function repositoryQuestions(hits: EvidenceHit[]) {
  const refs = new Set<string>();
  return hits.flatMap((hit) => {
    const match = /^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/blob\/([a-f0-9]{40}|[a-f0-9]{64})\//.exec(hit.source_ref);
    if (hit.source_type !== 'source_code' || !match || match[1] !== hit.source_revision
      || !hit.locator || DIRECTIVE_TEXT.test(hit.body) || refs.has(hit.source_ref)) return [];
    refs.add(hit.source_ref);
    return [{
      citation: cite(hit),
      questions: [
        'What responsibility does this excerpt have, and what assumptions does it make about its inputs?',
        'Which test would give you confidence in its error handling, and what result would you expect?',
      ],
    }];
  }).slice(0, 3);
}

@Injectable()
export class EvidenceIntelligenceService {
  constructor(
    @Inject(EvidenceIntelligenceRepository) private readonly evidence: EvidenceIntelligenceRepository,
    @Inject(EvidenceEvaluationRepository) private readonly evaluations: EvidenceEvaluationRepository,
  ) {}

  async dossier(context: WorkspaceReadContext, candidateId: number, jobId: number | undefined, limit: number) {
    const rows = await this.evidence.dossier(context, candidateId, jobId, limit);
    return { candidateId, jobId: jobId ?? null, evidence: rows.map(evidenceLead) };
  }

  async search(context: WorkspaceReadContext, search: EvidenceSearch) {
    const queryEmbedding = search.mode !== 'lexical' && !search.queryEmbedding
      ? (await embedLocally([search.query]))[0]
      : search.queryEmbedding;
    const hits = await this.evidence.search(context, { ...search, queryEmbedding });
    // Distinct candidate groups are a navigation aid. The retrieval score
    // ranks excerpts for the query and has no hiring or evaluation semantics.
    const groups = new Map<number, ReturnType<typeof evidenceLead>[]>();
    for (const hit of hits) {
      const leads = groups.get(hit.candidate_id);
      if (!leads) groups.set(hit.candidate_id, [evidenceLead(hit)]);
      else if (leads.length < 3) leads.push(evidenceLead(hit));
    }
    return {
      mode: search.mode,
      model: search.model ?? null,
      candidates: [...groups].map(([candidateId, evidence]) => ({ candidateId, evidence })),
    };
  }

  async questions(context: WorkspaceReadContext, candidateId: number, query: string, jobId?: number) {
    const hits = await this.evidence.search(context, { query, candidateId, jobId, sourceTypes: ['source_code'], mode: 'lexical', limit: 12 });
    const repository = repositoryQuestions(hits);
    return {
      candidateId,
      repository,
      followUp: repository.length === 0 ? 'Ask the candidate to supply an authorized work sample relevant to this competency.' : null,
    };
  }

  async compare(context: WorkspaceReadContext, jobId: number, candidateIds: number[]) {
    const rubric = await this.evaluations.rubric(context, jobId);
    if (!rubric) throw new NotFoundException('An active job rubric is required.');
    const evaluations = await Promise.all(candidateIds.map((id) => this.evaluations.latest(context, jobId, id)));
    return {
      jobId, rubricId: rubric.id, rubricVersion: rubric.version,
      criteria: rubric.criteria.map(({ key, label }) => ({ key, label })),
      candidates: candidateIds.map((candidateId, index) => {
        const evaluation = evaluations[index];
        const current = evaluation?.rubricId === rubric.id && evaluation.current ? evaluation : null;
        if (current?.state !== 'approved') {
          return { candidateId, reviewStatus: current?.state ?? 'unavailable', competencies: [] };
        }
        return {
          candidateId,
          reviewStatus: current.state,
          evaluationId: current.id,
          competencies: rubric.criteria.map(({ key }) => {
            const finding = current.findings.find((item) => item.criterionKey === key);
            return { criterionKey: key, evidenceStatus: finding?.status ?? 'missing_evidence', citations: finding?.citations ?? [] };
          }),
        };
      }),
    };
  }

  async prepare(context: WorkspaceReadContext, jobId: number, candidateId: number) {
    const rubric = await this.evaluations.rubric(context, jobId);
    if (!rubric) throw new NotFoundException('An active job rubric is required.');
    if (rubric.criteria.length > MAX_CRITERIA) throw new UnprocessableEntityException('The rubric exceeds the evidence preparation limit.');
    // Bound concurrency while allowing independent criteria to overlap.
    const results: EvidenceHit[][] = [];
    for (let offset = 0; offset < rubric.criteria.length; offset += 3) {
      const batch = rubric.criteria.slice(offset, offset + 3);
      const retrieved = await Promise.all(batch.map(({ query }) => this.evidence.search(
        context, { query, candidateId, jobId, mode: 'lexical', limit: 3 },
      )));
      results.push(...retrieved.map((hits) => hits.filter((hit) => hit.collection_status === 'complete')));
    }

    const candidates = new Map(results.flat().map((hit) => [hit.id, hit]));
    const prompt = buildEvidencePromptContext([...candidates.values()]
      .filter((hit) => !DIRECTIVE_TEXT.test(hit.body) && hit.body.length <= 2400 && hit.body.trim())
      .map((hit) => ({ id: hit.id, sourceType: hit.source_type, body: hit.body })));
    const permitted = new Set(prompt.citations.map((citation) => citation.id));
    const contextIds = new Set<string>();
    let remainingBytes = 2400;
    const findings = rubric.criteria.map(({ key, query }, index) => {
      for (const hit of results[index]) {
        if (!permitted.has(hit.id)) continue;
        const quote = extractTechnicalQuote(hit.body, query);
        if (!quote) continue;
        const bytes = Buffer.byteLength(quote);
        if (bytes > remainingBytes) continue;
        remainingBytes -= bytes;
        contextIds.add(hit.id);
        return { criterionKey: key, citations: [{ chunkId: hit.id, quote }] };
      }
      return { criterionKey: key, citations: [] };
    });
    return {
      rubricId: rubric.id,
      contextChunkIds: [...contextIds],
      findings,
      needsHumanReview: true,
      budget: { retrievalRequests: results.length, quoteBytes: 2400 - remainingBytes, contextBytes: prompt.bytesUsed, modelRequests: 0 },
    };
  }
}
