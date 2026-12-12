const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { execFileSync, spawn } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const workspaceA = '11111111-1111-4111-8111-111111111111';
const workspaceB = '22222222-2222-4222-8222-222222222222';
const userA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const userB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const userC = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
async function openDatabase(testTools, native) {
  const packagePath = (name) => path.resolve(testTools, 'node_modules', name);
  if (!native) {
    const { PGlite } = require(packagePath('@electric-sql/pglite'));
    const { vector } = require(packagePath('@electric-sql/pglite-pgvector'));
    const db = await PGlite.create({ extensions: { vector } });
    return { db, close: () => db.close() };
  }

  assert.equal(process.platform, 'win32');
  const tmp = fs.realpathSync(os.tmpdir());
  const data = fs.mkdtempSync(path.join(tmp, 'vectorhire-t1c-pg-'));
  assert.equal(path.dirname(data), tmp);
  const bin = path.join(packagePath('@embedded-postgres/windows-x64'), 'native/bin');
  const { Client } = require(packagePath('pg'));
  const server = net.createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  const run = (exe, args) => execFileSync(path.join(bin, exe + '.exe'), args, { timeout: 40_000, stdio: 'pipe' });
  const clients = [];
  let postgres;
  const close = async () => {
    await Promise.all(clients.map((client) => client.end()));
    if (postgres && postgres.exitCode === null) {
      execFileSync(path.join(bin, 'pg_ctl.exe'), ['-D', data, '-m', 'fast', '-w', 'stop'], { timeout: 15_000, stdio: 'ignore' });
    }
    fs.rmSync(data, { recursive: true, force: true });
  };

  try {
    run('initdb', ['-D', data, '-U', 'postgres', '-A', 'trust', '-E', 'UTF8', '--no-locale']);
    const log = fs.openSync(path.join(data, 'test.log'), 'w');
    postgres = spawn(path.join(bin, 'postgres.exe'), ['-D', data, '-h', '127.0.0.1', '-p', String(port)], {
      stdio: ['ignore', log, log], windowsHide: true,
    });
    fs.closeSync(log);
    const connect = async () => {
      const client = new Client({ host: '127.0.0.1', port, user: 'postgres', database: 'postgres', connectionTimeoutMillis: 1000 });
      await client.connect();
      clients.push(client);
      return client;
    };
    let client;
    for (let attempt = 0; attempt < 60 && !client; attempt++) {
      try { client = await connect(); } catch (error) {
        if (postgres.exitCode !== null || attempt === 59) throw error;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    }
    return { db: { query: client.query.bind(client), exec: (sql) => client.query(sql) }, connect, close };
  } catch (error) {
    await close();
    throw error;
  }
}

async function rehearseWorkspace(testTools, args = [], verifyEvidence) {
  if (!testTools) throw Error('Pass the directory containing isolated PostgreSQL test dependencies.');
  const native = args.includes('--native-windows');
  const evidence = args.includes('--phase-e');
  const foundations = evidence || args.includes('--foundations');
  if (evidence && native) throw Error('Phase E rehearsal requires the PGlite pgvector fixture.');
  const { db, connect, close } = await openDatabase(testTools, native);
  try {
    await db.exec(
      "set timezone to 'UTC'; create role anon; create role authenticated; create role service_role bypassrls;" +
      "create schema auth; create table auth.users (id uuid primary key); grant usage on schema auth to authenticated, anon;" +
      "create function auth.jwt() returns jsonb language sql stable as $$ select nullif(current_setting('request.jwt.claims',true),'')::jsonb $$;" +
      "create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt()->>'sub')::uuid $$;" +
      "create schema storage; create table storage.buckets(id text primary key, public boolean);" +
      "create table storage.objects(id bigint primary key, bucket_id text not null);" +
      "insert into storage.buckets values ('documents',true),('fixture-other',true);" +
      "insert into storage.objects values (1,'documents'),(2,'fixture-other');" +
      "grant usage on schema storage to anon, authenticated; grant select on storage.objects to anon, authenticated;" +
      "alter table storage.buckets enable row level security; alter table storage.objects enable row level security;" +
      "grant select, update on storage.buckets to authenticated;" +
      "create policy legacy_bucket_access on storage.buckets for all using (true) with check (true);" +
      "create policy legacy_storage_read on storage.objects for select using (true);" +
      "alter default privileges in schema public grant all on tables to anon, authenticated, service_role;" +
      "alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;"
    );
    const dir = path.join(root, 'supabase/migrations');
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
    const enforcement = files.find((f) => f.endsWith('_workspace_tenant_enforcement.sql'));
    const migration = (name) => fs.readFileSync(path.join(dir, name), 'utf8');
    const sql = migration(enforcement);
    const contained = args.includes('--contained-baseline');
    const legacyRows = () => db.query(`select
      (select to_jsonb(c)-'workspace_id' from public.candidates c where id=-1) as candidate,
      (select to_jsonb(j)-'workspace_id' from public.job_descriptions j where id=-1) as job`);
    let baselineRows;
    await db.exec(fs.readFileSync(path.join(root, 'supabase/master_schema.sql'), 'utf8'));
    for (const name of files.filter((f) => f < enforcement)) {
      if (contained && name.endsWith('_workspace_identity.sql')) {
        await db.exec(`do $$
          declare rel record; cols text; policy record; routine record;
          begin
            for rel in select oid,relname from pg_class where relnamespace='public'::regnamespace and relkind='r' loop
              execute format('alter table public.%I enable row level security',rel.relname);
              execute format('revoke all on public.%I from public,anon,authenticated',rel.relname);
              select string_agg(quote_ident(attname), ',') into cols from pg_attribute
                where attrelid=rel.oid and attnum>0 and not attisdropped;
              execute format('revoke all (%s) on public.%I from public,anon,authenticated',cols,rel.relname);
              execute format('grant select on public.%I to service_role',rel.relname);
            end loop;
            for policy in select tablename,policyname from pg_policies where schemaname='public' loop
              execute format('drop policy %I on public.%I',policy.policyname,policy.tablename);
            end loop;
            revoke all on all sequences in schema public from public,anon,authenticated;
            for routine in select oid::regprocedure as signature from pg_proc
              where pronamespace='public'::regnamespace and proname in
                ('import_dataset_atomic','match_candidates_to_job','rollback_dataset_upload') loop
              execute format('revoke execute on function %s from public,anon,authenticated',routine.signature);
            end loop;
          end $$;
          insert into public.candidates(id,full_name,email) overriding system value values (-1,'Pre-migration record','historical@example.test');
          insert into public.job_descriptions(id,title,requirements) overriding system value values (-1,'Pre-migration job','Fixture');`);
        baselineRows = (await legacyRows()).rows;
        const snapshot = await db.query(`select relrowsecurity,
          has_any_column_privilege('authenticated',oid,'SELECT') as authenticated,
          has_any_column_privilege('anon',oid,'SELECT') as anon,
          has_table_privilege('service_role',oid,'SELECT') as service
          from pg_class where oid='public.candidates'::regclass`);
        assert.deepEqual(snapshot.rows, [{ relrowsecurity: true, authenticated: false, anon: false, service: true }]);
        assert.equal((await db.query("select to_regnamespace('workspace_internal') is null as absent")).rows[0].absent, true);
      }
      let contents = migration(name);
      // Native rehearsal uses the actual cache DDL. WASM additionally runs
      // the complete pgvector migration, including its matching function.
      if (native && name.startsWith('0010_')) {
        contents = contents.slice(contents.indexOf('-- 3. AI Evaluation Cache'), contents.indexOf('-- 5. pgvector'));
      }
      try { await db.exec(contents); } catch (error) { throw new Error('Migration failed: ' + name, { cause: error }); }
    }
    if (contained) {
      assert.deepEqual((await legacyRows()).rows, baselineRows);
      assert.equal((await db.query('select workspace_id from public.candidates')).rows[0].workspace_id, null);
    }

    async function fingerprint(table, id, client = db) {
      assert(['candidates', 'job_descriptions'].includes(table));
      const result = await client.query(
        "select encode(sha256(convert_to((to_jsonb(row_data) - 'workspace_id')::text, 'UTF8')), 'hex') as digest from public." +
        table + ' row_data where id = $1', [id],
      );
      return result.rows[0].digest;
    }

    async function assign(table, id, workspace, client = db, digest) {
      return client.query('select workspace_internal.apply_verified_record_ownership($1,$2,$3,$4,$5) as result',
        [table, id, workspace, 'fixture-attestation', digest ?? await fingerprint(table, id, client)]);
    }

    await db.query('insert into auth.users values ($1),($2),($3)', [userA, userB, userC]);
    await db.query("insert into public.workspaces (id,name) values ($1,'Fixture workspace A'),($2,'Fixture workspace B')", [workspaceA, workspaceB]);
    await db.query("insert into public.workspace_memberships (workspace_id,user_id,role) values ($1,$2,'recruiter'),($3,$4,'viewer')",
      [workspaceA, userA, workspaceB, userB]);
    await db.exec(
      "insert into public.candidates(full_name,email) values ('Fixture A','a@example.test'),('Fixture B','b@example.test'),('Quarantined','q@example.test');" +
      "insert into public.job_descriptions(title,requirements) values ('Job A','Private requirements A'),('Job B','Private requirements B'),('Race fixture','Fixture');" +
      "insert into public.job_match_results(candidate_id,job_description_id,match_percentage,reasoning) values (1,1,90,'Preserve historical narrative');"
    );
    await assign('candidates', 1, workspaceA);
    await assign('candidates', 2, workspaceB);
    await assign('job_descriptions', 1, workspaceA);
    await assign('job_descriptions', 2, workspaceB);

    // Dependency or role drift must abort the transaction and leave the hold.
    await db.exec('create view public.fixture_visible_candidate_view as select email from public.candidates; grant select on public.fixture_visible_candidate_view to authenticated;');
    await assert.rejects(db.exec(sql), /exposed dependent view/);
    await db.exec('rollback');
    await db.exec('drop view public.fixture_visible_candidate_view; grant service_role to authenticated;');
    await assert.rejects(db.exec(sql), /RLS-bypassing role/);
    await db.exec('rollback');
    await db.exec('revoke service_role from authenticated; alter table storage.buckets disable row level security;');
    await assert.rejects(db.exec(sql), /catalogs must both enforce RLS/);
    await db.exec('rollback');
    assert.equal((await db.query("select public from storage.buckets where id='documents'")).rows[0].public, true);
    await db.exec('alter table storage.buckets enable row level security');
    const before = (await db.query('select id, workspace_id from public.candidates order by id')).rows;
    await db.exec(sql);
    await db.exec(sql);
    assert.deepEqual((await db.query('select id, workspace_id from public.candidates order by id')).rows, before);
    const relationshipCount = await db.query("select count(*)::int as count from pg_constraint where conname like '%\\_ws\\_%\\_fk' and convalidated");
    assert.equal(relationshipCount.rows[0].count, 12);
    const archive = (await db.query('select reasoning, matched_skills, experience_match, education_match, recommendation, evaluated_at from public.job_match_results')).rows[0];
    assert.deepEqual(archive, { reasoning: 'Preserve historical narrative', matched_skills: null, experience_match: null,
      education_match: null, recommendation: null, evaluated_at: null });
    await assert.rejects(db.exec("update public.job_match_results set recommendation = 'Partial invented output'"), { code: '23514' });
    await db.exec("insert into public.job_match_results(candidate_id,job_description_id,match_percentage,matched_skills,experience_match,education_match,recommendation,evaluated_at) values (2,2,88,array['Fixture skill'],'Fixture experience','Fixture education','Fixture recommendation',now())");
    assert.equal((await db.query('select recommendation from public.job_match_results where candidate_id=2')).rows[0].recommendation, 'Fixture recommendation');

    async function role(roleName, user, workspace, action, anonymous = false) {
      await db.exec('set role ' + roleName);
      try {
        await db.query("select set_config('request.jwt.claims',$1,false), set_config('request.headers',$2,false)",
          [JSON.stringify({ sub: user, role: roleName, is_anonymous: anonymous }), JSON.stringify(workspace ? { 'x-workspace-id': workspace } : {})]);
        await action();
      } finally {
        await db.exec('reset role');
      }
    }

    const candidateIds = async () => (await db.query('select id from public.candidates order by id')).rows.map((r) => Number(r.id));
    await role('anon', null, workspaceA, async () => {
      await assert.rejects(candidateIds(), { code: '42501' });
      assert.equal((await db.query('select public.workspace_data_ready() as ok')).rows[0].ok, true);
      assert.deepEqual((await db.query('select id::int as id from storage.objects')).rows, [{ id: 2 }]);
    });

    await role('authenticated', userA, workspaceA, async () => {
      assert.deepEqual(await candidateIds(), [1]);
      assert.deepEqual((await db.query('select c.id::int as id from public.candidates c join public.job_descriptions j using(workspace_id)')).rows, [{ id: 1 }]);
      assert.deepEqual((await db.query('select workspace_id from public.workspace_memberships')).rows, [{ workspace_id: workspaceA }]);
      await assert.rejects(db.query('select email from public.candidates'), { code: '42501' });
      await assert.rejects(db.query('select * from public.job_match_results'), { code: '42501' });
      await assert.rejects(db.query("update public.workspace_memberships set role = 'owner'"), { code: '42501' });
      await assert.rejects(db.query("select public.import_dataset_atomic('a','b','append','[]'::jsonb)"), { code: '42501' });
      if (!native) await assert.rejects(db.query('select * from public.match_candidates_to_job(null::vector,0.5,1)'), { code: '42501' });
      assert.deepEqual((await db.query('select id::int as id from storage.objects')).rows, [{ id: 2 }]);
      assert.deepEqual((await db.query("update storage.buckets set public=true where id='documents' returning id")).rows, []);
    });

    await role('authenticated', userB, workspaceB, async () => {
      assert.deepEqual(await candidateIds(), [2]);
      await assert.rejects(db.query("update public.candidates set status = 'rejected' where id = 2"), { code: '42501' });
    });
    await role('authenticated', userB, workspaceA, async () => assert.deepEqual(await candidateIds(), []));
    await role('authenticated', userC, workspaceA, async () => assert.deepEqual(await candidateIds(), []));
    await role('authenticated', userA, null, async () => assert.deepEqual(await candidateIds(), []));
    await role('authenticated', userA, 'invalid', async () => assert.deepEqual(await candidateIds(), []));
    await role('authenticated', userA, workspaceA, async () => assert.deepEqual(await candidateIds(), []), true);

    await db.query("update public.workspace_memberships set status='suspended' where user_id=$1", [userA]);
    await role('authenticated', userA, workspaceA, async () => assert.deepEqual(await candidateIds(), []));
    await db.query('delete from public.workspace_memberships where user_id=$1', [userA]);
    await role('authenticated', userA, workspaceA, async () => assert.deepEqual(await candidateIds(), []));
    await db.query("insert into public.workspace_memberships(workspace_id,user_id,role) values ($1,$2,'recruiter')", [workspaceA, userA]);
    await db.query("update public.workspaces set status='suspended' where id=$1", [workspaceA]);
    await role('authenticated', userA, workspaceA, async () => assert.deepEqual(await candidateIds(), []));
    await db.query("update public.workspaces set status='active' where id=$1", [workspaceA]);

    await db.exec("grant update (status) on public.candidates to authenticated");
    await role('authenticated', userB, workspaceB, async () => {
      assert.deepEqual((await db.query("update public.candidates set status='rejected' where id=2 returning id")).rows, []);
    });
    await db.exec("revoke update (status) on public.candidates from authenticated");
    assert.equal((await db.query("select public from storage.buckets where id='documents'")).rows[0].public, false);
    await db.exec('create table public.fixture_post_migration_default(id bigint)');
    assert.equal((await db.query("select has_table_privilege('authenticated', 'public.fixture_post_migration_default', 'SELECT') as allowed")).rows[0].allowed, false);

    await db.exec("insert into public.candidates(full_name,email) select 'Fixture', 'fixture-'||i||'@example.test' from generate_series(1,4000) i; analyze public.candidates;");
    await role('authenticated', userA, workspaceA, async () => {
      const plan = (await db.query('explain (costs off) select id from public.candidates where workspace_id=$1 order by id limit 20', [workspaceA])).rows;
      assert(plan.some((line) => line['QUERY PLAN'].includes('candidates_workspace_key')));
      console.log(plan.map((line) => line['QUERY PLAN']).join('\n'));
    });


    if (args.includes('--candidate-reads') || args.includes('--domain-reads') || foundations) {
      const candidateSql = migration(files.find((name) => name.endsWith('_candidate_read_projection.sql')));
      const evaluation = {
        evaluationVersion: 2, score: 92, calibrated_score: 92, verdict: 'STRONG_HIRE',
        summary: 'Synthetic evidence', recommendation: 'Synthetic review',
        strengths: [], weaknesses: [], interviewQuestions: [],
        debate_transcript: ['ADVOCATE', 'SKEPTIC', 'HIRING_MANAGER'].map((agent) => ({
          agent, claim: 'Synthetic claim', evidence_citations: ['fixture.ts:L1'],
        })),
        claim_verification_matrix: [{ status: 'VERIFIED_IN_CODE', skill: 'Fixture skill', citation: 'fixture.ts:L1' }],
      };

      await db.query('update public.candidates set ai_score=100, ai_evaluation=$1::jsonb where id=1', [JSON.stringify(evaluation)]);
      await db.exec(candidateSql);
      await db.exec(candidateSql);
      assert.deepEqual((await db.query('select validated_evaluation_score from public.candidates where id=1')).rows,
        [{ validated_evaluation_score: 92 }]);
      await role('service_role', null, null, async () => {
        await db.query('update public.candidates set validated_evaluation_score=100 where id=1');
      });
      assert.deepEqual((await db.query('select validated_evaluation_score, ai_score::int from public.candidates where id=1')).rows,
        [{ validated_evaluation_score: 92, ai_score: 100 }]);
      const invalid = [
        { ...evaluation, evaluationVersion: 1 }, { ...evaluation, score: '92' }, { ...evaluation, overall_score: null },
        { ...evaluation, verdict: 'NO_HIRE' }, { ...evaluation, recommendation: String.fromCharCode(0x00a0) },
        { ...evaluation, debate_transcript: [null, ...evaluation.debate_transcript.slice(1)] },
        { ...evaluation, claim_verification_matrix: [{ status: 'MISSING', skill: 'Fixture', citation: 'Fixture' }] },
      ];
      for (const value of invalid) {
        const rejected = await db.query('select workspace_internal.validated_candidate_score_v2($1::jsonb) as score', [JSON.stringify(value)]);
        assert.equal(rejected.rows[0].score, null);
      }

      await db.query("insert into public.candidates(full_name,email,college,ai_score,ai_evaluation) " +
        "select 'Screen Fixture '||i, 'screen-'||i||'@example.test','Fixture College',100," +
        "case when i%2=0 then $1::jsonb else jsonb_build_object('evaluationVersion',1,'score',100) end " +
        "from generate_series(1,1200) i", [JSON.stringify(evaluation)]);
      await db.query("select workspace_internal.apply_verified_record_ownership('candidates',c.id,$1,'fixture-directory-batch'," +
        "encode(sha256(convert_to((to_jsonb(c) - 'workspace_id')::text, 'UTF8')), 'hex')) " +
        "from public.candidates c where c.email like 'screen-%'", [workspaceA]);

      const baselineStart = performance.now();
      const baseline = await db.query(
        "select id, full_name, email, college, branch, status, test_code, test_la, created_at, ai_score, ai_evaluation " +
        "from public.candidates where workspace_id=$1 and email like 'screen-%'", [workspaceA]);
      assert.equal(baseline.rows.length, 1200);
      console.log('Unbounded legacy-shaped fixture: ' + baseline.rows.length + ' rows, ' +
        Buffer.byteLength(JSON.stringify(baseline.rows)) + ' JSON bytes, ' + (performance.now() - baselineStart).toFixed(1) + ' ms');
      const list = async (search, page, limit, min = null) => (await db.query(
        "select public.candidate_directory_v1(p_search=>$1,p_page=>$2,p_limit=>$3,p_min_score=>$4,p_sort=>'ai_score') as result",
        [search, page, limit, min])).rows[0].result;

      await role('authenticated', userA, workspaceA, async () => {
        const started = performance.now();
        const first = await list('Screen Fixture', 1, 20, 1);
        console.log('Bounded SQL directory, warm fixture, single call: ' + (performance.now() - started).toFixed(1) + ' ms');
        const second = await list('Screen Fixture', 2, 20, 1);
        console.log('Bounded response: ' + first.candidates.length + ' rows, ' + Buffer.byteLength(JSON.stringify(first)) + ' JSON bytes');
        assert.equal(first.total, 600);
        assert.equal(second.total, 600);
        assert.equal(first.candidates.length, 20);
        assert(first.candidates.every((row) => row.ai_score === 92 && !('ai_evaluation' in row) && !('resume_url' in row)));
        assert(first.candidates.at(-1).id < second.candidates[0].id);
        const final = await list('Screen Fixture', 60, 20);
        assert.equal(final.total, 1200);
        assert(final.candidates.every((row) => row.ai_score === null));
        assert.deepEqual(await list('Screen Fixture', 61, 20), { total: 1200, candidates: [] });
        assert.deepEqual(await list('No such fixture', 1, 20), { total: 0, candidates: [] });
        await assert.rejects(list('Screen Fixture', 1001, 20), { code: '22023' });
        await assert.rejects(db.query('select resume_url from public.candidates where id=1'), { code: '42501' });
        assert.deepEqual((await db.query("select id::int from public.candidates where id in (1,2,3)")).rows, [{ id: 1 }]);
        const literals = (await db.query("select public.candidate_directory_v1(p_search=>'%') as result")).rows[0].result;
        assert.deepEqual(literals, { total: 0, candidates: [] });
        const bounded = (await db.query(
          "select public.candidate_directory_v1(p_status=>'applied',p_college=>'Fixture College',p_max_score=>92) as result"
        )).rows[0].result;
        assert.equal(bounded.total, 600);

        const query = candidateSql.split('$query$')[1]
          .replaceAll('%1$s', 'ai_score DESC NULLS LAST, id ASC')
          .replace(/\$([1-8])/g, (_, index) => '$' + index + '::' + ['uuid', 'text', 'text', 'text', 'integer', 'integer', 'integer', 'integer'][Number(index) - 1]);
        const plan = (await db.query('explain (analyze, buffers) ' + query,
          [workspaceA, 'Screen Fixture', null, null, 1, null, 20, 0])).rows.map((row) => row['QUERY PLAN']);
        console.log('Directory RPC inner statement plan: ' + plan.join('\n'));
        const detailPlan = (await db.query(
          'explain (analyze, buffers) select id, full_name from public.candidates where workspace_id=$1 and id=1',
          [workspaceA])).rows.map((row) => row['QUERY PLAN']);
        console.log('Scoped detail plan: ' + detailPlan.join('\n'));
      });
      await role('authenticated', userB, workspaceB, async () => {
        assert.deepEqual(await list('Screen Fixture', 1, 20), { total: 0, candidates: [] });
        assert.deepEqual((await db.query("select id::int from public.candidates where id=1")).rows, []);
      });
      await role('authenticated', userB, workspaceA, async () => await assert.rejects(list('Screen Fixture', 1, 20), { code: '42501' }));
      await role('anon', null, workspaceA, async () => await assert.rejects(list('Screen Fixture', 1, 20), { code: '42501' }));
      await db.query("update public.workspace_memberships set status='suspended' where user_id=$1", [userA]);
      await role('authenticated', userA, workspaceA, async () => await assert.rejects(list('Screen Fixture', 1, 20), { code: '42501' }));
      console.log('Candidate read SQL passed: 1,200 assigned synthetic records, 600 eligible scores, exact counts and workspace denial.');
    }

    if (args.includes('--domain-reads') || foundations) {
      const domainSql = migration(files.find((name) => name.endsWith('_workspace_domain_reads.sql')));
      await db.query("update public.workspace_memberships set status='active' where user_id=$1", [userA]);
      await db.exec(domainSql);
      await db.exec(domainSql);
      await db.exec("update public.candidates set status='Hired', cgpa=8 where id=1;" +
        "update public.candidates set college='College '||(id%20) where email like 'screen-%';" +
        "insert into public.job_descriptions(title,requirements,created_at) select 'Fixture listing '||i, 'Synthetic',now() from generate_series(1,1200) i;" +
        "insert into public.interviews(candidate_id,interviewer_name,scheduled_date) select 1,'Fixture interviewer', now()+interval '1 hour' from generate_series(1,1100);" +
        "insert into public.interviews(candidate_id,interviewer_name,scheduled_date) values (2,'Other workspace',now()+interval '1 hour'),(3,'Quarantined',now()+interval '1 hour');" +
        "insert into public.candidate_timeline(candidate_id,event_type,title,description) values " +
        "(1,'email_sent','Fixture','Private delivery claim'),(2,'interview_scheduled','Fixture','Private booking claim'),(3,'github_analyzed','Fixture','Quarantined');");
      for (const [table, predicate] of [
        ['job_descriptions', "title like 'Fixture listing %'"],
        ['interviews', 'candidate_id=1'],
        ['candidate_timeline', 'candidate_id=1'],
      ]) {
        await db.query("select workspace_internal.apply_verified_record_ownership($2,r.id,$1,'fixture-domain-reads'," +
          "encode(sha256(convert_to((to_jsonb(r) - 'workspace_id')::text, 'UTF8')), 'hex')) from public." + table + ' r where ' + predicate,
        [workspaceA, table]);
      }
      await assert.rejects(db.query("select workspace_internal.apply_verified_record_ownership('candidate_timeline',r.id,$1,'fixture-domain-reads'," +
        "encode(sha256(convert_to((to_jsonb(r) - 'workspace_id')::text, 'UTF8')), 'hex')) from public.candidate_timeline r where candidate_id=2",
      [workspaceA]), { code: '23503' });
      await db.query("select workspace_internal.apply_verified_record_ownership('candidate_timeline',r.id,$1,'fixture-domain-reads'," +
        "encode(sha256(convert_to((to_jsonb(r) - 'workspace_id')::text, 'UTF8')), 'hex')) from public.candidate_timeline r where candidate_id=2",
      [workspaceB]);
      await db.exec('analyze public.candidates; analyze public.interviews; analyze public.job_descriptions; analyze public.candidate_timeline;');

      const legacyStart = performance.now();
      const legacy = {
        candidates: (await db.query('select * from public.candidates where workspace_id=$1 order by created_at desc,id', [workspaceA])).rows,
        jobs: (await db.query('select * from public.job_descriptions where workspace_id=$1', [workspaceA])).rows,
        interviews: (await db.query('select * from public.interviews where workspace_id=$1', [workspaceA])).rows,
        timeline: (await db.query('select * from public.candidate_timeline where workspace_id=$1 order by created_at desc limit 15', [workspaceA])).rows,
      };
      console.log('T2b legacy-shaped fixture: four reads, ' + Buffer.byteLength(JSON.stringify(legacy)) +
        ' JSON bytes, ' + (performance.now() - legacyStart).toFixed(1) + ' ms');

      const page = async (resource, pageNumber = 1, limit = 20, search = null, status = null, candidate = null) =>
        (await db.query('select public.recruitment_page_v1($1,$2,$3,$4,$5,$6) as result',
          [resource, pageNumber, limit, search, status, candidate])).rows[0].result;
      const overview = async () => (await db.query('select public.recruitment_overview_v1() as result')).rows[0].result;

      await role('authenticated', userA, workspaceA, async () => {
        const first = await page('jobs', 1, 20, 'Fixture listing');
        const second = await page('jobs', 2, 20, 'Fixture listing');
        assert.equal(first.total, 1200);
        assert.equal(first.rows.length, 20);
        assert(first.rows.at(-1).id < second.rows[0].id);
        assert.deepEqual(Object.keys(first.rows[0]).sort(), ['created_at', 'id', 'title']);
        assert.deepEqual(await page('jobs', 61, 20, 'Fixture listing'), { rows: [], total: 1200 });
        assert.deepEqual(await page('jobs', 1, 20, '%'), { rows: [], total: 0 });
        assert.deepEqual((await db.query("select id::int from public.job_descriptions where id in (1,2,3)")).rows, [{ id: 1 }]);
        assert.equal((await db.query("select requirements from public.job_descriptions where id=1")).rows[0].requirements, 'Private requirements A');
        const scheduled = await page('interviews', 1, 20, null, 'scheduled', 1);
        assert.equal(scheduled.total, 1100);
        assert.equal(scheduled.rows.length, 20);
        assert(scheduled.rows.every((row) => row.candidate_id === 1 && !('interviewer_name' in row)));
        assert.deepEqual(await page('interviews', 1, 20, null, 'completed'), { rows: [], total: 0 });
        const events = await page('timeline', 1, 20, null, null, 1);
        assert.equal(events.total, 1);
        assert.equal(events.rows[0].event_type, 'email_sent');
        assert(!('description' in events.rows[0]));
        for (const id of [2, 3, 999999]) await assert.rejects(page('timeline', 1, 20, null, null, id), { code: 'P0002' });
        await assert.rejects(page('interviews', 1, 20, null, 'scheduled', 2), { code: 'P0002' });
        await assert.rejects(page('timeline', 1001), { code: '22023' });
        await assert.rejects(page('interviews', 1, 20, 'invalid'), { code: '22023' });
        await assert.rejects(db.query('select description from public.candidate_timeline'), { code: '42501' });
        await assert.rejects(db.query('select interviewer_name from public.interviews'), { code: '42501' });
        await assert.rejects(db.query('select * from public.job_match_results'), { code: '42501' });
        await assert.rejects(db.query("update public.interviews set status='completed' where id=1"), { code: '42501' });

        const start = performance.now();
        const summary = await overview();
        console.log('T2b overview fixture: one read, ' + Buffer.byteLength(JSON.stringify(summary)) +
          ' JSON bytes, ' + (performance.now() - start).toFixed(1) + ' ms');
        assert.equal(summary.jobs, 1201);
        assert.equal(summary.candidates.total, 1201);
        assert.equal(summary.candidates.hired, 1);
        assert.equal(summary.candidates.validated, 601);
        assert.equal(summary.candidates.average_score, 92);
        assert.equal(summary.candidates.average_cgpa, 8);
        assert.equal(summary.candidates.score_90, 601);
        assert.equal(summary.candidates.score_80, 0);
        assert.equal(summary.colleges.length, 12);
        assert.deepEqual(summary.interviews, { total: 1100, upcoming: 1100, next_seven_days: 1100 });

        const overviewPlanQuery = domainSql.slice(domainSql.indexOf('  with counts as ('), domainSql.indexOf('  return result;'))
          .replace('into result from counts', 'from counts').replaceAll('workspace_id = workspace', 'workspace_id = $1').trim();
        const pagePlan = (projection, relation, restriction, sort) => domainSql.split('$page$')[1]
          .replaceAll('%1$s', projection).replaceAll('%2$I', relation).replaceAll('%3$s', restriction)
          .replaceAll('%4$I', sort).replaceAll('$5', '$4::int').replaceAll('$6', '$5::int');
        const scopedInterview = pagePlan('id, candidate_id, scheduled_date, duration_minutes, status', 'interviews',
          'status = $2::text and candidate_id = $3::bigint', 'scheduled_date');
        const scopedTimeline = pagePlan('id, candidate_id, created_at, event_type', 'candidate_timeline',
          '$2::text is null and candidate_id = $3::bigint', 'created_at');
        const jobs = pagePlan('id, title, created_at', 'job_descriptions',
          'strpos(lower(title), lower($2::text)) > 0 and $3::bigint is null', 'created_at');
        console.log('T2b list payload bytes: jobs=' + Buffer.byteLength(JSON.stringify(first)) +
          ', interviews=' + Buffer.byteLength(JSON.stringify(scheduled)) + ', timeline=' + Buffer.byteLength(JSON.stringify(events)));
        for (const [label, statement, parameters] of [
          ['overview', overviewPlanQuery, [workspaceA]],
          ['jobs page', jobs, [workspaceA, 'Fixture listing', null, 20, 0]],
          ['interview page', scopedInterview, [workspaceA, 'scheduled', 1, 20, 0]],
          ['timeline page', scopedTimeline, [workspaceA, null, 1, 20, 0]],
          ['job detail', 'select id, title, created_at, requirements from public.job_descriptions where workspace_id=$1 and id=1', [workspaceA]],
        ]) {
          const plan = (await db.query('explain (analyze, buffers) ' + statement, parameters)).rows.map((row) => row['QUERY PLAN']);
          console.log('T2b ' + label + ' inner statement plan: ' + plan.join('\n'));
        }
      });
      await role('authenticated', userB, workspaceB, async () => {
        const events = await page('timeline');
        assert.equal(events.total, 1);
        assert.equal(events.rows[0].candidate_id, 2);
        await assert.rejects(page('timeline', 1, 20, null, null, 1), { code: 'P0002' });
        const summary = await overview();
        assert.equal(summary.candidates.total, 1);
        assert.equal(summary.candidates.validated, 0);
        assert.equal(summary.candidates.average_score, null);
        assert.equal(summary.interviews.total, 0);
      });
      await role('anon', null, workspaceA, async () => await assert.rejects(overview(), { code: '42501' }));
      await role('authenticated', userB, workspaceA, async () => await assert.rejects(page('jobs'), { code: '42501' }));
      await db.query("update public.workspace_memberships set status='suspended' where user_id=$1", [userA]);
      await role('authenticated', userA, workspaceA, async () => await assert.rejects(overview(), { code: '42501' }));
      await db.query("delete from public.workspace_memberships where user_id=$1", [userA]);
      await role('authenticated', userA, workspaceA, async () => await assert.rejects(page('jobs'), { code: '42501' }));
      console.log('T2b SQL passed: workspace metrics, bounded related reads, parent checks, field restrictions and historical match hold.');
    }

    if (foundations) {
      const { rehearseFoundations } = require('./workspace-foundations-rehearsal.cjs');
      await rehearseFoundations({ db, connect, role, userA, userB, workspaceA, workspaceB, files, migration });
    }

    if (evidence) {
      const { rehearseEvidence } = require('./workspace-evidence-rehearsal.cjs');
      const fixture = { db, role, userA, userB, workspaceA, workspaceB };
      await rehearseEvidence({ ...fixture, files, migration, extensionsSchema: args.includes('--phase-e-extensions') });
      await verifyEvidence?.(fixture);
    }

    if (contained) {
      const [original] = baselineRows;
      const [final] = (await legacyRows()).rows;
      for (const kind of ['candidate', 'job']) {
        assert(final[kind], 'Migrated legacy ' + kind + ' must still exist');
        for (const [field, value] of Object.entries(original[kind])) assert.deepEqual(final[kind][field], value);
      }
      assert.deepEqual((await db.query(`select
        (select workspace_id from public.candidates where id=-1) as candidate,
        (select workspace_id from public.job_descriptions where id=-1) as job`)).rows,
        [{ candidate: null, job: null }]);
      await role('authenticated', userA, workspaceA, async () => {
        assert.deepEqual((await db.query('select id from public.candidates where id=-1')).rows, []);
      });
      console.log('Containment baseline rehearsal preserved pre-migration candidate and job records in quarantine.');
    }

    if (connect) {
      const first = await connect();
      const second = await connect();
      const digest = await fingerprint('job_descriptions', 3);
      await first.query('begin');
      await assign('job_descriptions', 3, workspaceA, first, digest);
      const pid = (await second.query('select pg_backend_pid() as pid')).rows[0].pid;
      const pending = assign('job_descriptions', 3, workspaceB, second, digest);
      // Observe a real second backend waiting on the transaction's row lock.
      let observed = false;
      for (let attempt = 0; attempt < 30; attempt++) {
        const result = await db.query('select cardinality(pg_blocking_pids($1)) > 0 as blocked', [pid]);
        if (result.rows[0].blocked) { observed = true; break; }
        await new Promise((resolve) => setTimeout(resolve, 30));
      }
      await first.query('rollback');
      assert.equal((await pending).rows[0].result, 'assigned');
      assert(observed);
      assert.deepEqual((await db.query("select workspace_id from workspace_internal.verified_record_ownership where relation_name='job_descriptions' and record_id=3")).rows, [{ workspace_id: workspaceB }]);
      await assert.rejects(assign('job_descriptions', 3, workspaceA, first, digest), { code: '23514' });
      console.log('Native concurrency passed: row-lock wait observed, first transaction rolled back, second assigned, conflicting retry denied.');
    }
    console.log('Tenant rehearsal passed (' + (native ? 'native PostgreSQL, relational chain' : 'PGlite, full pgvector chain') + ').');
  } finally {
    await close();
  }
}

module.exports = { rehearseWorkspace };

if (require.main === module) {
  rehearseWorkspace(process.argv[2], process.argv.slice(3)).catch((error) => {
    console.error(error.message, error.code ?? '', error.detail ?? '', error.cause?.message ?? '');
    process.exitCode = 1;
  });
}
