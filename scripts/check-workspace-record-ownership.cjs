const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const migrations = path.join(root, 'supabase/migrations');
const workspaceA = '11111111-1111-4111-8111-111111111111';
const workspaceB = '22222222-2222-4222-8222-222222222222';
const suspended = '33333333-3333-4333-8333-333333333333';
const resources = [
  'dataset_uploads', 'candidates', 'job_descriptions', 'interviews', 'offer_letters',
  'job_match_results', 'email_logs', 'candidate_timeline', 'workflow_audit_logs',
  'sourced_prospects', 'agent_evaluation_traces', 'ai_evaluation_cache', 'github_intelligence_cache',
];

async function run() {
  const tools = process.argv[2];
  if (!tools) throw new Error('Pass the external directory containing PGlite and its pgvector extension.');
  const { PGlite } = require(path.resolve(tools, 'node_modules/@electric-sql/pglite'));
  const { vector } = require(path.resolve(tools, 'node_modules/@electric-sql/pglite-pgvector'));
  const db = await PGlite.create({ extensions: { vector } });
  const statements = fs.readdirSync(migrations).filter((name) => name.endsWith('.sql')).sort();
  const ownership = statements.find((name) => name.endsWith('_workspace_record_ownership.sql'));
  assert(ownership.endsWith('_workspace_record_ownership.sql'));
  const migration = (name) => fs.readFileSync(path.join(migrations, name), 'utf8');

  async function asRole(role, action) {
    await db.exec('set role ' + role);
    try { await action(); } finally { await db.exec('reset role'); }
  }

  async function apply(resource, id, workspace = workspaceA, evidence = 'fixture-review-01', reviewedFingerprint) {
    if (!reviewedFingerprint && resources.includes(resource)) {
      const snapshot = await db.query(
        "select encode(sha256(convert_to((to_jsonb(record) - 'workspace_id')::text, 'UTF8')), 'hex') as fingerprint " +
        'from public.' + resource + ' record where id = $1', [id]
      );
      reviewedFingerprint = snapshot.rows[0]?.fingerprint;
    }
    return db.query('select workspace_internal.apply_verified_record_ownership($1,$2,$3,$4,$5) as result',
      [resource, id, workspace, evidence, reviewedFingerprint ?? '0'.repeat(64)]);
  }

  async function sourceSnapshot() {
    const result = {};
    for (const resource of resources) {
      const query = await db.query('select to_jsonb(record) - $1 as data from public.' + resource + ' record order by id', ['workspace_id']);
      result[resource] = query.rows;
      assert(result[resource].length > 0, 'Missing fixture for ' + resource);
    }
    return result;
  }

  try {
    await db.exec(
      "set timezone to 'UTC'; create role anon; create role authenticated; create role service_role bypassrls;" +
      "create schema auth; create table auth.users (id uuid primary key);" +
      "alter default privileges in schema public grant all on tables to anon, authenticated, service_role;" +
      "alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;"
    );
    await db.exec(fs.readFileSync(path.join(root, 'supabase/master_schema.sql'), 'utf8'));
    for (const name of statements.filter((name) => name < ownership)) {
      try { await db.exec(migration(name)); } catch (error) {
        throw new Error('Baseline migration failed: ' + name, { cause: error });
      }
    }

    await db.exec(
      "insert into public.workspaces (id, name, status) values " +
      "('" + workspaceA + "','Fixture A','active'),('" + workspaceB + "','Fixture B','active')," +
      "('" + suspended + "','Fixture suspended','suspended');" +
      "insert into public.dataset_uploads (dataset_name, uploaded_by, mode) values ('Fixture batch','unverified@example.test','append');" +
      "insert into public.candidates (full_name,email,dataset_id) values " +
      "('Fixture A','a@example.test',1),('Fixture B','b@example.test',null),('Fixture unknown','unknown@example.test',null);" +
      "insert into public.job_descriptions (title, requirements) values ('Fixture role A','Requirements A'),('Fixture role B','Requirements B');" +
      "insert into public.interviews (candidate_id, interviewer_name, scheduled_date, duration_minutes) values (1,'Fixture interviewer',now(),30);" +
      "insert into public.offer_letters (candidate_id,token,role_title,annual_salary,start_date,expiration_date) values (1,'fixture-only-token','Fixture role',100,current_date,now()+interval '1 day');" +
      "insert into public.job_match_results (candidate_id,job_description_id,match_percentage,reasoning) values (1,1,90,'Fixture'),(1,2,92,'Fixture');" +
      "insert into public.email_logs (candidate_id, recipient_email, email_type, subject, status) values " +
      "(1,'a@example.test','assessment','Fixture attempt','sent'),(null,'missing@example.test','assessment','Fixture orphan','failed');" +
      "insert into public.candidate_timeline (candidate_id,event_type,title) values (1,'fixture','Fixture timeline');" +
      "insert into public.workflow_audit_logs (candidate_id,from_stage,to_stage) values (1,'Applied','Reviewing');" +
      "insert into public.sourced_prospects (job_description_id,github_username,profile_url,personalized_email_draft,candidate_id) values " +
      "(1,'fixture-profile','https://example.test/profile','Fixture draft',1),(null,'unlinked-profile','https://example.test/unlinked','Fixture draft',null);" +
      "insert into public.agent_evaluation_traces (candidate_id,job_description_id,verdict,calibrated_score) values " +
      "(1,1,'LEAN_HIRE',76),(null,null,'NO_HIRE',15);" +
      "insert into public.ai_evaluation_cache (content_hash,candidate_id,overall_score,scorecard,expires_at) values ('fixture-hash',1,94,'{}',now()+interval '1 day');" +
      "insert into public.github_intelligence_cache (profile_hash,username,score,intelligence,expires_at) values ('fixture-profile-hash','fixture-profile',99,'{}',now()+interval '1 day');" +
      "grant select (email) on public.candidates to authenticated;" +
      "grant execute on function public.import_dataset_atomic(text,text,text,jsonb) to authenticated;"
    );
    const before = await sourceSnapshot();
    await db.exec(migration(ownership));
    for (const resource of resources) {
      assert.equal(Number((await db.query('select count(*) as total from public.' + resource + ' where workspace_id is not null')).rows[0].total), 0);
    }

    for (const role of ['anon', 'authenticated']) {
      await asRole(role, async () => {
        for (const resource of resources) {
          await assert.rejects(db.query('select * from public.' + resource), { code: '42501' });
        }
        await assert.rejects(db.query('select email from public.candidates'), { code: '42501' });
        assert.equal((await db.query("select has_function_privilege(current_user, 'public.import_dataset_atomic(text,text,text,jsonb)', 'EXECUTE') as allowed")).rows[0].allowed, false);
        assert.equal((await db.query("select has_function_privilege(current_user, 'public.match_candidates_to_job(vector,double precision,integer)', 'EXECUTE') as allowed")).rows[0].allowed, false);
        await assert.rejects(db.query("select nextval(pg_get_serial_sequence('public.candidates','id'))"), { code: '42501' });
      });
    }

    await db.exec('grant select on public.candidates to authenticated');
    await asRole('authenticated', async () => {
      // Simulate a future accidental grant. The restrictive policy still enters
      // the query even in the presence of legacy permissive policies.
      assert.deepEqual((await db.query('select id from public.candidates')).rows, []);
    });
    await db.exec('revoke select on public.candidates from authenticated');

    await assert.rejects(apply('candidates', 1), { code: '23503' }); // Dataset is still unassigned.
    await assert.rejects(apply('interviews', 1), { code: '23503' }); // Candidate is still unassigned.
    await assert.rejects(apply('jobs', 1), { code: '22023' });
    await assert.rejects(apply('job_descriptions', 99), { code: 'P0002' });
    await assert.rejects(apply('job_descriptions', 1, suspended), { code: '23503' });
    await assert.rejects(apply('job_descriptions', 1, workspaceA, '  '), { code: '22023' });
    await assert.rejects(apply('job_descriptions', 1, workspaceA, 'fixture-review-01', 'f'.repeat(64)), { code: '23514' });
    assert.deepEqual((await db.query('select record_id from workspace_internal.verified_record_ownership')).rows, []);

    await asRole('service_role', async () => {
      assert.equal((await db.query('select count(*) as total from public.candidates')).rows[0].total, 3);
      await assert.rejects(apply('candidates', 1), { code: '42501' });
      await assert.rejects(db.query('update public.candidates set workspace_id = $1 where id = 1', [workspaceA]), { code: '42501' });
    });
    await assert.rejects(db.query('update public.candidates set workspace_id = $1 where id = 3', [workspaceA]), { code: '42501' });
    assert.deepEqual((await apply('dataset_uploads', 1)).rows, [{ result: 'assigned' }]);
    await apply('candidates', 1);
    await apply('candidates', 2, workspaceB);
    await apply('job_descriptions', 1);
    await apply('job_descriptions', 2, workspaceB);
    for (const resource of ['interviews', 'offer_letters', 'candidate_timeline', 'workflow_audit_logs',
      'email_logs', 'job_match_results', 'sourced_prospects', 'agent_evaluation_traces']) {
      await apply(resource, 1);
    }

    assert.deepEqual((await apply('candidates', 1)).rows, [{ result: 'already_assigned' }]);
    await assert.rejects(apply('candidates', 1, workspaceB), { code: '23514' });
    await assert.rejects(apply('candidates', 1, workspaceA, 'other-fixture-review'), { code: '23514' });
    await assert.rejects(apply('job_match_results', 2), { code: '23503' });
    await assert.rejects(apply('email_logs', 2), { code: '23503' });
    await assert.rejects(apply('agent_evaluation_traces', 2), { code: '23503' });
    await assert.rejects(apply('sourced_prospects', 2), { code: '23503' });
    await assert.rejects(apply('ai_evaluation_cache', 1), { code: '22023' });
    await assert.rejects(apply('github_intelligence_cache', 1), { code: '22023' });
    await assert.rejects(db.query('update public.candidates set workspace_id = null where id = 1'), { code: '23514' });
    await assert.rejects(db.query('update public.interviews set candidate_id = 2 where id = 1'), { code: '23503' });

    const ledger = await db.query("select count(*) as total, count(*) filter (where verified_by = 'postgres') as verified from workspace_internal.verified_record_ownership");
    assert.deepEqual(ledger.rows, [{ total: 13, verified: 13 }]);

    // Applying checked-in DDL again must not touch historical payloads or undo
    // reviewed assignments. No distributed staging or production access.
    await db.exec(migration(ownership));
    assert.deepEqual((await apply('candidates', 1)).rows, [{ result: 'already_assigned' }]);
    assert.deepEqual(await sourceSnapshot(), before);
    const payloadCount = Object.values(before).reduce((total, records) => total + records.length, 0);
    assert.equal(payloadCount, 20);
    assert.equal(payloadCount - ledger.rows[0].total, 7);
    console.log('Synthetic records: 20 preserved, 13 reviewed assignments, 7 quarantined.');
    console.log('Ownership migration passed: ordered schema with pgvector; 13 resource families; verified-only, idempotent assignment; cross-workspace, orphan, privilege, and payload preservation checks.');
  } finally {
    await db.close();
  }
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
