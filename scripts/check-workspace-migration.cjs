const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

async function check() {
  const toolRoot = process.argv[2];
  if (!toolRoot) throw new Error('Pass the isolated directory containing @electric-sql/pglite.');
  const { PGlite } = require(path.resolve(toolRoot, 'node_modules/@electric-sql/pglite'));
  const db = await PGlite.create();
  const user = '11111111-1111-4111-8111-111111111111';
  const workspace = '22222222-2222-4222-8222-222222222222';
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create role auth_fixture_admin;
      create schema auth authorization auth_fixture_admin;
      create table auth.users (id uuid primary key);
      alter table auth.users owner to auth_fixture_admin;
      alter default privileges for role postgres in schema public
        grant all on tables to anon, authenticated, service_role;
    `);
    const migrationsDir = path.resolve(__dirname, '../supabase/migrations');
    const migration = fs.readdirSync(migrationsDir).find((name) => name.endsWith('_workspace_identity.sql'));
    const sql = fs.readFileSync(path.join(migrationsDir, migration), 'utf8');
    await db.exec(sql);
    await db.exec(sql);
    await db.exec(`
      insert into auth.users values ('${user}');
      insert into public.workspaces (id, name) values ('${workspace}', 'Synthetic workspace');
      insert into public.workspace_memberships (user_id, workspace_id, role) values ('${user}', '${workspace}', 'viewer');
    `);
    const authorizationQuery = `
      select m.role from public.workspace_memberships m join public.workspaces w on m.workspace_id = w.id
      where m.user_id = '${user}' and m.status = 'active' and w.status = 'active'
    `;

    for (const role of ['anon', 'authenticated']) {
      await db.exec(`set role ${role}`);
      await assert.rejects(db.query(authorizationQuery), { code: '42501' });
      await assert.rejects(db.exec("update public.workspace_memberships set role = 'owner'"), { code: '42501' });
      await db.exec('reset role');
    }
    await db.exec('set role service_role');
    assert.deepEqual((await db.query(authorizationQuery)).rows, [{ role: 'viewer' }]);
    await assert.rejects(db.exec("update public.workspace_memberships set role = 'owner'"), { code: '42501' });
    await assert.rejects(db.query('select * from workspace_internal.workspace_changes'), { code: '42501' });
    await db.exec("reset role; update public.workspace_memberships set role = 'recruiter'; set role service_role;");
    assert.deepEqual((await db.query(authorizationQuery)).rows, [{ role: 'recruiter' }]);
    await db.exec("reset role; update public.workspaces set status = 'suspended'; set role service_role;");
    assert.deepEqual((await db.query(authorizationQuery)).rows, []);
    await db.exec("reset role; update public.workspaces set status = 'active'; update public.workspace_memberships set status = 'suspended'; set role service_role;");
    assert.deepEqual((await db.query(authorizationQuery)).rows, []);
    await db.exec("reset role; set role auth_fixture_admin; delete from auth.users; reset role;");
    assert.deepEqual((await db.query('select * from public.workspace_memberships')).rows, []);
    const rows = (await db.query(`
      select database_actor, operation, previous_state->>'role' as before, next_state->>'role' as after
      from workspace_internal.workspace_changes
      where relation_name = 'workspace_memberships' order by recorded_at
    `)).rows;
    assert.deepEqual(rows.map(({ operation }) => operation), ['INSERT', 'UPDATE', 'UPDATE', 'DELETE']);
    assert.deepEqual(rows[1], { database_actor: 'postgres', operation: 'UPDATE', before: 'viewer', after: 'recruiter' });
    assert.equal(rows[3].database_actor, 'auth_fixture_admin');
    console.log('Workspace SQL verified: default grants, role changes, suspension, private audit and Auth cascade.');
  } finally {
    await db.close();
  }
}

check().catch((error) => { console.error(error); process.exitCode = 1; });
