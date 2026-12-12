import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('identity module dependency direction', () => {
  it('keeps the shared workspace contract free of framework and data dependencies', () => {
    const contract = readFileSync('lib/workspaces/access.ts', 'utf8');
    expect(contract).not.toMatch(/^(?:import|export\s+.+\s+from)\s/m);
  });

  it('keeps the authorization service independent of Next, Nest and recruiting persistence', () => {
    const service = readFileSync('lib/workspaces/server-access.ts', 'utf8');
    const imports = [...service.matchAll(/from ['"]([^'"]+)['"]/g)].map((match) => match[1]);
    expect(imports.sort()).toEqual(['./access', './database-error', '@supabase/supabase-js']);
    expect(readFileSync('lib/workspaces/database-error.ts', 'utf8')).not.toMatch(/^(?:import|export\s+.+\s+from)\s/m);
  });
});
