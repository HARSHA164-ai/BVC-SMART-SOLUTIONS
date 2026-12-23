# Functional Test Report

## Automated tests

| Test | Status | Evidence |
|---|---|---|
| `npm test` | PASS | 4 utility tests and JavaScript syntax checks pass. |
| `npm run test:rules` | PASS | 14 isolated Firestore Emulator tests pass. |
| Local public routes | PASS | Home, About, How to Use, Login, Register, and Check-in load. |
| Public navigation | PASS | Mobile menu open/Escape-close behavior passes. |
| Public responsive matrix | PASS | 320–1920px public-route browser checks show no overflow after the Check-in fix. |

## Emulator workflow coverage

| Workflow | Status |
|---|---|
| Same-batch Student session reads | PASS |
| Cross-batch Student denial | PASS |
| QR wrong token/batch/expiry/completed/duplicate denial | PASS |
| Scheduled-to-active transaction | PASS |
| Scheduled future-session editing | PASS |
| PC duplicate cross-session lock | PASS |
| Manual attendance | PASS |
| Attendance correction audit | PASS |
| Completion PC release/reuse | PASS |
| Marks ranges/history | PASS |
| Batch publication | PASS |
| Student registration mapping | PASS |
| Student batch/ID profile consistency | PASS |
| Atomic role profile change | PASS |

## Browser-blocked workflows

| Workflow | Status | Reason |
|---|---|---|
| Live Admin login/create/manage | BLOCKED | No authorized account. |
| Live Faculty login/session/attendance/PC/marks | BLOCKED | No authorized account. |
| Live Student registration/login/QR | BLOCKED | No authorized account or open live batch. |
| Actual CSV row download inspection | BLOCKED | No authorized records. |
| Authenticated responsive dashboard | BLOCKED | No authenticated browser session. |
| QR camera/scanner replay | BLOCKED | No valid live session or camera test credentials. |

No production records or accounts were created.
