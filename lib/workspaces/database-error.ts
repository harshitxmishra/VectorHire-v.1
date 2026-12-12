export function isIncompatibleWorkspaceSchema(code: string | undefined): boolean {
  return ['42P01', '42703', '42883', 'PGRST200', 'PGRST202', 'PGRST204', 'PGRST205'].some((value) => value === code);
}

export const WORKSPACE_SCHEMA_UNAVAILABLE = 'Workspace database schema is incompatible with this application version.';
