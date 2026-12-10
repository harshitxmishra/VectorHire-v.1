# Dependency graph

```mermaid
flowchart LR
 C[Contain public access] --> T1[Workspace identity and ownership]
 I[Immediate AI integrity restriction] --> E[Evidence pipeline]
 T1 --> T2[Scoped reads by capability]
 T2 --> T3[Workflow writes by capability]
 T3 --> T4[Owned async jobs and effects]
 C --> RP[Production recovery and promotion]
 RI[Inventory and reproducible build] --> RP
 TC[Workspace and API contract] --> T1
 T4 --> E
 T4 --> U[Recruiter workflow]
 E --> U
 T4 --> P[Pilot rehearsal and sign-off]
 RP --> P
 U --> P
 D[Isolated synthetic demo] --> M[Marketing gate]
 U --> M
 AS[Agensi isolation spike] --> AP[Exact package and examples]
 AP --> AT[Approved limited live proof]
 AT --> AG[Host matrix and wider release gate]
```

**Critical path to pilot** · Contain production, implement workspace policy, validate evidence and human decisions, then rehearse production-like operations. The release recovery path joins before pilot sign-off.

**Parallel work** · Backend inventory and build reproducibility, contract design, AI fixtures, synthetic demo accessibility and the independent marketplace spike. Frontend may build against synthetic contracts while backend migrations proceed. Read-only incident scoping runs alongside remediation planning. Skill readiness may progress independently as long as the package shares no candidate data or recruiting credentials.

**Integration points** · Freeze the workspace claim, resource identifiers, job status and error envelope after a compatibility inventory. Freeze evidence and approval schemas before UI integration. Keep stable views and routes during additive migrations, and remove legacy routes after client migration and observed use clears.

Corresponding T2–T4 slices can progress before every other resource is migrated. Production promotion of I requires separate approval and runs alongside containment work. The synthetic tour can pass its marketing gate on a public-only surface while hiring remains restricted.
