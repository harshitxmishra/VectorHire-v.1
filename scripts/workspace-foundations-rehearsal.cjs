const assert = require('node:assert/strict');
const { randomUUID, createHash } = require('node:crypto');

async function rehearseFoundations({ db, connect, role, userA, userB, workspaceA, workspaceB, files, migration }) {
  for (const suffix of ['_sensitive_recruitment_reads.sql', '_transactional_recruitment_writes.sql', '_workspace_async_jobs.sql']) {
    const file = files.find((name) => name.endsWith(suffix));
    assert(file, 'Missing migration ' + suffix);
    try { await db.exec(migration(file)); } catch (error) { throw new Error('Foundations migration failed: ' + file, { cause: error }); }
  }
  await db.query("insert into public.workspace_memberships(workspace_id,user_id,role) values ($1,$2,'admin')", [workspaceA, userA]);
  const json = async (statement, params = []) => (await db.query(statement, params)).rows[0].result;
  const write = (op, payload, id = null, version = null, request = randomUUID()) =>
    json('select public.recruitment_write_v1($1,$2,$3,$4,$5::jsonb) as result', [op, request, id, version, JSON.stringify(payload)]);
  const edit = (kind, id) => json('select public.recruitment_edit_snapshot_v1($1,$2) as result', [kind, id]);
  const enqueue = (input, key = randomUUID()) =>
    json('select public.enqueue_dataset_job_v1($1,$2::jsonb) as result', [key, JSON.stringify(input)]);
  const status = (id) => json('select public.get_async_job_v1($1) as result', [id]);
  const claim = (kind = 'dataset_import') => json('select public.claim_async_job_v1($1) as result', [kind]);
  const processJob = (id, lease) => json('select public.process_dataset_job_v1($1,$2) as result', [id, lease]);
  const candidateFixture = (name) => ({ full_name: 'Fixture ' + name, email: name + '@example.test', cgpa: 8 });
  const data = (name) => ({ datasetName: name, rows: [candidateFixture(name)] });
  const asA = (action) => role('authenticated', userA, workspaceA, action);
  const asB = (action) => role('authenticated', userB, workspaceB, action);
  const asWorker = (action) => role('service_role', null, null, action);

  const document = randomUUID();
  await db.query("insert into workspace_internal.candidate_documents(id,workspace_id,candidate_id,kind) values($1,$2,1,'resume')", [document, workspaceA]);
  await assert.rejects(db.query("insert into workspace_internal.candidate_documents(workspace_id,candidate_id,kind) values($1,1,'resume')", [workspaceB]), { code: '23503' });
  let candidate, job, dataset, queued, cancelled, deniedAfterClaim, invalidJob, effectCandidate, approval, expiredApproval, renewalCandidate;
  let submissionKey;
  const effectInput = { subject: 'Synthetic review', template: 'fixture-v1' };
  await asA(async () => {
    const exported = await json('select public.t2c_export_candidates_v1(0,1) as result');
    assert.equal(exported.rows.length, 1);
    assert.equal(exported.rows[0].id, 1);
    assert.equal(exported.nextAfter, 1);
    assert(!('resume_url' in exported.rows[0]) && !('ai_evaluation' in exported.rows[0]));
    const listed = await json('select public.t2c_candidate_documents_v1(1,null) as result');
    assert.deepEqual(listed.rows.map((row) => row.id), [document]);
    assert.equal(await json('select public.t2c_authorize_document_link_v1(1,$1) as result', [document]), true);
    await assert.rejects(json('select public.t2c_authorize_document_link_v1(2,$1) as result', [document]), { code: 'P0002' });
    await assert.rejects(json('select public.t2c_candidate_documents_v1(3,null) as result'), { code: 'P0002' });
    await assert.rejects(db.query('select * from workspace_internal.sensitive_read_audit'), { code: '42501' });
    await assert.rejects(db.query('select * from workspace_internal.async_jobs'), { code: '42501' });

    const request = randomUUID();
    candidate = await write('candidate.create', candidateFixture('core-edit'), null, null, request);
    assert.deepEqual(await write('candidate.create', candidateFixture('core-edit'), null, null, request), candidate);
    await assert.rejects(write('candidate.create', candidateFixture('altered'), null, null, request), { code: '23505' });
    const version = candidate.record_version;
    const editResult = await write('candidate.update', { branch: 'Fixture engineering' }, candidate.id, version);
    assert.equal(editResult.record_version, version + 1);
    assert.equal((await edit('candidate', candidate.id)).branch, 'Fixture engineering');
    await assert.rejects(write('candidate.update', { branch: 'Stale' }, candidate.id, version), { code: '40001' });
    await assert.rejects(write('candidate.status', { status: 'Hired' }, candidate.id, version + 1), { code: '22023' });
    await assert.rejects(edit('candidate', 2), { code: 'P0002' });
    await assert.rejects(db.query("update public.candidates set full_name='Direct' where id=1"), { code: '42501' });
    const revision = await write('candidate.status', { status: 'Reviewing' }, candidate.id, version + 1);
    assert.equal((await edit('candidate', candidate.id)).status, 'Reviewing');
    const archive = await write('candidate.archive', {}, candidate.id, revision.record_version);
    assert.equal(archive.record_version, revision.record_version + 1);
    assert.deepEqual((await db.query('select id from public.candidates where id=$1', [candidate.id])).rows, []);

    job = await write('job.create', { title: 'Fixture transactional job', requirements: 'Synthetic requirements' });
    const changedJob = await write('job.update', { requirements: 'Revised synthetic requirements' }, job.id, job.record_version);
    assert.equal((await edit('job', job.id)).requirements, 'Revised synthetic requirements');
    await write('job.archive', {}, job.id, changedJob.record_version);
    assert.deepEqual((await db.query('select id from public.job_descriptions where id=$1', [job.id])).rows, []);

    const early = await write('candidate.create', candidateFixture('bulk-early'));
    await assert.rejects(write('candidate.bulk_tests', { rows: [
      { id: early.id, expectedVersion: early.record_version, changes: { test_code: 90 } },
      { id: 999999, expectedVersion: 1, changes: { test_code: 80 } },
    ] }), { code: 'P0002' });
    assert.equal((await edit('candidate', early.id)).test_code, null);
    await assert.rejects(write('dataset.import', { datasetName: 'rollback-fixture', rows: [
      candidateFixture('rollback-valid'), candidateFixture('rollback-valid'),
    ] }), { code: '23505' });
    dataset = await write('dataset.import', data('sync-fixture'));
    assert.equal(dataset.total_candidates, 1);
    assert((await json('select public.t2c_dataset_page_v1(null,20) as result')).rows.some((row) => row.id === dataset.id));
    await write('dataset.archive', {}, dataset.id, dataset.record_version);

    const key = randomUUID();
    submissionKey = key;
    queued = await enqueue(data('async-fixture'), key);
    assert.equal(queued.state, 'queued');
    assert.equal((await enqueue(data('async-fixture'), key)).id, queued.id);
    await assert.rejects(enqueue(data('changed-payload'), key), { code: '23505' });
    await assert.rejects(claim(), { code: '42501' });
    cancelled = await enqueue(data('cancel-fixture'));
    assert.equal((await json('select public.cancel_async_job_v1($1) as result', [cancelled.id])).state, 'cancelled');
    deniedAfterClaim = await enqueue(data('revoked-fixture'));

    effectCandidate = await write('candidate.create', candidateFixture('effect-fixture'));
    approval = await write('approval.create', { action: 'assessment', payload: effectInput }, effectCandidate.id, effectCandidate.record_version);
    assert.equal(approval.state, 'approved');
    renewalCandidate = await write('candidate.create', candidateFixture('renewal-fixture'));
    expiredApproval = await write('approval.create', { action: 'calendar', payload: effectInput }, renewalCandidate.id, renewalCandidate.record_version);
    await assert.rejects(write('approval.create', { action: 'calendar', payload: effectInput }, renewalCandidate.id, renewalCandidate.record_version),
      { code: '23505' });
  });

  await db.query("update workspace_internal.recruitment_approvals set expires_at=clock_timestamp()-interval '1 second' where id=$1",
    [expiredApproval.approval_id]);
  await asA(async () => {
    const renewed = await write('approval.create', { action: 'calendar', payload: effectInput }, renewalCandidate.id, renewalCandidate.record_version);
    assert.notEqual(renewed.approval_id, expiredApproval.approval_id);
    assert.equal((await json('select public.get_async_submission_v1($1) as result', [submissionKey])).id, queued.id);
  });
  assert.equal((await db.query('select superseded_at is not null as superseded from workspace_internal.recruitment_approvals where id=$1',
    [expiredApproval.approval_id])).rows[0].superseded, true);

  await asB(async () => {
    assert.equal(await status(queued.id), null);
    assert.equal(await json('select public.get_async_submission_v1($1) as result', [submissionKey]), null);
    await assert.rejects(enqueue(data('viewer-fixture')), { code: '42501' });
    await assert.rejects(write('candidate.create', candidateFixture('viewer-fixture')), { code: '42501' });
    await assert.rejects(json('select public.t2c_export_candidates_v1(0,500) as result'), { code: '42501' });
  });
  await role('anon', null, workspaceA, async () => {
    await assert.rejects(status(queued.id), { code: '42501' });
    await assert.rejects(json('select public.t2c_export_candidates_v1(0,1) as result'), { code: '42501' });
  });
  let lease;
  await asWorker(async () => {
    lease = await claim();
    assert.equal(lease.id, queued.id);
    await assert.rejects(processJob(queued.id, randomUUID()), { code: '42501' });
  });
  await db.query("update workspace_internal.async_jobs set lease_until=clock_timestamp()-interval '1 second' where id=$1", [lease.id]);
  await asWorker(async () => {
    const recovered = await claim();
    assert.equal(recovered.id, lease.id);
    assert.notEqual(recovered.lease, lease.lease);
    await assert.rejects(processJob(lease.id, lease.lease), { code: '42501' });
    const done = await processJob(recovered.id, recovered.lease);
    assert.equal(done.state, 'succeeded');
    assert.equal(done.result.totalCandidates, 1);
    await assert.rejects(processJob(recovered.id, recovered.lease), { code: '42501' });
    lease = await claim();
    assert.equal(lease.id, deniedAfterClaim.id);
  });
  await db.query("update public.workspace_memberships set status='suspended' where workspace_id=$1 and user_id=$2", [workspaceA, userA]);
  await asWorker(async () => {
    assert.equal((await processJob(lease.id, lease.lease)).failureCode, 'authorization_revoked');
  });
  await db.query("update public.workspace_memberships set status='active' where workspace_id=$1 and user_id=$2", [workspaceA, userA]);
  await asA(async () => {
    invalidJob = await enqueue({ datasetName: 'invalid-fixture', rows: [candidateFixture('invalid-row'), candidateFixture('invalid-row')] });
  });
  await asWorker(async () => {
    const invalid = await claim();
    assert.equal(invalid.id, invalidJob.id);
    assert.equal((await processJob(invalid.id, invalid.lease)).state, 'failed');
  });
  const audit = await db.query('select operation from workspace_internal.sensitive_read_audit order by id');
  assert.deepEqual(audit.rows.map((row) => row.operation), ['candidate_export', 'document_link_authorized']);
  const counts = await db.query("select count(*)::int as count from public.dataset_uploads where dataset_name in ('async-fixture','sync-fixture')");
  assert.equal(counts.rows[0].count, 2);
  assert.equal((await db.query("select count(*)::int as count from public.candidates where email like 'rollback-%' or email='invalid-row@example.test'")).rows[0].count, 0);
  assert.equal((await db.query("select input is null as cleared from workspace_internal.async_jobs where id=$1", [queued.id])).rows[0].cleared, true);

  // Exercise the privileged dispatch protocol without a provider. The private
  // enqueue step runs with synthetic claims under the fixture database owner.
  await db.query("select set_config('request.jwt.claims',$1,false),set_config('request.headers',$2,false)",
    [JSON.stringify({ sub: userA }), JSON.stringify({ 'x-workspace-id': workspaceA })]);
  const effect = await json("select workspace_internal.enqueue_async_job_v1('assessment',$1,$2::jsonb,$3,$4) as result",
    [randomUUID(), JSON.stringify(effectInput), effectCandidate.id, approval.approval_id]);
  await asWorker(async () => {
    const leased = await claim('assessment');
    assert.equal(leased.id, effect.id);
    assert.equal((await json('select public.begin_async_effect_v1($1,$2) as result', [effect.id, leased.lease])).providerKey, effect.id);
    await assert.rejects(json('select public.begin_async_effect_v1($1,$2) as result', [effect.id, leased.lease]), { code: '42501' });
  });
  await db.query("update workspace_internal.async_jobs set lease_until=clock_timestamp()-interval '1 second' where id=$1", [effect.id]);
  await asWorker(async () => {
    assert.equal(await claim('assessment'), null);
    assert.equal((await json("select public.settle_async_effect_v1($1,null,'accepted','fixture-provider-ack') as result", [effect.id])).state, 'provider_accepted');
    assert.equal((await json("select public.settle_async_effect_v1($1,null,'confirmed','fixture-reviewed-delivery') as result", [effect.id])).state, 'succeeded');
  });
  await asA(async () => {
    assert.equal((await status(queued.id)).result.totalCandidates, 1);
    assert.equal((await status(effect.id)).result, null);
  });
  const phases = await db.query('select state from workspace_internal.async_job_events where job_id=$1 order by id', [effect.id]);
  assert(phases.rows.some(({ state }) => state === 'needs_reconciliation'));
  const fixtureToken = 'synthetic-capability-for-database-fixture';
  const digest = createHash('sha256').update(fixtureToken).digest('hex');
  const { id: offerId } = (await db.query(
    "insert into public.offer_letters(candidate_id,token,role_title,annual_salary,start_date,expiration_date) " +
    "values(1,$1,'Fixture role',1,current_date,now()+interval '1 hour') returning id::int", [fixtureToken],
  )).rows[0];
  await db.query("select workspace_internal.apply_verified_record_ownership('offer_letters',o.id,$1,'fixture-offer-proof'," +
    "encode(sha256(convert_to((to_jsonb(o) - 'workspace_id')::text, 'UTF8')), 'hex')) from public.offer_letters o where o.id=$2",
  [workspaceA, offerId]);
  const respond = (action) => json('select public.record_offer_response_v1(1,$1,$2,$3,null) as result', [offerId, digest, action]);
  await asA(async () => await assert.rejects(respond('accept'), { code: '42501' }));
  await asWorker(async () => {
    await assert.rejects(json('select public.t2c_read_offer_capability_v1(1,$1,$2) as result', [offerId, '0'.repeat(64)]), { code: 'P0002' });
    assert.equal((await json('select public.t2c_read_offer_capability_v1(1,$1,$2) as result', [offerId, digest])).status, 'sent');
    assert.deepEqual(await respond('accept'), { status: 'accepted' });
    assert.deepEqual(await respond('accept'), { status: 'accepted' });
    await assert.rejects(respond('decline'), { code: '23514' });
  });
  assert.equal((await db.query('select count(*)::int as count from workspace_internal.offer_response_audit')).rows[0].count, 1);
  assert.equal((await db.query("select status from public.candidates where id=1")).rows[0].status, 'Hired');
  assert.equal((await db.query("select count(*)::int as count from public.candidate_timeline where candidate_id=1 and event_type='offer_accepted'")).rows[0].count, 1);

  if (connect) {
    let concurrent;
    await asA(async () => { concurrent = await write('candidate.create', candidateFixture('optimistic-race')); });
    const clients = await Promise.all([connect(), connect()]);
    await Promise.all(clients.map(async (client) => {
      await client.query('set role authenticated');
      await client.query("select set_config('request.jwt.claims',$1,false),set_config('request.headers',$2,false)",
        [JSON.stringify({ sub: userA }), JSON.stringify({ 'x-workspace-id': workspaceA })]);
    }));
    const race = await Promise.allSettled(clients.map((client, index) => client.query(
      "select public.recruitment_write_v1('candidate.update',$1,$2,$3,$4::jsonb) as result",
      [randomUUID(), concurrent.id, concurrent.record_version, JSON.stringify({ branch: 'Fixture ' + index })],
    )));
    assert.equal(race.filter((attempt) => attempt.status === 'fulfilled').length, 1);
    assert.equal(race.find((attempt) => attempt.status === 'rejected').reason.code, '40001');
    let racedJob;
    await asA(async () => { racedJob = await enqueue(data('lease-race')); });
    await Promise.all(clients.map((client) => client.query('reset role; set role service_role')));
    await clients[0].query('begin');
    try {
      const claimed = await clients[0].query("select public.claim_async_job_v1('dataset_import') as result");
      assert.equal(claimed.rows[0].result.id, racedJob.id);
      const bypassed = await clients[1].query("select public.claim_async_job_v1('dataset_import') as result");
      assert.equal(bypassed.rows[0].result, null);
    } finally {
      await clients[0].query('commit');
    }
    console.log('Foundation native concurrent lease passed: second worker skips the locked job.');
    console.log('Foundation native concurrent edit passed: one committer and one stale-version rejection.');
  }
  console.log('Foundation rehearsal passed: scoped exports/documents, atomic versioned writes, archive, revocation, dataset lease recovery and effect reconciliation.');
}

module.exports = { rehearseFoundations };
