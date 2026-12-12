const assert = require('node:assert/strict');
const { randomUUID, createHash } = require('node:crypto');

async function rehearseEvidence({ db, role, userA, userB, workspaceA, workspaceB, files, migration, extensionsSchema }) {
  if (extensionsSchema) {
    await db.exec('create schema if not exists extensions; alter extension vector set schema extensions');
  }
  const v1 = [1, ...Array(767).fill(0)];
  const v2 = [0, 1, ...Array(766).fill(0)];
  const vector = JSON.stringify(v1);
  await db.exec('alter default privileges in schema public grant execute on functions to anon, authenticated, service_role');
  async function apply(suffix) {
    const file = files.find((name) => name.endsWith(suffix));
    assert(file, 'Missing migration ' + suffix);
    try { await db.exec(migration(file)); } catch (error) { throw new Error('Evidence migration failed: ' + file, { cause: error }); }
  }
  await apply('_phase_e_evidence.sql');
  await apply('_evidence_evaluations.sql');
  // Upgrade a previously written cache. Preserve valid entries and remove legacy payloads that bypassed validation.
  for (const [name, model, embedding] of [
    ['legacy-valid', 'fixture-hash-768-v1', v1],
    ['legacy-out-of-range', 'fixture-hash-768-v1', [11, ...Array(767).fill(0)]],
    ['legacy-unpadded', 'minilm-l6-v2-offline-v1', [...Array(767).fill(0), 1]],
  ]) {
    await db.query('insert into workspace_internal.evidence_embeddings(workspace_id,content_hash,model,embedding) ' +
      "values($1,sha256(convert_to($2,'UTF8')),$3,workspace_internal.evidence_vector($4))",
      [workspaceA, name, model, JSON.stringify(embedding)]);
  }
  await apply('_evidence_embedding_lifecycle.sql');
  await apply('_evidence_embedding_preflight.sql');
  await apply('_evidence_resume_authorization.sql');
  await apply('_evidence_ingestion_and_attachment_lifecycle.sql');
  await apply('_recover_abandoned_document_uploads.sql');
  assert.deepEqual((await db.query("select model,embedding::text as vector from workspace_internal.evidence_embeddings where workspace_id=$1", [workspaceA])).rows,
    [{ model: 'fixture-hash-768-v1', vector }]);

  const json = async (statement, values = []) => (await db.query(statement, values)).rows[0].result;
  const asA = (action) => role('authenticated', userA, workspaceA, action);
  const asB = (action) => role('authenticated', userB, workspaceB, action);
  const asWorker = (action) => role('service_role', null, null, action);
  const quotes = {
    complete: 'Implemented PostgreSQL transaction isolation.',
    partial: 'Documented PostgreSQL transaction behavior.',
    foreign: 'Tested PostgreSQL transaction isolation in another workspace.',
    newer: 'Implemented PostgreSQL transaction retries.',
  };
  const ingest = ({ candidate = 1, key = 'fixture:resume', revision = 'r1', body = quotes.complete,
    status = 'complete', age = 60, fresh = 60, sourceRef = key, sourceType = 'resume', embedding, model = 'fixture-hash-768-v1' } = {}) =>
    json("select public.phase_e_ingest_v1($1,null,$8,$2,$9,$3,now()-($6*interval '1 minute')," +
      "now()+($7*interval '1 minute'),$4::jsonb,$10,$5) as result",
      [candidate, key, revision, JSON.stringify([{ chunk_index: 0, body, embedding }]), status, age, fresh, sourceType, sourceRef,
        embedding ? model : null]);
  const invalidate = (chunk, model) => json('select public.phase_e_invalidate_embedding_v1($1,$2) as result', [chunk, model]);
  const semantic = (candidate, model, embedding) => json(
    "select public.phase_e_retrieve_v1('PostgreSQL',$1,null,null,'semantic',$2,$3,12) as result",
    [candidate, model, JSON.stringify(embedding)]);
  const dossier = (id) => json('select public.phase_e_candidate_evidence_v1($1,null,12) as result', [id]);
  const search = (query) => json("select public.phase_e_retrieve_v1($1,null,null,null,'lexical',null,null,12) as result", [query]);
  const criteria = [{ key: 'sql', label: 'SQL', description: 'Database work', query: 'PostgreSQL' }];
  const rubricRpc = (job, entries) =>
    json('select public.job_evidence_rubric_v1($1,$2::jsonb) as result', [job, entries ? JSON.stringify(entries) : null]);
  const record = (rubric, context, citations, candidate = 1, job = 1) =>
    json('select public.record_evidence_evaluation_v1($1,$2,$3,$4::uuid[],$5::jsonb) as result',
      [job, candidate, rubric, context, JSON.stringify([{ criterionKey: 'sql', citations }])]);
  const read = (id) => json('select public.read_evidence_evaluation_v1($1,null,null) as result', [id]);
  const review = (id) => json("select public.review_evidence_evaluation_v1($1,'approve') as result", [id]);
  const citation = (source, quote) => ({ chunkId: source.chunk_ids[0], quote });

  const grants = (await db.query(`
    select n.nspname as schema, p.proname as name, p.prosecdef as definer,
      has_function_privilege('anon', p.oid, 'EXECUTE') as anon,
      has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated,
      has_function_privilege('service_role', p.oid, 'EXECUTE') as service
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('phase_e_ingest_v1', 'phase_e_retrieve_v1',
      'phase_e_candidate_evidence_v1', 'phase_e_evidence_snapshot_v1', 'job_evidence_rubric_v1', 'phase_e_invalidate_embedding_v1',
      'record_evidence_evaluation_v1', 'read_evidence_evaluation_v1', 'review_evidence_evaluation_v1',
      'phase_e_missing_embeddings_v1', 'phase_e_ingest_indexed_v1', 'phase_e_authorize_resume_v1', 'phase_e_ingest_resume_v1')
  `)).rows;
  assert.equal(grants.length, 13);
  assert(grants.every((rpc) => !rpc.definer && !rpc.anon && rpc.authenticated && !rpc.service));
  await role('anon', null, workspaceA, async () => assert.rejects(dossier(1), { code: '42501' }));
  await role('service_role', null, workspaceA, async () => assert.rejects(dossier(1), { code: '42501' }));
  await role('authenticated', userA, workspaceA, async () => assert.rejects(ingest(), { code: '42501' }));
  await role('authenticated', userA, workspaceA, async () => assert.rejects(
    db.query('insert into workspace_internal.evidence_fixture_workspaces(workspace_id) values ($1)', [workspaceA]),
    { code: '42501' }));
  await db.query('insert into workspace_internal.evidence_fixture_workspaces(workspace_id) values ($1),($2)', [workspaceA, workspaceB]);
  const resumeId = 'ed000000-0000-4000-8000-000000000001';
  await db.query("insert into workspace_internal.candidate_documents(id,workspace_id,candidate_id,kind) values ($1,$2,1,'resume')", [resumeId, workspaceA]);
  const authorizeResume = () => db.query('select public.phase_e_authorize_resume_v1(1,null,$1)', [resumeId]);
  await asA(authorizeResume);
  await role('authenticated', userB, workspaceB, async () => assert.rejects(authorizeResume()));
  await db.query('update workspace_internal.candidate_documents set revoked_at=now() where id=$1', [resumeId]);
  await asA(async () => assert.rejects(authorizeResume(), { code: 'P0002' }));
  await db.query("update public.workspace_memberships set role='admin' where workspace_id=$1 and user_id=$2", [workspaceB, userB]);

  let foreign;
  let foreignRubric;
  await asB(async () => {
    foreign = await ingest({ candidate: 2, body: quotes.foreign });
    foreignRubric = await rubricRpc(2, criteria);
  });

  let evaluation;
  let publicRubric;
  let first;
  const beforeStatus = await json('select status as result from public.candidates where id=1');
  await asA(async () => {
    await assert.rejects(db.query('select * from workspace_internal.evidence_chunks'), { code: '42501' });
    await assert.rejects(ingest({ candidate: 2 }), { code: 'P0002' });
    await assert.rejects(ingest({ sourceType: 'source_code', sourceRef: 'https://github.com/example/repo/blob/main/index.ts' }), { code: '22023' });
    first = await ingest();
    const repeat = await ingest();
    assert.equal(repeat.created, false);
    assert.equal(repeat.version_id, first.version_id);
    assert.deepEqual(repeat.chunk_ids, first.chunk_ids);
    await assert.rejects(ingest({ status: 'partial' }), { code: '23505' });
    const partial = await ingest({ key: 'fixture:partial', body: quotes.partial, status: 'partial' });
    const expired = await ingest({ key: 'fixture:expired', age: 180, fresh: -60 });
    const visible = await dossier(1);
    assert.deepEqual(new Map(visible.map((hit) => [hit.id, hit.collection_status])),
      new Map([[first.chunk_ids[0], 'complete'], [partial.chunk_ids[0], 'partial']]));
    assert.deepEqual(new Set((await search('PostgreSQL')).map((hit) => hit.id)),
      new Set([first.chunk_ids[0], partial.chunk_ids[0]]));
    await assert.rejects(dossier(2), { code: 'P0002' });

    publicRubric = await rubricRpc(1, criteria);
    assert.deepEqual(await rubricRpc(1, criteria), publicRubric);
    const missing = await record(publicRubric.id, [], []);
    assert.equal(missing.state, 'pending_review');
    assert.deepEqual(missing.findings, [{ criterionKey: 'sql', status: 'missing_evidence', citations: [] }]);
    await assert.rejects(record(publicRubric.id, foreign.chunk_ids, [citation(foreign, quotes.foreign)]), { code: 'P0002' });
    await assert.rejects(record(publicRubric.id, expired.chunk_ids, [citation(expired, quotes.complete)]), { code: '40001' });
    await assert.rejects(record(publicRubric.id, first.chunk_ids, [citation(first, 'Fabricated PostgreSQL quote.')]), { code: '22023' });
    await assert.rejects(record(publicRubric.id, [], [citation(first, quotes.complete)]), { code: '22023' });
    await assert.rejects(record(publicRubric.id, partial.chunk_ids, [citation(partial, quotes.partial)]),
      { code: '22023' }, 'A direct RPC must reject partial evidence');
    evaluation = await record(publicRubric.id, first.chunk_ids, [citation(first, quotes.complete)]);
    assert.equal(evaluation.version, missing.version + 1);
    assert.equal(evaluation.state, 'pending_review');
    assert.equal(evaluation.findings[0].status, 'evidence_found');
    assert.equal(evaluation.context[0].versionId, first.version_id);
    assert.equal((await record(publicRubric.id, first.chunk_ids, [citation(first, quotes.complete)])).id, evaluation.id);
    assert.equal((await review(evaluation.id)).state, 'approved');
    const replacement = await ingest({ revision: 'r2', body: quotes.newer, age: 30, embedding: JSON.parse(vector) });
    assert.notEqual(replacement.version_id, first.version_id);
    assert.equal(replacement.source_id, first.source_id);
    assert.equal(replacement.current, true);
    for (const mode of ['semantic', 'hybrid']) {
      const ranked = await json('select public.phase_e_retrieve_v1($1,1,null,null,$2,$3,$4,12) as result',
        ['PostgreSQL', mode, 'fixture-hash-768-v1', vector]);
      assert.equal(ranked[0].id, replacement.chunk_ids[0]);
      assert.equal(ranked[0].semantic_rank, 1);
    }
    assert(!((await dossier(1)).some((hit) => hit.id === first.chunk_ids[0])));
    assert.equal((await read(evaluation.id)).current, false);
    await assert.rejects(review(evaluation.id), { code: '40001' });
    await assert.rejects(record(publicRubric.id, first.chunk_ids, [citation(first, quotes.complete)]), { code: 'P0002' });
  });
  await asB(async () => {
    await assert.rejects(read(evaluation.id), { code: 'P0002' });
    await assert.rejects(dossier(1), { code: 'P0002' });
    await assert.rejects(record(foreignRubric.id, first.chunk_ids, [citation(first, quotes.complete)], 2, 2), { code: 'P0002' });
  });
  await role('authenticated', userB, workspaceA, async () => assert.rejects(search('PostgreSQL'), { code: '42501' }));
  assert.equal(await json('select status as result from public.candidates where id=1'), beforeStatus);

  const model1 = 'fixture-hash-768-v1';
  const model2 = 'fixture-hash-768-v2';
  const shared = { key: 'fixture:embedding-lifecycle', body: 'A PostgreSQL embedding lifecycle fixture.' };
  let sharedA;
  let sharedB;
  await asA(async () => {
    await assert.rejects(ingest({ ...shared, embedding: Array(768).fill(0) }), { code: '22023' });
    assert(!(await dossier(1)).some((hit) => hit.source_ref === shared.key));
    sharedA = await ingest({ ...shared, embedding: v1 });
    assert.equal(sharedA.created, true);
    assert.equal((await ingest({ ...shared, embedding: v1 })).created, false);
    await ingest({ ...shared, key: 'fixture:embedding-copy', embedding: v1 });
    await assert.rejects(ingest({ ...shared, embedding: v2 }), { code: '23505' });
    await assert.rejects(ingest({ ...shared, model: 'minilm-l6-v2-offline-v1', embedding: [...Array(767).fill(0), 1] }), { code: '22023' });
    await assert.rejects(semantic(1, model1, [11, ...Array(767).fill(0)]), { code: '22023' });
    assert.deepEqual(await semantic(1, model2, v2), []);
    await ingest({ ...shared, model: model2, embedding: v2 });
    assert((await semantic(1, model2, v2)).some((hit) => hit.id === sharedA.chunk_ids[0]));
  });
  await asB(async () => {
    sharedB = await ingest({ ...shared, candidate: 2, embedding: v2 });
    assert.deepEqual((await semantic(2, model1, v2)).map((hit) => hit.id), sharedB.chunk_ids);
    await assert.rejects(invalidate(sharedA.chunk_ids[0], model1), { code: 'P0002' });
    assert.equal(await invalidate(sharedB.chunk_ids[0], model2), false);
  });
  const digest = "(select sha256(convert_to($2,'UTF8')))";
  const count = (workspace) => json('select count(*)::int as result from workspace_internal.evidence_embeddings where workspace_id=$1 and content_hash=' + digest,
    [workspace, shared.body]);
  assert.equal(await count(workspaceA), 2);
  assert.equal(await count(workspaceB), 1);
  await asA(async () => {
    assert.equal(await invalidate(sharedA.chunk_ids[0], model1), true);
    assert.equal(await invalidate(sharedA.chunk_ids[0], model1), false);
    assert(!(await semantic(1, model1, v1)).some((hit) => hit.source_ref === shared.key || hit.source_ref === 'fixture:embedding-copy'));
    assert((await semantic(1, model2, v2)).some((hit) => hit.id === sharedA.chunk_ids[0]));
    assert((await dossier(1)).some((hit) => hit.id === sharedA.chunk_ids[0]));
    await ingest({ ...shared, embedding: v1 });
    const next = await ingest({ ...shared, revision: 'r2', body: shared.body + ' Revised.', age: 10, embedding: v1 });
    assert(next.current);
    await assert.rejects(ingest({ ...shared, embedding: v1 }), { code: '40001' });
    await assert.rejects(invalidate(sharedA.chunk_ids[0], model1), { code: 'P0002' });
  });
  await asB(async () => assert.deepEqual((await semantic(2, model1, v2)).map((hit) => hit.id), sharedB.chunk_ids));
  await db.query("update public.workspace_memberships set role='recruiter' where workspace_id=$1 and user_id=$2", [workspaceB, userB]);
  await asB(async () => assert.rejects(invalidate(sharedB.chunk_ids[0], model1), { code: '42501' }));

  const jobJson = (statement, params = []) => json(statement, params);
  const ingestionRequest = randomUUID();
  const repositorySource = {
    sourceType: 'source_code', owner: 'example', repository: 'repo', commitSha: 'a'.repeat(40),
    path: 'src/index.ts', firstLine: 1,
  };
  let ingestionJob;
  await asA(async () => {
    ingestionJob = await jobJson('select public.enqueue_evidence_ingestion_v1($1,1,null,$2::jsonb) as result',
      [ingestionRequest, JSON.stringify(repositorySource)]);
    assert.equal(ingestionJob.kind, 'evidence_ingestion');
    assert.equal(ingestionJob.state, 'queued');
    assert.equal((await jobJson('select public.enqueue_evidence_ingestion_v1($1,1,null,$2::jsonb) as result',
      [ingestionRequest, JSON.stringify(repositorySource)])).id, ingestionJob.id);
    await assert.rejects(jobJson('select public.enqueue_evidence_ingestion_v1($1,1,null,$2::jsonb) as result',
      [ingestionRequest, JSON.stringify({ ...repositorySource, path: 'src/other.ts' })]), { code: '23505' });
    await assert.rejects(jobJson('select public.enqueue_evidence_ingestion_v1($1,2,null,$2::jsonb) as result',
      [randomUUID(), JSON.stringify(repositorySource)]), { code: '42501' });
  });
  let ingestionLease;
  let ingestionPayload;
  await asWorker(async () => {
    ingestionLease = await jobJson("select public.claim_async_job_v1('evidence_ingestion') as result");
    assert.equal(ingestionLease.id, ingestionJob.id);
    ingestionPayload = await jobJson('select public.load_evidence_ingestion_v1($1,$2) as result',
      [ingestionLease.id, ingestionLease.lease]);
    assert.deepEqual(ingestionPayload.input.source, repositorySource);
  });
  const workerBody = 'Implemented safe evidence ingestion and revision-aware jobs.';
  const workerDigest = createHash('sha256').update(workerBody).digest('hex');
  await asWorker(async () => {
    assert.deepEqual(await jobJson('select public.missing_evidence_job_embeddings_v1($1,$2,$3::jsonb) as result',
      [ingestionLease.id, ingestionLease.lease, JSON.stringify([workerDigest])]), [workerDigest]);
    const completed = await jobJson(
      'select public.complete_evidence_ingestion_v1($1,$2,$3,$4,now(),now()+interval \'30 days\',$5::jsonb,$6) as result',
      [ingestionLease.id, ingestionLease.lease,
        'https://github.com/example/repo/blob/' + repositorySource.commitSha + '/' + repositorySource.path,
        repositorySource.commitSha, JSON.stringify([{ chunk_index: 0, locator: 'src/index.ts:L1-L1', body: workerBody, embedding: v1 }]),
        'minilm-l6-v2-offline-v1']);
    assert.equal(completed.created, true);
  });
  await asA(async () => {
    const status = await jobJson('select public.get_async_job_v1($1) as result', [ingestionJob.id]);
    assert.equal(status.state, 'succeeded');
    assert.equal(status.result.created, true);
    assert((await dossier(1)).some((hit) => hit.source_revision === repositorySource.commitSha));
  });

  const invalidIngestionRequest = randomUUID();
  let invalidIngestionJob;
  await asA(async () => {
    invalidIngestionJob = await jobJson('select public.enqueue_evidence_ingestion_v1($1,1,null,$2::jsonb) as result',
      [invalidIngestionRequest, JSON.stringify(repositorySource)]);
  });
  await asWorker(async () => {
    const lease = await jobJson("select public.claim_async_job_v1('evidence_ingestion') as result");
    assert.equal(lease.id, invalidIngestionJob.id);
    await jobJson('select public.load_evidence_ingestion_v1($1,$2) as result', [lease.id, lease.lease]);
    await jobJson('select public.fail_evidence_ingestion_v1($1,$2,$3,false) as result',
      [lease.id, lease.lease, 'invalid_source']);
  });
  await asA(async () => {
    const status = await jobJson('select public.get_async_job_v1($1) as result', [invalidIngestionJob.id]);
    assert.equal(status.state, 'failed');
    assert.equal(status.failureCode, 'invalid_source');
  });

  const documentId = randomUUID();
  const documentDigest = 'b'.repeat(64);
  await asA(async () => {
    assert.deepEqual(await jobJson('select public.reserve_candidate_document_v1(1,$1,\'resume\',32,$2) as result',
      [documentId, documentDigest]), { id: documentId, state: 'uploading' });
    assert.equal(await jobJson('select public.complete_candidate_document_upload_v1($1) as result', [documentId]), true);
    const sourceKey = 'document:' + documentId;
    const attached = await ingest({ key: sourceKey, sourceRef: sourceKey, sourceType: 'resume', revision: 'sha256:' + documentDigest,
      body: 'This synthetic resume confirms PostgreSQL ingestion work.' });
    const priorEvaluation = await record(publicRubric.id, attached.chunk_ids, [citation(attached, 'This synthetic resume confirms PostgreSQL ingestion work.')]);
    assert.equal((await read(priorEvaluation.id)).current, true);
    const revoked = await jobJson('select public.revoke_candidate_document_v1(1,$1) as result', [documentId]);
    assert.equal(revoked.state, 'cleanup_pending');
    assert.equal(revoked.cleanupRequired, true);
    assert(!(await dossier(1)).some((hit) => hit.source_ref === sourceKey));
    assert.equal((await read(priorEvaluation.id)).current, false);
    await assert.rejects(review(priorEvaluation.id), { code: '40001' });
    await assert.rejects(jobJson('select public.t2c_authorize_document_link_v1(1,$1) as result', [documentId]), { code: 'P0002' });
    assert(!(await jobJson('select public.t2c_candidate_documents_v1(1,null) as result')).rows.some((row) => row.id === documentId));
  });
  let cleanupLease;
  let cleanupJob;
  await asWorker(async () => {
    cleanupLease = await jobJson("select public.claim_async_job_v1('document_cleanup') as result");
    cleanupJob = await jobJson('select public.load_document_cleanup_v1($1,$2) as result', [cleanupLease.id, cleanupLease.lease]);
    assert.equal(cleanupJob.documentId, documentId);
    assert.equal(cleanupJob.storageKey, workspaceA + '/candidates/1/' + documentId);
  });
  await db.query("update workspace_internal.async_jobs set lease_until=clock_timestamp()-interval '1 second' where id=$1", [cleanupLease.id]);
  await asWorker(async () => {
    const recovered = await jobJson("select public.claim_async_job_v1('document_cleanup') as result");
    assert.equal(recovered.id, cleanupLease.id);
    assert.notEqual(recovered.lease, cleanupLease.lease);
    await assert.rejects(jobJson('select public.complete_document_cleanup_v1($1,$2) as result', [cleanupLease.id, cleanupLease.lease]), { code: '42501' });
    assert.equal((await jobJson('select public.complete_document_cleanup_v1($1,$2) as result', [recovered.id, recovered.lease])).state, 'succeeded');
  });
  assert.equal((await db.query('select storage_state from workspace_internal.candidate_documents where id=$1', [documentId])).rows[0].storage_state, 'deleted');

  const abandoned = randomUUID();
  const activeUpload = randomUUID();
  await asA(async () => {
    for (const id of [abandoned, activeUpload]) {
      await jobJson("select public.reserve_candidate_document_v1(1,$1,'resume',32,$2) as result", [id, documentDigest]);
    }
    await assert.rejects(jobJson('select public.recover_abandoned_document_uploads_v1(20) as result'), { code: '42501' });
  });
  await db.query("update workspace_internal.candidate_documents set created_at=now()-interval '2 hours' where id=$1", [abandoned]);
  await asWorker(async () => {
    assert.equal(await jobJson('select public.recover_abandoned_document_uploads_v1(20) as result'), 1);
    assert.equal(await jobJson('select public.recover_abandoned_document_uploads_v1(20) as result'), 0);
  });
  assert.equal((await db.query('select storage_state from workspace_internal.candidate_documents where id=$1', [abandoned])).rows[0].storage_state, 'cleanup_pending');
  assert.equal((await db.query('select storage_state from workspace_internal.candidate_documents where id=$1', [activeUpload])).rows[0].storage_state, 'uploading');
  console.log('Phase E SQL passed: grants, isolation, versions, citations, embedding lifecycle, durable leases, attachment revocation and abandoned upload recovery.');
}

module.exports = { rehearseEvidence };
