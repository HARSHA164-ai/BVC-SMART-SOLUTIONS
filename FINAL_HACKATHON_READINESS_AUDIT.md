# BVC Smart Solution - Second Complete Functional Audit

**Audit date:** 2026-12-23  
**Audit mode:** Read-only source, browser, rules, utility, and Emulator review  
**Overall verdict:** NOT READY for an authenticated real-data hackathon demonstration

## Post-audit implementation update (2026-12-23)

This report was read-only, but a later implementation pass resolved several findings it identified:

- Admin role changes now create matching Student/Faculty profiles in the same atomic batch.
- Confirmation dialogs now accept contextual action labels.
- Scheduled sessions can be edited by assigned Faculty under Rules.
- Student navigation now includes Lab Sessions.
- QR Check-in scanner video is constrained for 320px layouts.
- Session codes now use `crypto.getRandomValues()` instead of `Math.random()`.

`npm test` passes 4 utility tests and `npm run test:rules` passes 14 Emulator tests. Authenticated live workflows and real exports remain BLOCKED.

## 1. Executive summary

The public application is reachable and its public pages, invalid-login handling, unauthenticated dashboard redirects, and public mobile navigation worked in browser checks. The isolated Firestore rules suite passes 12 tests and the utility suite passes 3 tests.

The project is still not certified for a live real-data demo. There are no authorized Admin, Faculty, or Student accounts supplied for this audit, and the production Firestore dataset was not read or modified. The live registration page currently offers no open batches, so student registration cannot be completed until a live batch is configured. Authenticated dashboards, CSV exports, session workflows, PC allocation, and role-management actions remain unverified against real or isolated browser test accounts.

The repository worktree contains previous Agent modifications and is not a clean baseline. This audit did not modify source, Firestore data, deployment configuration, or GitHub state.

## 2. Repository revision and worktree

- Branch: `main`
- HEAD: `f1e6e93a190e23067462b831c9c9a3f8ba6548e5`
- Initial worktree evidence: no reset or cleanup was performed.
- Modified tracked files: `HACKATHON_READINESS_AUDIT.md`, `README.md`, `firestore.rules`, `js/admin.js`, `js/faculty.js`, `js/student.js`, `js/utils.js`, `package.json`
- Untracked files: `tests/`
- No commit, push, deployment, production record change, or source fix was made during this second audit.

## 3. Overall readiness verdict

**NOT READY / NOT CERTIFIED**

The project has a usable public shell and a strong isolated security test baseline, but mandatory end-to-end role workflows, real CSV exports, production rule deployment verification, and authenticated dashboard behavior are not proven.

## 4. Updated category scores

| Category | Score | Basis |
|---|---:|---|
| Public UI and navigation | 82/100 | Live public pages load; invalid-login and role redirect behavior passes; mobile public menu opens/closes with Escape. |
| Security and data integrity | 78/100 | Twelve isolated rules tests pass, but deployed production rules/data and authenticated browser workflows are unverified. |
| Core role workflows | 35/100 | Source implementations exist, but no authorized live or Emulator browser accounts exercised complete workflows. |
| Session and QR lifecycle | 55/100 | Rules and selected Emulator tests pass; browser end-to-end activation, check-in, and background transitions are unverified. |
| PC allocation | 55/100 | Rules and one allocation-lock Emulator test pass; real concurrent browser behavior is untested. |
| Observation marks | 55/100 | Rules and marks-history Emulator tests pass; real Firestore/student browser behavior is untested. |
| Reports and CSV | 45/100 | Export mapping and utility tests pass; no real authorized CSV file was downloaded and inspected. |
| Responsive UI | 72/100 | Public routes were checked in browser runs and no document overflow was observed; authenticated dashboards remain blocked. |
| Accessibility | 58/100 | Public navigation and custom dialogs have some semantics/focus behavior; a full screen-reader/keyboard audit was not performed. |
| Performance and scale | 40/100 | No pagination, realtime listener, load measurement, or Lighthouse evidence is available. |
| Deployment confidence | 35/100 | Vercel public pages load, but target Firestore rules, indexes, accounts, live data, and exports are unverified. |

## 5. Previous audit finding comparison

| Finding / original severity | Previous status | Current status | Test evidence | Remaining issue |
|---|---|---|---|---|
| Student-readable QR nonce and session codes | FIXED AND VERIFIED in Emulator | PASS | Emulator denies Student reads and wrong-batch/expired/completed/duplicate check-ins. | Bearer token/screenshot sharing remains. No trusted physical-presence verification. |
| Faculty/Student record scope | FIXED AND VERIFIED in Emulator | PASS | Same-batch and cross-batch Student tests; assigned Faculty attendance query test pass. | Authenticated browser data not exercised. |
| Attendance correction audit and immutable identity | FIXED AND VERIFIED in Emulator | PASS | Unauthorized direct correction and valid atomic audit tests pass. | Manual role UI and live audit history remain blocked. |
| Scheduled-session activation | FIXED AND VERIFIED in rules path | PASS | Scheduled-to-active transaction passes Emulator. | Browser session creation and guaranteed background transition remain unverified. |
| PC allocation and release | FIXED AND VERIFIED in rules path | PASS | Second-session allocation denial and release/reuse tests pass. | Concurrent browser transactions and live PC data remain unverified. |
| Observation marks and history | FIXED AND VERIFIED in rules path | PASS | Range, blank, complete-history, and completed-session tests pass. | Authenticated marks entry/export remain unverified. |
| Batch/profile/Student-ID mapping | FIXED AND VERIFIED in selected Emulator tests | PASS | 12-test suite includes paired registration, batch publication, one-sided update denial, and ID reservation collision denial. | Legacy records without reservation documents need migration/inventory. |
| CSV formula injection and report search | FIXED AND VERIFIED by unit tests | PASS | Formula escaping, quoting, ordinary text, and report filtering tests pass. | Real authorized downloaded rows not inspected. |
| External-origin QR redirect | FIXED in source | FIXED BUT NOT VERIFIED in browser QR camera flow | Same-origin validation exists in `js/qr-scanner.js`. | Camera/scanner end-to-end test blocked. |
| Linked User Management profile editing | FIXED in source | PARTIALLY FIXED | Atomic batch edits and reservation rules are Emulator-tested. | Role changes do not atomically create missing role profiles; Auth deletion remains manual. |
| Admin dashboard/Analytics placeholders | FIXED in source | FIXED BUT NOT VERIFIED | Error/snapshot labels and source wiring are visible. | No authenticated live dashboard data was available. |
| Dynamic icons and dialogs | FIXED in source | FIXED BUT NOT VERIFIED | Shell and mutation observer render Lucide; dialogs have focus handling. | Authenticated dynamic sections and assistive-technology behavior remain untested. |
| Collection scale/realtime/scheduler | PARTIALLY FIXED | PARTIALLY FIXED | Snapshot labels and parallel report lookups exist. | No pagination, realtime listener, or Spark-compatible background scheduler. |
| Authenticated dashboards and exports | BLOCKED | BLOCKED | No authorized accounts or isolated browser configuration. | Live role workflows and actual CSV row sets are unverified. |

## 6. Page-by-page live public inspection

| Route | Status | Evidence / issue |
|---|---|---|
| Home | PASS | Live Vercel page loaded; navigation and primary content rendered. |
| About | PASS | Live route rendered; no page-load error observed. |
| How to Use | PASS | Live route rendered; no page-load error observed. |
| Login | PASS for public behavior | Live route rendered. Invalid credentials produced "Email or password is incorrect." |
| Register | FAIL for live demo readiness / BLOCKED for end-to-end | Live page rendered, but the batch selector showed "No batches are open for registration." Registration cannot complete until live batch data is configured and verified. |
| QR Check-in | BLOCKED / PASS for invalid-parameter handling | With no session/token parameters, the live page displayed "Invalid or incomplete attendance QR code." Valid authenticated QR submission remains untested. |

## 7. Admin functionality results

| Feature | Status | Evidence / remaining issue |
|---|---|---|
| Dashboard | BLOCKED | No authorized Admin account or live production data. |
| Students/Faculty collections | BLOCKED | Firestore reads and table actions require Admin authentication. |
| Batches/Laboratories/PCs | BLOCKED | Batch/registration batch atomic behavior has isolated rules and source coverage, but live Admin browser actions are untested. |
| Lab Sessions | BLOCKED | Source routes to Faculty-managed sessions; no Admin role session workflow was available. |
| User Management view/edit/search/filter | BLOCKED | Source has table/mobile cards and filters, but live records and account state are unavailable. |
| Change role | FAIL as a complete profile workflow | [`changeUserRole`](./js/admin.js:398) updates only `users/{uid}`. [`firestore.rules`](./firestore.rules:598) requires a corresponding Student/Faculty profile for role transitions. The UI does not create or link the missing profile in the same atomic workflow. |
| Activate/deactivate | BLOCKED | Source deactivates profile documents atomically, but actual Firebase Auth sessions/token revocation are not performed. |
| Delete/soft-delete | BLOCKED / PARTIALLY IMPLEMENTED | Source explicitly soft-deactivates Firestore profiles, while Firebase Auth is not deleted. |
| Reports | BLOCKED | Source loads and filters authorized rows, but no actual live rows or downloaded files were inspected. |
| Analytics | BLOCKED | Source reads counts/aggregates, but no live authorized account/data was available. |

## 8. Faculty functionality results

| Feature | Status | Evidence / remaining issue |
|---|---|---|
| Dashboard | BLOCKED | Requires assigned Faculty profile, batches, labs, and live data. |
| Session creation | BLOCKED | Source validates current-time and minimum-duration logic. Emulator activation passes, but browser creation is untested. |
| Scheduled-to-active transition | PASS (rules path) / BLOCKED (browser) | Emulator passes scheduled activation; live QR and Faculty browser reconciliation remain untested. |
| End/cancel session | BLOCKED | Source uses a transaction and PC release logic; live allocation state and browser actions are untested. |
| Attendance/manual entry | BLOCKED | Source and rules cover manual/QR identities; live browser and real Student rows remain untested. |
| Audited correction | BLOCKED | Atomic UI and rules exist; live audit history and dashboard reflection remain untested. |
| PC allocation/release | BLOCKED | Emulator lock/release passes; browser concurrency and live PC state are untested. |
| Observation marks | BLOCKED | Rules and utility validation pass; live save/update history remains untested. |
| Reports | BLOCKED | Filtering/source mapping exists; actual export files and row counts remain untested. |

## 9. Student functionality results

| Feature | Status | Evidence / remaining issue |
|---|---|---|
| Registration | FAIL for current live dataset / BLOCKED end-to-end | No open live registration batches. Emulator registration succeeds only with seeded batch data. |
| Dashboard | BLOCKED | Requires authenticated Student and live Firestore records. |
| My Attendance | BLOCKED | Source reads only `studentUid`; live records and session mapping remain untested. |
| My Marks | BLOCKED | Source sorts by timestamps and reads the own Student record; live records are unavailable. |
| My PC | BLOCKED | Source queries occupied allocations; live allocation state is unavailable. |
| Profile | BLOCKED | Source merges Student and account profiles and resolves batch name; live profile mapping remains untested. |
| QR check-in | BLOCKED | Invalid QR parameter state passes. Valid authentication/session/batch/token submission requires authorized test accounts. |

## 10. QR attendance test results

| Test | Status | Evidence |
|---|---|---|
| QR secret not readable by Students | PASS | Emulator denies `session_secrets` and `session_codes` reads. |
| Wrong batch, wrong token, duplicate, expired/completed | PASS | Emulator suite includes negative cases. |
| Valid QR check-in | PARTIALLY VERIFIED | Rules create path passes Emulator; browser Firebase Auth and real session data are untested. |
| Replay/screenshot sharing | NOT TESTED / LIMITATION | Screenshot sharing remains possible because the token is a bearer credential. |
| Physical presence | NOT VERIFIED | No geolocation, device binding, trusted kiosk, or one-time backend redemption exists. |
| Trusted server minting | NOT AVAILABLE | Browser creates and hashes the token; no paid/trusted backend was introduced. |

The QR implementation in [`js/attendance.js`](./js/attendance.js:1) and [`js/faculty.js`](./js/faculty.js:394) is a Spark-compatible bearer-token design, not server-side anti-fraud verification.

## 11. Session lifecycle test results

| Test | Status | Evidence / blocker |
|---|---|---|
| Create scheduled/active session | BLOCKED | Source and rules exist; live browser transaction untested. |
| Unique 8-digit code | BLOCKED | Random code reservation loop exists, but collision uniqueness was not browser/production-tested. |
| Scheduled-to-active | PASS (rules) / BLOCKED (browser) | Emulator pass. |
| Active-to-completed/cancelled | PARTIALLY VERIFIED | Rules/source cover transition and PC release; browser not run. |
| Configured end time | BLOCKED | Rules and source use end/expiry checks, but browser timer/background behavior is unverified. |
| Completed session rejects check-in | PASS | Emulator rejects completed and expired sessions. |
| All-browser-tabs closed | NOT VERIFIED / ARCHITECTURAL LIMITATION | Firebase Spark has no trusted scheduled backend; automatic status transition is not guaranteed. |

## 12. PC allocation test results

| Test | Status | Evidence |
|---|---|---|
| Physical PC not in multiple active sessions | PASS | Emulator allocation-lock test passes. |
| Duplicate allocation within session | PASS | Emulator and source allocation document checks exist. |
| Readable PC numbers | PASS (source) | Faculty/Student rendering prefers `pcNumber` or `name` over document ID. |
| Release on completion/cancel | PASS (rules/source) | Emulator release test passes. |
| Live concurrent browser allocation | BLOCKED | No authorized Faculty/Student test session and production data. |

## 13. Observation marks test results

| Test | Status | Evidence |
|---|---|---|
| Blank fields rejected | PASS | Utility/client and rules explicitly reject blank/non-numeric values. |
| 0–20 range and component limits | PASS | Emulator tests pass for invalid totals/ranges. |
| Active/completed policy | PASS | Rules/source allow active/completed session writes. |
| Marks history | PASS | Complete `updatedMarks` equality is tested. |
| Live student results/pending counts | BLOCKED | No authenticated Faculty/Student records. |

## 14. CSV export test results

| Export | Status | Evidence / blocker |
|---|---|---|
| Attendance CSV | BLOCKED | Export mapping, formula escaping, and search helper exist; no real authorized rows/files. |
| Marks CSV | BLOCKED | Export mapping and formula escaping exist; no real authorized rows/files. |
| Excel compatibility/encoding | BLOCKED | UTF-8 BOM and CRLF are implemented, but no downloaded workbook was inspected. |
| Formula injection | PASS (unit) | Utility test verifies leading whitespace plus `=`, `+`, `-`, `@` is neutralized. |
| Empty-data behavior | PASS (source) | Export helpers return with a warning and do not produce a header-only success download. |
| Actual row count | NOT TESTED | Production/isolated browser exports were not exercised. |

## 15. Firebase and database audit

| Area | Status | Evidence |
|---|---|---|
| Firestore SDK configuration | PASS (source) | `js/firebase-config.js` points to the production project outside Emulator mode. |
| Emulator mode | PASS (source) | Local hosts with `?emulator=1` connect to demo Auth/Firestore ports. |
| Firestore rules | PASS (isolated) | 12-rule suite passes against `demo-bvc-smart-solutions`. |
| Deployed production rules | BLOCKED | Firebase authentication/project credentials were not available to inspect deployment state. |
| Composite indexes | NOT VERIFIED AGAINST DEPLOYMENT | Five indexes are declared; deployed index state and all live query combinations were not inspected. |
| Real collections/data | BLOCKED | No production data read or dump produced. |
| Realtime listeners | NOT IMPLEMENTED | No `onSnapshot` use was found; data is loaded by snapshots/queries. |
| Pagination | NOT IMPLEMENTED | Multiple collections use unbounded reads. |
| Listener cleanup | NOT APPLICABLE | No realtime listener lifecycle is present. |
| Transaction behavior | PASS (selected Emulator) | QR, PC, audit, marks, batch, and registration transactions are partially tested. |

## 16. Security findings

| Severity | Finding | Status | Evidence / recommendation |
|---|---|---|---|
| P0 | QR screenshot/bearer sharing | REMAINING LIMITATION | Rules prove token possession, not physical presence or identity of the scanner. Add trusted mint/redeem backend for stronger guarantees. |
| P1 | Production/deployed rules not verified | BLOCKED | Emulator pass does not prove deployed rules are identical or deployed. Review and deploy only after isolated approval. |
| P1 | Authenticated cross-role workflows untested | BLOCKED | No authorized test identities or browser test project. |
| P1 | Firebase Auth account lifecycle incomplete | BLOCKED / BY SPARK CONSTRAINT | User deletion is soft-delete only; Admin SDK/trusted backend is required for real Auth deletion. |
| P1 | Role-change workflow omits profile creation | NEW REGRESSION / PARTIAL | [`changeUserRole`](./js/admin.js:398) updates `users` only; rules require corresponding Student/Faculty profile. Implement atomic role/profile provisioning or disable unsupported transitions. |
| P1 | Legacy Student-ID reservations missing | REMAINING MIGRATION RISK | Rules protect IDs with reservation documents, but legacy duplicates cannot be detected without an inventory/migration plan. |
| P1 | No background scheduler | REMAINING ARCHITECTURAL LIMITATION | Spark cannot guarantee session status transitions while all browsers are closed. |
| P2 | Unbounded collection reads | REMAINING | Pagination is needed for large datasets. |
| P2 | Confirmation modal has wrong action label | NEW UI BUG | [`confirmAction`](./js/utils.js:93) always labels the accept button "End Session", including cancellation and deletion. |
| P2 | Registration currently has no live open batches | LIVE CONFIGURATION FAILURE | Production registration loads "No batches are open for registration." Configure and verify a real non-production/controlled batch before demo. |
| P2 | Public registration copy says exact batch ID while UI selects batch name/code | MINOR UX MISLABEL | Text in [`register.js`](./js/register.js:47) should match the dropdown behavior. |

## 17. UI, CSS, icons, and navigation findings

- Public home/about/how-to-use/login/register/check-in routes loaded in browser snapshots.
- Public mobile menu opens, updates `aria-expanded`, exposes navigation links, and closes on Escape.
- Unauthenticated Admin/Faculty/Student routes redirect to login.
- Public pages showed no document overflow in the browser test loop.
- No missing icon placeholders or broken Lucide icons were observed in public snapshots.
- Authenticated dashboard navigation, tables, mobile cards, modals, report screens, and dynamic icons are not independently browser-tested.
- The shared confirmation modal uses "End Session" for multiple action types, which is misleading.
- Modals and mobile dashboard navigation include some focus/ARIA behavior, but full assistive-technology testing was not performed.

## 18. Responsive testing results

The live public routes were exercised at the requested viewport settings. No horizontal document overflow was reported by the browser for Home, About, How to Use, Login, Register, or QR Check-in.

| Surface | Status | Evidence / blocker |
|---|---|---|
| Public routes at mobile/tablet/desktop sizes | PASS (browser, no synthetic data) | Live browser loop checked 320 through 1920 CSS viewport settings without document overflow. |
| Public mobile navigation | PASS | Open/Escape-close behavior verified. |
| Login/Register forms | PARTIAL | Live forms render; registration has no open live batches. |
| Admin/Faculty/Student dashboards | BLOCKED | No authorized role accounts or authenticated browser state. |
| User cards/table actions/modals/reports | BLOCKED | DOM source exists, but authenticated rendering is untested. |

## 19. Missing icons and navigation issues

- No missing public icons were observed.
- The public loader was removed after loading.
- Authenticated Lucide placeholders cannot be certified until an authorized authenticated session is available.
- No broken dashboard route links or unauthenticated redirect loops were observed in public testing.

## 20. Browser console and network errors

| Surface | Status | Evidence |
|---|---|---|
| Public Home/About/How to Use/Login/Register/Check-in | PASS for load/network evidence | No asset/network failures or console exceptions were observed in the registration/public browser pass. |
| Invalid login | PASS | Firebase rejected the invalid credentials and the UI showed a safe localized error. |
| Protected role routes | PASS | Admin/Faculty/Student routes redirected unauthenticated browsers to login. |
| Authenticated routes | BLOCKED | No credentials or authorized session. |
| Browser console asset/CDN network across authenticated pages | NOT TESTED | Could not reach protected page content. |

## 21. Performance results

No performance measurements or Lighthouse run are claimed.

- Public pages load application resources through CDNs and a public loader.
- Firestore reads remain mostly unpaginated.
- Student/Faculty report lookups perform parallel but multiple scoped queries.
- No realtime listener is present, so "live" labels are not backed by continuous snapshot updates.
- Large collection reads can degrade as datasets grow.

## 22. Critical demo blockers

1. No authorized Admin, Faculty, or Student accounts.
2. Live production data and deployed Firestore rules were not verified.
3. The live registration page currently has no open batches.
4. Real session creation, QR check-in, attendance correction, PC allocation, marks, and CSV exports were not browser-tested.
5. Firebase Auth account deletion remains unavailable in a browser-only Spark app.
6. Browser-only QR does not prove physical presence.
7. Spark has no guaranteed background session scheduler.

## 23. Remaining bugs

| Severity | Remaining bug |
|---|---|
| P1 | Changing a user's role through Admin User Management updates only the user role; no missing role profile is created atomically. |
| P1 | Live registration is not usable until at least one active batch is published in the target project. |
| P1 | Legacy Student IDs may not have reservation records. |
| P1 | Authentication and real Firestore workflows are unverified in the deployed project. |
| P2 | Confirmation dialogs use "End Session" for cancellation/deletion actions. |
| P2 | There is no pagination or realtime listener. |
| P2 | Analytics and report pages depend on broad/unbounded collection reads. |
| P3 | Public registration copy could better describe the batch dropdown. |

## 24. Exact files and line areas requiring attention

| Area | File / lines | Issue |
|---|---|---|
| Role change implementation | [`js/admin.js:398`](./js/admin.js:398) | Updates `users/{uid}` only; does not create role profile. |
| Role profile rules | [`firestore.rules:598`](./firestore.rules:598) | Role transitions require matching Student/Faculty profile state. |
| Confirmation button | [`js/utils.js:93`](./js/utils.js:93) | Generic confirmation modal uses session-specific accept text. |
| Registration batch loading | [`js/register.js:31`](./js/register.js:31) | Displays empty state when no `registration_batches` are active. |
| Registration Auth/profile transaction | [`js/register.js:74`](./js/register.js:74) | Requires live batch and reservation data for end-to-end success. |
| Public menu | [`js/public.js:46`](./js/public.js:46) | Mobile menu behavior exists and passed. |
| QR submission | [`js/attendance.js:31`](./js/attendance.js:31) | Valid QR flow requires authenticated Student and live data. |
| Faculty QR/transition | [`js/faculty.js:88`](./js/faculty.js:88) | Scheduled activation and secret update are client-run. |
| Session lifecycle | [`js/faculty.js:245`](./js/faculty.js:245) | Session UI/browser reconciliation depends on an open Faculty workspace. |
| Report mapping | [`js/reports.js:1`](./js/reports.js:1) | Mapping and scoped query logic exist; real rows are untested. |
| CSV formula protection | [`js/utils.js:1`](./js/utils.js:1) | Formula protection is implemented and unit-tested. |
| Emulator suite | [`tests/firestore.rules.test.mjs:574`](./tests/firestore.rules.test.mjs:574) | Paired batch/ID profile test passes. |

## 25. Test evidence

| Check | Status | Evidence |
|---|---|---|
| `npm test` | PASS | Syntax checks and 3 utility tests passed. |
| `npm run test:rules` | PASS | 12 Firestore Emulator tests passed. |
| Live Vercel public routes | PASS | Home, About, How to Use, Login, Register, and Check-in returned and rendered. |
| Invalid login | PASS | Invalid credentials displayed a safe error message. |
| Unauthenticated protected routes | PASS | Admin/Faculty/Student routes redirected to Login. |
| Public mobile navigation | PASS | Menu opened and closed on Escape. |
| Public responsive browser check | PASS for no overflow | Live routes showed no horizontal document overflow across the requested viewport settings. |
| Authenticated role workflows | BLOCKED | No authorized accounts or isolated browser-Firebase data. |
| Real CSV exports | BLOCKED | No authorized live/seeded records or browser download inspection. |
| Production rules/deployment | BLOCKED | No production Firebase credentials/project access. |
| Production Firestore data | BLOCKED | No live records read or modified. |

## 26. Final recommendations

1. Configure at least one active registration batch in the target project and test student registration with an isolated account.
2. Provide isolated Admin, Faculty, and Student accounts and rerun every workflow against an Emulator or dedicated Firebase project.
3. Fix or disable unsupported role transitions; make role/profile changes atomic and visible to Admin.
4. Correct the generic confirmation modal label for cancel/delete actions.
5. Backfill or inventory legacy Student reservations before relying on reservation uniqueness.
6. Deploy and verify production rules/indexes before real-data use.
7. Exercise actual CSV downloads and open the files in Excel-compatible software.
8. Add pagination and a trusted scheduler/background service only after a separate billing/architecture approval.
9. Do not claim QR screenshot-proof or physical-presence verification.
10. No source changes, GitHub push, or deployment should occur until the blockers above are resolved.

**Final readiness verdict:** NOT READY for a real-data live hackathon demonstration. The public shell and isolated security tests pass, but the mandatory end-to-end, live-data, authenticated UI, export, and deployment evidence is incomplete.
