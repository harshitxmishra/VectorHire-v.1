import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { POST as issueOffer } from '@/app/api/offers/route';
import { POST as dispatchEmail } from '@/app/api/emails/send/route';
import { GET as offerDocument } from '@/app/api/offers/[token]/pdf/route';
import { createInterview, updateInterviewStatus } from '@/lib/services/interview-service';
import { generateOfferToken, getOfferByToken, respondToOffer } from '@/lib/services/offer-letter-service';
import type { InterviewRepository } from '@/lib/repositories/interview-repository';
import type { CandidateRepository } from '@/lib/repositories/candidate-repository';
import { createCalendarEvent } from '@/lib/services/calendar-service';

const fixtures = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn(), timeline: vi.fn() }));
vi.mock('@/lib/supabase/client', () => ({ supabase: { from: fixtures.from, rpc: fixtures.rpc } }));
vi.mock('@/lib/services/timeline-service', () => ({ logTimelineEvent: fixtures.timeline }));
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('OFFER_SIGNING_SECRET', 'synthetic-test-secret');
});
afterEach(() => vi.unstubAllEnvs());

function offerQuery(result: unknown, writeResult = result) {
  const query = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    gt: vi.fn().mockReturnThis(),
    update: vi.fn().mockReturnThis(),
    single: vi.fn().mockResolvedValueOnce(writeResult),
  };
  fixtures.rpc.mockResolvedValueOnce(result);
  fixtures.from.mockReturnValue(query);
  return query;
}

it('rejects invalid tokens without accessing the database and hides missing offer documents', async () => {
  await expect(getOfferByToken('not-a-token')).rejects.toThrow();
  expect(fixtures.rpc).not.toHaveBeenCalled();
  const token = generateOfferToken(7, 12);
  const query = offerQuery({ data: null, error: { message: 'missing' } });
  const res = await offerDocument(new Request('http://localhost'), { params: Promise.resolve({ token }) });
  expect(res.status).toBe(404);
  expect(await res.json()).toEqual({ error: 'Offer letter not found' });
  expect(query.update).not.toHaveBeenCalled();
});

it('requires an authenticated recruiter before issuing offers and keeps generic dispatch paused', async () => {
  expect((await issueOffer(new Request('http://localhost/api/offers', { method: 'POST' }))).status).toBe(401);
  expect((await dispatchEmail()).status).toBe(503);
  expect(fixtures.from).not.toHaveBeenCalled();
});

it('claims an existing offer response conditionally and does not advance the candidate', async () => {
  const token = generateOfferToken(7, 12);
  const offer = { id: 12, candidate_id: 7, workspace_id: '22222222-2222-4222-8222-222222222222', status: 'sent', expiration_date: new Date(Date.now() + 60_000).toISOString() };
  const query = offerQuery({ data: offer }, { data: { id: 12, status: 'accepted' } });
  await expect(respondToOffer(token, 'accept')).resolves.toEqual({ status: 'accepted' });
  expect(query.eq).toHaveBeenCalledWith('status', 'sent');
  expect(fixtures.from.mock.calls.every(([table]) => table === 'offer_letters')).toBe(true);
  expect(fixtures.timeline).toHaveBeenCalledTimes(1);
});

it('does not claim or audit a repeated response or an unconfirmed offer write', async () => {
  const token = generateOfferToken(7, 12);
  const offer = { id: 12, candidate_id: 7, workspace_id: '22222222-2222-4222-8222-222222222222', status: 'sent', expiration_date: new Date(Date.now() + 60_000).toISOString() };
  const query = offerQuery({ data: offer }, { data: null, error: { message: 'write failed' } });
  await expect(respondToOffer(token, 'accept')).rejects.toThrow('could not be confirmed');
  fixtures.rpc.mockResolvedValueOnce({ data: { ...offer, status: 'accepted' } });
  await expect(respondToOffer(token, 'accept')).rejects.toThrow('no longer open');
  expect(query.update).toHaveBeenCalledTimes(1);
  expect(fixtures.timeline).not.toHaveBeenCalled();
});

it('builds a tentative local calendar alternative even when Google is configured', async () => {
  vi.stubEnv('GOOGLE_CLIENT_ID', 'fixture');
  vi.stubEnv('GOOGLE_CLIENT_SECRET', 'fixture');
  vi.stubEnv('GOOGLE_REFRESH_TOKEN', 'fixture');
  const fetchSpy = vi.spyOn(globalThis, 'fetch');
  try {
    const result = await createCalendarEvent({
      candidateName: 'Fixture', interviewerName: 'Reviewer', startTime: new Date(), durationMinutes: 30,
    });
    expect(result.bookingStatus).toBe('local_alternative');
    expect(result.icsContent).toContain('STATUS:TENTATIVE');
    expect(result.icsContent).not.toContain('CONFIRMED');
    expect(fetchSpy).not.toHaveBeenCalled();
  } finally {
    fetchSpy.mockRestore();
  }
});

it('does not claim a local interview on a failed write or cancel an external booking locally', async () => {
  const repo = {
    create: vi.fn().mockRejectedValue(new Error('fixture write failed')),
    findById: vi.fn().mockResolvedValue({ id: 1, status: 'scheduled', calendar_event_id: 'external-event' }),
    updateStatus: vi.fn(),
  } as unknown as InterviewRepository;
  const candidateRepo = {
    findById: vi.fn().mockResolvedValue({ full_name: 'Fixture' }),
    updateStatus: vi.fn(),
  } as unknown as CandidateRepository;
  await expect(createInterview({
    candidate_id: 1, interviewer_name: 'Fixture', scheduled_date: new Date().toISOString(), duration_minutes: 30,
  }, repo, candidateRepo)).rejects.toThrow('fixture write failed');
  await expect(updateInterviewStatus(1, 'cancelled', repo, candidateRepo)).rejects.toThrow('cancellation is paused');
  expect(candidateRepo.updateStatus).not.toHaveBeenCalled();
  expect(repo.updateStatus).not.toHaveBeenCalled();
  expect(fixtures.timeline).not.toHaveBeenCalled();
});
