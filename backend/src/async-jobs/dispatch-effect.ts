import { z } from 'zod';

const dispatchData = z.strictObject({
  id: z.uuid(),
  workspaceId: z.uuid(),
  candidateId: z.number().int().positive(),
  kind: z.enum(['assessment', 'outreach', 'calendar', 'offer']),
  providerKey: z.uuid(),
  input: z.record(z.string(), z.json()),
});
type DispatchData = z.infer<typeof dispatchData>;
type WorkerRpc = (name: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>;
type EffectAdapter = (intent: DispatchData, signal: AbortSignal) => Promise<
  { outcome: 'accepted'; reference: string } | { outcome: 'rejected'; reference?: string }
>;

/** Execute one already leased effect. No connector is installed by default. */
export async function dispatchEffect(
  rpc: WorkerRpc, job: { id: string; lease: string }, adapter: EffectAdapter, signal: AbortSignal,
) {
  if (signal.aborted) return 'deferred';
  const dispatchSignal = AbortSignal.any([signal, AbortSignal.timeout(35_000)]);
  const started = await rpc('begin_async_effect_v1', { p_id: job.id, p_lease: job.lease });
  if (started.error) throw new Error('Effect dispatch was not authorized');
  if (started.data === null) return 'cancelled';

  const intent = dispatchData.safeParse(started.data);
  let outcome: 'accepted' | 'rejected' | 'unknown' = 'unknown';
  let reference: string | null = null;
  if (intent.success && intent.data.id === job.id && intent.data.providerKey === job.id && !dispatchSignal.aborted) {
    // Do not assume an abort prevented the provider call. Only an explicit
    // acknowledgement can be recorded as accepted or rejected.
    let stop: (() => void) | undefined;
    try {
      const aborted = new Promise<never>((_resolve, reject) => {
        stop = () => reject(new Error('Effect dispatch interrupted'));
        dispatchSignal.addEventListener('abort', stop, { once: true });
      });
      const acknowledgement = await Promise.race([adapter(intent.data, dispatchSignal), aborted]);
      const providerReference = acknowledgement.reference;
      const validReference = typeof providerReference === 'string' && /^[A-Za-z0-9._:-]{1,120}$/.test(providerReference);
      if ((acknowledgement.outcome === 'accepted' && validReference) || acknowledgement.outcome === 'rejected') {
        outcome = acknowledgement.outcome;
        reference = validReference ? providerReference : null;
      }
    } catch {
      // The provider may have accepted the request before the transport failed.
    } finally {
      if (stop) dispatchSignal.removeEventListener('abort', stop);
    }
  }

  const settled = await rpc('settle_async_effect_v1', {
    p_id: job.id, p_lease: job.lease, p_outcome: outcome, p_reference: reference,
  });
  if (settled.error) throw new Error('Effect outcome requires reconciliation');
  const expected = { accepted: 'provider_accepted', rejected: 'failed', unknown: 'needs_reconciliation' }[outcome];
  const status = z.object({ state: z.string() }).safeParse(settled.data);
  if (!status.success || status.data.state !== expected) throw new Error('Effect outcome requires reconciliation');
  return status.data.state;
}
