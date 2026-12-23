# Security Audit Report

## Status

**Isolated security status:** PASS for the tested rule behavior.  
**Production security status:** BLOCKED because deployed rules and live records were not inspected.

## Verified controls

- Student session reads are limited to same-batch sessions.
- `session_secrets` and `session_codes` are denied to Students.
- QR check-in validates batch, active status, end time, token hash, expiry, identity, and duplicate state.
- Attendance correction is atomic with a matching audit record.
- Marks history must match the complete post-write marks record.
- PC allocations use transaction locks and preserve allocation history on release.
- Student ID reservations reject duplicate existing documents.
- Student batch changes require paired `users` and `students` post-write state.
- Atomic role changes require a matching Student or Faculty profile.
- Confirmation and report UI values use HTML escaping.
- CSV formula-leading values are neutralized.

## Remaining limitations

| Severity | Issue | Status |
|---|---|---|
| P0 | QR screenshots remain shareable bearer credentials | NOT SOLVED / no trusted backend |
| P1 | Production rules not verified/deployed | BLOCKED |
| P1 | Firebase Auth deletion not browser-implemented | BLOCKED / trusted process required |
| P1 | Legacy Student-ID reservations may lack history | MIGRATION BLOCKED |
| P1 | No trusted background lifecycle scheduler | SPARK ARCHITECTURAL LIMITATION |
| P2 | Unbounded collection reads | REMAINING |
| P2 | No realtime listeners | REMAINING |

## Role escalation

The UI prevents changing one's own role and the rules preserve role profiles. Emulator coverage passes atomic Student/Faculty role profile creation.

Changing a role alone in an unpaired direct write is still denied or rejected for Student batch consistency and Faculty profile presence by the current rules. Role profiles must be created in a trusted Admin workflow.

## QR limitations

The browser creates the raw QR bearer token and stores only its hash. Rules prevent untrusted reads and enforce replay/expiry constraints, but cannot prove physical presence or prevent a valid screenshot from being forwarded.
