# ADR 0001 · Server-owned workspace identity

Status · Implemented locally, pending milestone review and staging.

A valid Supabase session identifies a subject. At request time the shared resolver reads that subject’s active membership and active workspace using server-controlled data. The workspace header or saved cookie is a selection hint. Requests for unknown, revoked or suspended membership fail closed. Multiple memberships require an explicit selection. Role changes take effect on the next authorization lookup.

Next and Nest use the shared policy through framework adapters. Membership administration is currently an operator database action. The application runtime has read privileges for the identity tables only. A trigger records membership and workspace changes in a private schema. Its narrowly scoped security-definer function is needed to record cascaded Auth user deletion without granting the Auth role audit-table access. Execution and schema access are revoked from client roles. The audit identifies the SQL role, which excludes a human identity when operators share a database role.

The local fixture option requires development mode and a loopback database. Hosted legacy recruiting APIs remain restricted while ownership is established. The public synthetic tour has no recruiter identity. The identity endpoint and memberships do not authorize arbitrary existing domain records.

Rejected alternatives include trusting user-editable metadata, assigning a default workspace to existing records, and allowing legacy table-wide access to any authenticated member. Service extraction adds no benefit to this decision.
