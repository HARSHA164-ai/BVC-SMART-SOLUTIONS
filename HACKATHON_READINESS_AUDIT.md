# BVC Smart Solution - Hackathon Readiness Audit

**Audit date:** 2026-07-14
**Repository revision inspected:** `4e73762` (`update`)
**Audit mode:** Read-only source review and local browser checks. No Firebase data, accounts, source code, or deployment were changed.

## Current revalidation and pre-implementation checklist

**Revalidated:** 2026-12-23  
**Current branch / commit:** `main` / `f1e6e93` (`update`)
**Baseline audited commit:** `4e73762` (`update`)
**Initial worktree:** clean. The current commit is one commit newer than the report's stated revision. The full report and current tracked rules/source were inspected before implementation; the initial checklist was recorded before edits.

The original findings below were rechecked against `f1e6e93`. Emulator evidence is isolated to the `demo-bvc-smart-solutions` project; no production Firebase project, account, or record was accessed.

| Prior finding | Original severity | Current classification | Current evidence |
|---|---:|---|---|
| Student-readable QR nonce and broad session-code reads | P0 | ALREADY FIXED | `lab_sessions.qrNonce` is null; hashes live in Faculty-readable `session_secrets`; Students cannot read secrets/codes. Emulator denies both. |
| Faculty-wide student reads and cross-batch Student session reads | P1 | ALREADY FIXED | Rules and client queries scope Faculty to assigned batches/labs and Students to their own batch. |
| Attendance corrections bypass audit or mutate identity | P1 | ALREADY FIXED | Rules require matching `getAfter()` audit writes and immutable identity; manual rows without `tokenHash` remain correctable without changing that field. |
| Faculty scheduled-session activation rejected | P1 | ALREADY FIXED | Client reconciles scheduled sessions; rule permits the scheduled-to-active transaction with a matching private token hash. Emulator pass. |
| Faculty allocation queries do not prove ownership | P1 | ALREADY FIXED | Allocation/report queries include Faculty and session scope; collection rules enforce assignment scope. |
| Completed-session marks UI/rules mismatch | P1 | ALREADY FIXED | Client and rules permit marks for active/completed sessions; numeric ranges and totals are enforced. |
| Duplicate physical PC allocation / unsafe release | P1 | ALREADY FIXED | A transactionally updated `lab_pcs` lock prevents cross-session reuse; completion releases the lock and retains allocation history. Emulator pass. |
| Batch IDs not surfaced to students | P1 | ALREADY FIXED | Admin displays/copies generated IDs and atomically publishes registration metadata; registration lists active batches. Emulator pass. |
| CSV formula injection | P2 | ALREADY FIXED | CSV escaping prefixes formula-leading values, including after whitespace; utility tests pass. |
| External-origin QR redirect | P2 | ALREADY FIXED | Scanner requires the current origin and the check-in route. |
| Admin dashboard cannot create Firebase Auth accounts | P1 | BLOCKED | Browser-only Spark app intentionally does not create Auth users or contain Admin SDK credentials. Trusted manual Auth provisioning remains a documented operational step. |
| Student Profile missing batch | P2 | ALREADY FIXED | Student dashboard merges the student's own profile; registration writes matching `batchId` to both profile documents. Emulator registration pass. |
| Unordered "latest mark" | P2 | ALREADY FIXED | Student results sort by `updatedAt` then `createdAt`. |
| Blank mark values accepted as zero | P1 | ALREADY FIXED | Client requires an explicit value; rules enforce component ranges and calculated total. Emulator rejects blank/non-numeric values. |
| Inactive session/attendance/workspace searches | P2 | ALREADY FIXED | Session, attendance, marks, dashboard, user, and report search handlers are wired. |
| Admin dashboard actions and Analytics placeholders | P2 | ALREADY FIXED | Overview actions are wired and Analytics reads Firestore aggregates; unavailable recent activity is displayed as unavailable. |
| Inconsistent dynamic icon initialization | P2 | ALREADY FIXED | Dashboard content mutation observer re-renders Lucide icons after dynamic updates. |
| Incomplete dashboard modal semantics/focus | P2 | ALREADY FIXED | Admin/Faculty dialogs expose dialog semantics, trap focus, restore focus, support Escape, and close on backdrop click. |
| Unpaginated reads, "Live" labels, no realtime listeners, serial report lookups | P2 | PARTIALLY FIXED | Snapshot labels and parallel report lookups are corrected; large collection reads remain unpaginated and no realtime listener/background scheduler exists. |
| Public-page horizontal overflow | P2 | NOT REPRODUCIBLE | Current local browser check: 6 public routes × all 11 requested widths; no horizontal overflow. |
| Authenticated workflows and actual CSV exports | P0/P1 | PARTIALLY FIXED | 12 Emulator rule/workflow tests pass; live Auth, real deployed records, and browser-generated exports remain blocked without authorized test accounts/project. |
| Authenticated dashboard responsive matrix | P1 | BLOCKED | No authorized role accounts or isolated browser app configuration were supplied; no synthetic dashboard fixtures were used. |

### Additional baseline findings revalidated

| Finding | Current classification | Evidence / resolution |
|---|---|---|
| Faculty could mutate arbitrary PC fields | ALREADY FIXED | Rules restrict changed fields and validate the session/PC lock pair; allocation and release tests pass. |
| Faculty session updates were under-constrained | ALREADY FIXED | Rules constrain changed keys and explicitly validate lifecycle transitions. |
| QR attendance accepted completed sessions | ALREADY FIXED | Rule requires active session, start/end and QR expiry; Emulator rejects completed and expired sessions. |
| Marks history did not fully match the updated record | ALREADY FIXED | History `updatedMarks` must equal the complete post-write marks document; linked transaction test passes. |
| Attendance payload identity was not tied to trusted records | ALREADY FIXED | QR/manual rules compare identity to Student and session documents; invalid identity and duplicate attempts are denied. |
| Faculty assignment fields were undocumented/unimplemented | ALREADY FIXED | `assignedBatchIds` / `assignedLabIds` are managed in User Management and enforced in rules/queries. |
| Admin profile edits could partially update records | ALREADY FIXED | User Management uses a Firestore batch; Student/Faculty directory rows now route edits to that atomic workflow. |
| Raw QR material was stored with attendance | ALREADY FIXED | Only the token hash is stored in Attendance; the raw bearer token is carried in the QR URL fragment. |
| Manual attendance correction rejected rows lacking optional `tokenHash` | FIXED DURING REMEDIATION | Identity rule preserves presence/value when present and permits it to remain absent; Emulator correction test passes. |
| `test:rules` referenced a missing test module | FIXED DURING REMEDIATION | Added `tests/firestore.rules.test.mjs`; Emulator suite now runs. |
| README claimed server-side token minting/verification | FIXED DURING REMEDIATION | Documentation now describes the client/Security Rules design and its anti-fraud limitations accurately. |

### Remediation checklist created before implementation

- [x] Re-read the complete prior audit and record current branch, commit, and worktree state.
- [x] Compare prior findings against current Firestore rules/client source and classify before editing.
- [x] Record additional current findings and the runtime/emulator limitations.
- [x] Verify QR secrecy, role-scoped reads, attendance transactions, lifecycle, PC locks/releases, marks, batch registration, and Faculty reports with isolated Emulator tests.
- [x] Correct marks-history matching, optional Attendance token-hash identity, dashboard error states, linked profile editing, report search, CSV formula handling tests, and stale documentation.
- [x] Require Student batch/profile edits to commit together and reserve changed Student IDs; verify one-sided changes and reservation collisions are denied.
- [x] Recheck public routes at the requested 11 widths and verify public mobile navigation/Escape behavior.
- [x] Update this report with current results, evidence, deployment guidance, and residual risks.
- [ ] Authenticate Admin/Faculty/Student UI workflows against a dedicated test project and export real records; blocked because no authorized accounts/project were provided.

> **Report provenance:** Sections 1–14 below preserve the original audit narrative for commit `4e73762`; they are historical baseline evidence, not current HEAD conclusions. The current classifications and final remediation results are recorded above and in Section 15.

## 1. Baseline executive verdict (4e73762)

**Verdict: NOT READY for a live, end-to-end hackathon demonstration.**

The project has a coherent static multi-page UI, role-aware client routing, Firestore security rules, registration validation, and responsive public pages. The most serious blocker is that every active student is permitted to read all lab-session documents, including the QR nonce used by the attendance rules. Several other high-impact client/rules mismatches appear likely to prevent session transitions, PC allocation views, and marks entry after a session closes.

**Provisional readiness score: 42/100.** This is a source-review score, not a production certification: the role workflows and live Firestore behavior could not be exercised without authorized test accounts and a configured test dataset. Public-page responsiveness is the strongest verified area; authenticated functional readiness and rules correctness remain unverified at runtime.

| Area | Score | Basis |
|---|---:|---|
| Core workflow implementation | 45/100 | Multiple flows exist, but static client/rules mismatches affect lifecycle, PC, and marks operations. |
| Security and data integrity | 28/100 | QR nonce read exposure, broad student reads, and insufficiently constrained attendance updates. |
| Responsive UI | 82/100 | Public pages passed the recorded width checks; actual role dashboards were not authenticated. |
| Accessibility | 58/100 | Responsive navigation has useful keyboard behavior; custom dialogs and several controls need accessibility work. |
| Performance and scale | 40/100 | Unpaginated reads and repeated lookups; no realtime listeners or measured production Web Vitals. |
| Deployment/demo confidence | 38/100 | Static hosting setup is present, but live Firebase workflows and production configuration were not tested. |

Resolve the P0 and P1 items in Section 13, then validate each role against a Firebase Emulator or a dedicated non-production project before using real student records.

## 2. Scope, evidence, and limitations

### Included

- Read-only inspection of HTML, CSS, JavaScript modules, Firestore rules/indexes, package scripts, hosting configuration, and README.
- Local browser checks of public pages, unauthenticated protected-route redirects, public navigation, invalid registration validation, icons, and responsive overflow.
- Static comparison of Firestore rules with client query/write behavior.
- Syntax checks and local asset-reference validation.

### Explicitly not done

- No sign-in, Firebase Authentication account creation, Firestore write, production data access, or destructive action.
- No attempt to exploit the QR issue or otherwise bypass authorization.
- No Firebase Emulator test or authorized role-based workflow test.
- No production deployment inspection, Lighthouse run, screen-reader test, mobile keyboard test, or screenshot comparison against a desktop baseline.

### Evidence labels

- **PASS:** directly exercised locally or command completed successfully.
- **FAIL:** code/config evidence demonstrates a defect or mismatch; where noted, Firebase runtime impact still needs emulator confirmation.
- **BLOCKED:** requires authorized credentials, a configured database, or test data not available during this audit.
- **NOT TESTED:** not exercised and not asserted as passing.

All source references below are repository-relative links. Findings based only on static rules/client comparison are described as such; they are not represented as live Firebase test results.

## 3. Application architecture

- **Frontend:** static HTML pages with CSS and browser ES modules; no frontend framework or build/bundling step is configured.
- **Application layers:** public pages; role-specific Admin, Faculty, and Student shells; shared guards, utilities, and report mapping.
- **Authentication/data:** Firebase Authentication and Cloud Firestore JavaScript SDK 10.14.1 loaded from Google's CDN. Browser code reads and writes Firestore directly; Firestore rules are the authoritative data authorization layer.
- **Routing/hosting:** Vercel clean URLs serve the `.html` pages. `firebase.json` also points Firebase Hosting at the repository root. There is no application API server or Cloud Functions implementation in the repository.
- **External dependencies:** Bootstrap, Lucide, Chart.js, QR generation/scanning libraries, Firebase SDK, and fonts are delivered through external CDNs. A network/CDN dependency is therefore part of initial page loading.
- **Automated tests:** `npm test` runs Node syntax checks on selected JavaScript files only; it is not a unit, integration, browser, or Firestore-rules test suite.

The web Firebase configuration is expected in [`js/firebase-config.js`](./js/firebase-config.js). This audit does not reproduce any configuration values. No service-account private key was found in the reviewed source; the live deployment's configuration was not inspected.

## 4. Route and role-section inventory

Public routes were loaded locally. Protected dashboard pages redirected unauthenticated access to the login page, so their authenticated sections were inspected in source but not rendered with real role data.

| Page / section | Result | Observation |
|---|---|---|
| `/` - Home | PASS | Loaded and included in the public responsive checks. Some dashboard-looking artwork is illustrative rather than live data. |
| `/about` | PASS | Loaded; institutional introduction is explicitly a project-owner placeholder. |
| `/how-to-use` | PASS | Loaded; explains that students need an exact batch ID. |
| `/login` | PASS / BLOCKED | Page and password toggle render; Firebase sign-in, reset email, and role redirect were not exercised. |
| `/register` | PASS / BLOCKED | Page and invalid student-ID validation were exercised without submission. Firebase account creation is untested; batch-ID usability concern is in Section 7. |
| `/checkin` | PASS / BLOCKED | Page loaded; QR camera, token transaction, and authenticated student check-in were not tested. |
| Admin - Dashboard | BLOCKED | Protected route redirects while signed out. Source has placeholder attendance/recent-activity panels and inactive "View" buttons. |
| Admin - Students | BLOCKED | Shared collection CRUD view; creating a Student profile from this UI throws because an Auth account must already exist. |
| Admin - Faculty | BLOCKED | Same Auth provisioning limitation as Students. |
| Admin - Batches | BLOCKED | Shared collection CRUD; generated Firestore IDs are not surfaced as the registration batch ID. |
| Admin - Laboratories | BLOCKED | Shared collection CRUD; database behavior not tested. |
| Admin - PC Management | BLOCKED | Shared collection CRUD; database behavior not tested. |
| Admin - Lab Sessions | BLOCKED | Shared generic collection UI, not the Faculty session workflow; database behavior not tested. |
| Admin - User Management | BLOCKED | Search and role/status/department/batch filters are implemented in source; account lifecycle was not tested. |
| Admin - Reports | BLOCKED | Attendance and marks CSV actions are present; no authorized records were available to verify exports. |
| Admin - Analytics | BLOCKED | UI displays "awaiting" placeholders rather than charts or calculated trends. |
| Faculty - Overview | BLOCKED | Role-protected and not rendered with an account; source queries are unpaginated and repeat student reads. |
| Faculty - Lab Sessions | BLOCKED | Session creation, QR display, and close actions exist; scheduled transition is inconsistent with rules. |
| Faculty - Attendance | BLOCKED | Manual entry and override UI exist; search input is not wired to filter results, and update rules do not enforce the audit workflow. |
| Faculty - PC Allocation | BLOCKED | Allocation UI exists; collection queries conflict with rules and PC uniqueness is not global. |
| Faculty - Observation Marks | BLOCKED | Entry and export UI exist; completed-session writes conflict with rules, and blank numeric inputs can become zero. |
| Faculty - Reports | BLOCKED | CSV actions exist; data access and output were not exercised. |
| Student - Dashboard | BLOCKED | Role-protected; latest mark is selected from an unordered query result. |
| Student - My Attendance | BLOCKED | Personal query and session lookups exist; no records available for validation. |
| Student - My Marks | BLOCKED | Personal query and session lookups exist; no records available for validation. |
| Student - My PC | BLOCKED | Personal allocation query exists; no records available for validation. |
| Student - Profile | BLOCKED | Reads the `users/{uid}` profile, but registration stores batch ID only in `students/{uid}`. |

## 5. Core workflow readiness

| Workflow | Result | Evidence / blocker |
|---|---|---|
| Login, persistence, password visibility, and reset | BLOCKED | Implemented in [`js/auth.js`](./js/auth.js); no authorized account or reset mailbox was used. |
| Student registration and role assignment | BLOCKED | Client creates Auth and three Firestore records in [`js/register.js`](./js/register.js); no submission was made. Rules require an existing batch document. |
| Admin provisioning of Faculty/Student | FAIL (static) | The add-profile path explicitly throws until an Auth account is provisioned out-of-band; see [`js/admin.js`](./js/admin.js). |
| Faculty session creation / scheduled activation | FAIL (static) | Client creates `scheduled` sessions and later changes them to `active`; rules only allow faculty updates when the existing status is already `active`. |
| QR generation and student check-in | BLOCKED / FAIL (static security) | Token creation/submission code exists; eligible students can read session documents containing the nonce. No transaction was attempted. |
| Manual attendance | BLOCKED | Client validates session, student batch, and duplicate record. Query authorization and live transaction behavior were not tested. |
| Attendance correction with audit reason | FAIL (static rules gap) | UI creates an audit document, but Firestore permits an attendance update without requiring a matching audit entry or restricting changed fields. |
| PC allocation and release | FAIL (static rules/query mismatch) | Faculty uses unconstrained allocation reads that rules cannot authorize for all possible results; a physical PC can also be allocated in different sessions. |
| Observation marks | FAIL (static client/rules mismatch) | Client permits active or completed sessions; rule permits writes only while active. Empty numeric fields also parse as zero. |
| Student dashboards / profile | BLOCKED / FAIL (static mapping) | No authenticated data was used. Registration does not put `batchId` on the user profile shown by the Student Profile page. |
| Attendance / marks exports | BLOCKED | Mapping and CSV download code exist, but no real data rows were exported. Formula-leading values are not neutralized. |

## 6. Firestore data model and access summary

The following is inferred from source and rules, not a dump of live Firestore data. Collection contents, record counts, and production indexes were not read.

| Collection | Intended role / use | Static access notes |
|---|---|---|
| `users/{uid}` | Shared role, active state, display name, email | User can read own document; Admin can read/manage. Role checks use this document. |
| `students/{uid}` | Student academic/profile data | Any active Faculty can read the entire collection; Student can read only own profile. |
| `faculty/{uid}` | Faculty profile | Admin and owning Faculty can read. |
| `student_registration_ids/{studentId}` | Registration ID reservation | Admin read; registration writes its own reservation. |
| `batches/{id}`, `labs/{id}` | Admin-managed references | Any active account can read; Admin writes. |
| `lab_pcs/{id}` | PC status and current allocation | Any active account can read; Admin creates/deletes; Faculty can update status. |
| `lab_sessions/{id}` | Faculty session, schedule, status, QR nonce | Any active Student can read every session; Faculty reads own sessions. |
| `session_codes/{code}` | Session code lookup/reservation | Any active account can read; Faculty creates. |
| `attendance/{sessionId_studentUid}` | One attendance row per student/session | Student reads own; Faculty reads records where they are the owner; Admin reads all. QR and manual writes have separate rules. |
| `attendance_audit_logs/{id}` | Faculty correction history | Faculty reads own logs; creation validates required-looking fields but not a linked attendance mutation. |
| `pc_allocations/{id}` | Session/PC and session/student allocation records | Read rule is per owning Faculty or Student; client sometimes issues unfiltered collection queries. |
| `observation_marks/{sessionId_studentUid}` | Assessment components and total | Student reads own; Faculty reads own; writes require the session to be active. |
| `observation_mark_history/{id}` | Prior assessment values | Faculty reads own; create rule validates only a subset of linkage/shape. |
| `notifications/{id}` | Notification records | Rules exist, but no app reference was found in the inspected JavaScript. |

`firestore.indexes.json` contains five composite indexes. No test confirmed that the deployed index set matches a populated production project. Application code has no visible pagination or realtime snapshot listeners.

## 7. Security and data-integrity findings

### P0 - Student-readable session documents expose QR attendance nonces

[`firestore.rules`](./firestore.rules#L117) allows any active Student to read any `lab_sessions` document, and [`firestore.rules`](./firestore.rules#L145) allows any active account to read all session-code documents. Session creation stores `qrNonce` in the session document in [`js/faculty.js`](./js/faculty.js#L185) and [`js/faculty.js`](./js/faculty.js#L207). The attendance create rule trusts equality with that readable nonce in [`firestore.rules`](./firestore.rules#L173). An authenticated Student in the session's batch can therefore obtain the token directly from Firestore rather than scanning the displayed QR, then submit attendance while the session is valid.

This is a source-level authorization flaw; no exploitation was attempted. It undermines attendance integrity and conflicts with README wording about server-side token creation. **Block a live demo with real student data until nonce access is redesigned and emulator-tested.**

### P1 - Faculty can read every student profile; Students can read every session

[`firestore.rules`](./firestore.rules#L82) permits any Faculty to read the entire `students` collection. [`firestore.rules`](./firestore.rules#L117) permits any Student to read all sessions, including other batches' schedule/session metadata and QR nonces. The README describes assigned batch/lab arrays, but the reviewed Faculty client does not use those arrays to constrain reads. Confirm the intended institution policy and scope rules to the authenticated user's assignments/batch.

### P1 - Attendance updates do not require or bind an audit entry

[`firestore.rules`](./firestore.rules#L189) authorizes Faculty updates based on ownership of the old record and a valid new status only. It does not restrict changed fields or require a corresponding `attendance_audit_logs` write. The separate log rule in [`firestore.rules`](./firestore.rules#L195) does not prove that the linked attendance row changed or that its previous/new statuses match. The UI transaction in [`js/faculty.js`](./js/faculty.js#L406) creates both, but a client can call the broader update permission without that UI path. Enforce immutable identity fields and atomically validate the matching audit record in rules or trusted server code.

### P1 - Faculty session state transitions are rejected by the rule

Faculty code transitions scheduled sessions to active and expires active/scheduled sessions to completed in [`js/faculty.js`](./js/faculty.js#L49). The rule in [`firestore.rules`](./firestore.rules#L135) permits a Faculty update only if the existing status is `active`. Thus `scheduled -> active` and `scheduled -> completed` do not satisfy the Faculty branch. This is a static client/rules mismatch; emulator verification is required before asserting exact user-visible errors.

### P1 - PC allocation queries do not prove ownership to Firestore rules

The PC screen queries all `pc_allocations` in [`js/faculty.js`](./js/faculty.js#L477), and session close queries by `sessionId` only in [`js/faculty.js`](./js/faculty.js#L253). The rule authorizes Faculty reads only for records whose `facultyUid` matches the caller in [`firestore.rules`](./firestore.rules#L208). Firestore rules do not filter unauthorized result documents; these queries do not constrain `facultyUid`, so the rule cannot prove every possible result belongs to that Faculty. The session-close path updates the session before this read, so a failed allocation read can leave the session completed while allocations/PC state remain unreleased.

### P1 - Marks UI permits completed sessions while rules reject them

The Faculty client offers both active and completed sessions and accepts those statuses in [`js/faculty.js`](./js/faculty.js#L572) and [`js/faculty.js`](./js/faculty.js#L553). The Firestore write rule requires `lab_sessions.status == 'active'` in [`firestore.rules`](./firestore.rules#L232). If marks are intended to be entered after class, this makes the advertised flow fail after the session is closed. Choose a consistent policy and test it.

### P1 - Physical PCs can be allocated concurrently across sessions

Allocation document IDs are scoped to a session in [`js/faculty.js`](./js/faculty.js#L431). The transaction rejects maintenance PCs and duplicate allocation documents within that session, but does not reject a PC whose status is already `occupied` in [`js/faculty.js`](./js/faculty.js#L443). Two sessions can therefore create separate occupied allocations for the same physical PC. Ending either session unconditionally marks the PC available in [`js/faculty.js`](./js/faculty.js#L258), potentially contradicting the other allocation. Enforce a single active allocation per PC transactionally.

### P1 - Admin-created batch IDs are not discoverable as registration IDs

Admin creates batches with `addDoc`, which generates a Firestore document ID, and the generic table displays a name/details field rather than the generated ID in [`js/admin.js`](./js/admin.js#L81) and [`js/admin.js`](./js/admin.js#L129). Registration asks the student for a batch ID and Firestore requires a document at that exact ID in [`firestore.rules`](./firestore.rules#L25) and [`js/register.js`](./js/register.js#L72). The ordinary Admin UI does not expose a reliable ID that can be supplied, so onboarding is confusing and may fail unless the batch ID is separately retrieved from Firebase Console. Use deterministic IDs or surface/copy the actual ID.

### P2 - CSV exports do not protect against spreadsheet formulas

[`js/utils.js`](./js/utils.js#L7) quotes CSV delimiters and quotes but does not neutralize cells beginning with `=`, `+`, `-`, or `@`. Student-provided names and other record fields flow into report rows via [`js/reports.js`](./js/reports.js#L50). A spreadsheet application may interpret malicious input as a formula when an exported file is opened. Apply a safe spreadsheet-export policy and test formula-prefixed data.

### P2 - QR scanner accepts external origins

[`js/qr-scanner.js`](./js/qr-scanner.js#L16) checks only that a scanned URL path ends in `/checkin.html` and contains the expected query keys; it does not require the current app origin. A crafted QR can redirect a scanner to a different host while carrying the session/token query parameters. Require same-origin (or an explicit trusted-origin allowlist) before navigation.

### Runtime security checks not completed

- Firestore Emulator rules tests: **NOT TESTED**.
- Production security headers/CSP: **NOT TESTED**. The checked-in Vercel config contains clean-URL settings only; actual deployed headers were not inspected.
- Deployed Firebase rules/configuration and actual data visibility: **NOT TESTED**.

## 8. Functional and product-quality findings

- **Admin cannot create Auth-backed Faculty or Student users.** The UI's add action throws a message requiring an account to be created first, as shown in [`js/admin.js`](./js/admin.js#L125). README instructs manual provisioning, so this is a documented limitation rather than an undisclosed auth bypass; it remains a demo-setup burden and the UI presents the unavailable path.
- **Student batch is missing from the Student Profile view.** Registration writes `batchId` to `students/{uid}` but not `users/{uid}` in [`js/register.js`](./js/register.js#L81); `requireRole` returns the user profile, which [`js/student.js`](./js/student.js#L83) uses to display the batch. Newly registered students can therefore see "Not assigned" even when their student profile has a batch.
- **Latest Student mark is not ordered.** [`js/student.js`](./js/student.js#L30) uses the final element from a query without `orderBy`; Firestore result order is not a "latest" guarantee.
- **Marks entry accepts blank numbers as zero.** `Number("")` evaluates to `0`, and the custom modal is not a form whose required-field validation runs. The range checks in [`js/faculty.js`](./js/faculty.js#L540) consequently accept empty component inputs as zero.
- **Search affordances are inconsistent.** The Faculty session and attendance pages render `sessionSearch` and `attendanceSearch` inputs but do not attach filter handlers. The shared `globalSearch` input in [`js/dashboard.js`](./js/dashboard.js#L24) has no handler. Admin collection search, User Management filters, and Faculty marks search do have handlers.
- **Admin dashboard controls and analytics are placeholders.** Attendance overview and recent activity buttons have no listeners, and Analytics only renders "awaiting" placeholder panels in [`js/admin.js`](./js/admin.js#L60) and [`js/admin.js`](./js/admin.js#L348). Several stat cards are labeled "Live" despite one-time reads and no `onSnapshot` use found.
- **Dynamic Lucide icons are inconsistently initialized.** Shell icons render at initial shell creation; several dynamically rendered sections do not call `createIcons()` afterward. Check the Admin collection/list/report and Student section render paths for unresolved icon placeholders.
- **Check-in page does not locally reject non-Student roles.** The page shows a submit action to any authenticated account; Firestore rules are the final control. The resulting permission failure is better prevented with an explicit role check and explanatory state.

## 9. Responsive UI and browser observations

### Public pages

The six public pages (`/`, `/about`, `/how-to-use`, `/login`, `/register`, `/checkin`) were checked at the recorded widths of 320, 360, 375, 393, 414, 480, 768, 820, 1024, 1280, 1366, 1440, and 1920 CSS pixels. At the measured viewports, `document.documentElement.scrollWidth` equaled `window.innerWidth`; no horizontal page scrollbar or clipped public branding was observed.

The 393 x 852 CSS-pixel viewport used for the iPhone 16 check was included. The public navigation opened and closed with Escape in a local browser check. A synthetic dashboard-shell/card fixture was checked at 320, 393, 768, 1024, and 1440px with no horizontal overflow; this is not equivalent to testing authenticated dashboards with real content.

### Limits

- Authenticated Admin/Faculty/Student sections were not available to render because no test account was used.
- The prior test summary called the public viewport run 12 sizes but recorded 13 width values below; the count is inconsistent. Re-run the exact matrix if a formal per-width certification is required.
- Mobile keyboard behavior, actual QR camera permission flow, and long real database values were **NOT TESTED**.
- No visual screenshot comparison against the live deployment or an earlier desktop baseline was performed.
- At 1440px, public pages had no measured overflow; this alone does not establish a pixel-perfect desktop visual regression pass.

## 10. Accessibility review

### Positive evidence

- Public pages include viewport metadata; icon-only password and navigation controls have accessible labels.
- Public navigation open/Escape-close behavior was exercised.
- Admin User Management filter selects include accessible labels, and its user action buttons include labels.
- About page Lucide icons were rendered: 24 SVGs and no remaining `i[data-lucide]` placeholders in the observed page.

### Gaps

- Custom Admin/Faculty modal markup in [`js/admin.js`](./js/admin.js#L354) does not declare dialog semantics or `aria-modal`, does not move/restore focus, and has no Escape handling or focus trap. The shared confirmation dialog in [`js/utils.js`](./js/utils.js#L40) is better labeled, but still needs complete focus management.
- The shared workspace search input has a placeholder but no explicit accessible label and no functional behavior.
- Table action names and contrast/focus visibility require a full keyboard and screen-reader review.
- **Screen reader, zoom/reflow, contrast, and automated accessibility scans: NOT TESTED.**

## 11. Performance and scalability

- Source contains unpaginated full-collection reads in Admin overview/user management, Faculty PC/attendance selections, and report lookups. Faculty overview also fetches students repeatedly per session/batch. This creates growing read cost and latency as records accumulate.
- No `onSnapshot` listener use was found. UI labels such as "Live" therefore describe fetched values, not realtime updates.
- Report mapping performs per-student fallback lookups serially when a student is missing from the initially loaded map in [`js/reports.js`](./js/reports.js#L28), which can increase export latency.
- Chart.js is included on dashboard pages, but no `new Chart(...)` usage was found in the reviewed JavaScript; current Admin Analytics is placeholder UI.
- A single local Home navigation recorded DOMContentLoaded at approximately 445ms and load at approximately 449ms. The public loader intentionally remains for at least 1.5 seconds in [`js/public.js`](./js/public.js#L27); the timing sample is local and is not a production performance benchmark.
- **Lighthouse, Web Vitals, slow-network, large-dataset, and concurrent-user tests: NOT TESTED.**

## 12. Deployment, configuration, and operational readiness

- `vercel.json` configures clean URLs and no trailing slash; `firebase.json` points Firestore rules/indexes and hosting at the repository root.
- Local pages loaded successfully. Public-route browser checks showed no captured console errors or failed requests. Protected routes redirect to login when unauthenticated.
- Vercel production behavior, deployed rule version, CDN availability from target venues, Firebase project setup, auth providers, and deployed indexes were not verified.
- The README requires manual Firebase Auth provisioning for initial Admin/Faculty accounts and documents student registration-ID reservation. These are operational prerequisites for a credible demo.
- README says there are no Cloud Functions and the project targets Firebase Spark. Avoid presenting browser-side token creation as trusted server-side token issuance.
- The working tree was clean before report creation. No source, Firebase, account, or deployment change is part of this audit.

## 13. Prioritized remediation before demo

1. **P0 - Close QR nonce exposure.** Stop allowing Students to read raw session nonce documents. Keep attendance validation authoritative and test that another eligible Student cannot retrieve or submit a token without the intended scan/check-in process.
2. **P1 - Constrain collection reads.** Scope Faculty student reads to assigned batches and Student session reads to their own batch; confirm the README assignment model and enforce it in Firestore rules.
3. **P1 - Make attendance correction auditable by construction.** Restrict mutable fields and require the matching immutable audit entry in the same validated operation.
4. **P1 - Align session lifecycle with rules.** Explicitly permit only intended transitions from scheduled/active and test expiry/close behavior. Consider a trusted scheduler if transitions must occur when no Faculty page is open.
5. **P1 - Repair PC authorization and uniqueness.** Ensure every query is provably scoped to the current Faculty and make physical-PC allocation globally atomic across active sessions. Verify release behavior after close.
6. **P1 - Align marks lifecycle.** Decide whether marks may be written after completion; update client/rules together and test create/update/history.
7. **P1 - Make batch IDs usable.** Use stable IDs or expose/copy generated IDs in Admin, then validate a complete student registration in a test project.
8. **P2 - Harden exports and QR routing.** Neutralize formula-leading CSV values and reject cross-origin QR URLs.
9. **P2 - Fix data/UI defects.** Reject blank marks explicitly; order latest marks; display batch from the student profile; wire or remove inactive search and dashboard controls; clarify unimplemented Analytics.
10. **P2 - Improve dialogs and data loading.** Add accessible dialog/focus handling, pagination/limits, and accurate stale-data labels.
11. **Demo gate:** test Admin provisioning, Faculty scheduled-to-active lifecycle, QR attendance, manual attendance/correction, PC allocation/release, completed-session marks, Student self-view, and CSV export in a Firebase Emulator or isolated staging project. Capture expected/denied access tests before using real records.

## 14. Historical verification matrix (4e73762)

| Check | Result | Notes |
|---|---|---|
| `npm test` | PASS | Existing script runs Node syntax checks only for its listed modules. |
| Additional `node --check` for `dashboard.js`, `reports.js`, and `utils.js` | PASS | No syntax errors observed. |
| Local HTML/CSS/JS reference validation | PASS | 137 local references checked; zero missing references reported. |
| `git diff --check` before report creation | PASS | No whitespace errors in the pre-report worktree. |
| Public route loads | PASS | Home, About, How-to-use, Login, Register, and Check-in loaded locally. |
| Unauthenticated Admin/Faculty/Student route behavior | PASS | Protected page navigation redirected to Login; no authenticated content was exercised. |
| Public responsive checks | PASS | No horizontal overflow observed at the recorded widths listed in Section 9. |
| Synthetic dashboard shell fixture | PASS (limited) | No horizontal overflow at five widths; not an authenticated end-to-end dashboard test. |
| Public navigation keyboard check | PASS (limited) | Open and Escape-close exercised; not a full accessibility audit. |
| Registration invalid-ID validation | PASS (limited) | Invalid value rejected locally; form was not submitted. |
| About-page icon rendering | PASS | 24 SVG icons; zero unprocessed Lucide placeholders observed. |
| Browser console/network during local route checks | PASS (limited) | No errors or failed requests were captured in those checks. |
| Firebase login / password reset / role redirects | BLOCKED | No authorized test account or mailbox used. |
| Registration write / authentication cleanup | BLOCKED | No Firebase account or document was created. |
| QR check-in, attendance, audit, PC, marks, reports | BLOCKED | No signed-in role account or test dataset used. |
| Firestore rules and index emulator suite | NOT TESTED | No emulator/rules-test harness exists in the configured package scripts. |
| Live production browser and security headers | NOT TESTED | No production deployment inspection was performed. |
| Mobile keyboard, screen reader, Lighthouse, load/concurrency | NOT TESTED | Requires dedicated device/accessibility/performance testing. |

**Historical remaining issues at 4e73762:** the P0 QR exposure and P1 client/rules mismatches were sufficient to block a real-data demo. Current results are in Section 15.

## 15. Current remediation results (HEAD f1e6e93)

### Results by finding

| Finding / original severity | Root cause | Current changes and evidence | Result |
|---|---|---|---|
| QR secret exposure (P0) | Earlier design placed a raw nonce in a student-readable session document and exposed session codes. | Current rules require null `qrNonce`, deny Student access to `session_secrets` and `session_codes`, and validate the submitted token hash against the current secret hash, batch, active state, expiry, and session end. No session schema migration was made. Emulator tests deny secret/code reads, wrong-batch and expired check-ins, completed sessions, and duplicates. README now documents bearer-token/screenshot-sharing limits. | PASS (rules/emulator); no trusted physical-presence verification. |
| Faculty/Student record scope (P1) | Broad collection permissions and queries did not align. | Current rules/client constrain Faculty records by assigned batch/lab and Students by UID/batch. Emulator tests cover same-batch session access, cross-batch denial, and scoped Faculty attendance queries. | PASS (rules/emulator). |
| Attendance correction audit and immutable identity (P1) | UI-only transaction pairing was not sufficient; direct writes could bypass or falsify audit data. | Rules require matching audit content through `getAfter()`, immutable identity fields, and an atomic update/log. A manual record may legitimately omit `tokenHash`; the rule now preserves its optional presence/value. Emulator tests cover unauthorized direct update and valid atomic correction. | PASS (rules/emulator). |
| Session lifecycle and expiry (P1) | Rules and client transitions were inconsistent; Spark has no always-on scheduler. | Current rules allow constrained scheduled-to-active and active-to-completed/cancelled transitions. Client lazily reconciles when Faculty opens the workspace; Firestore Rules still reject check-in after end/expiry. Emulator activation test passes. | PASS (rule path); background transition with all clients closed is BLOCKED by architecture. |
| PC allocation and release (P1) | Session-scoped allocation IDs alone did not lock a physical PC globally. | Current transactions lock the `lab_pcs` record, validate ownership/assignment and paired allocation records, and release only after completion/cancellation. Tests deny a second-session lock and verify release preserves allocation history and permits later reuse. PC cards use readable numbers. | PASS (rules/emulator). |
| Observation marks and history (P1) | Client/rule policy and score-history linkage were incomplete. | Blank values are rejected client-side; rules validate each component, 0–20 sum, and active/completed policy. Mark history now requires its complete `updatedMarks` map to equal the post-write record. Emulator tests cover invalid scores, totals, unlinked updates, and valid history. | PASS (rules/emulator). |
| Batch/profile/assignment mapping (P1/P2) | Registration requires stable matching batch/profile records; profile edits must remain linked. | Current Admin batch creation atomically publishes both `batches` and `registration_batches`; IDs are displayed/copied. Registration writes matching batch IDs to Student and user records. Admin profile edits update both records atomically; rules reject one-sided batch changes, and Student-ID updates atomically reserve a new registration ID while retaining the prior reservation. Faculty assignment fields are managed in User Management. Emulator tests cover registration, batch publication, paired updates, and reservation collision denial. | PASS (source + Emulator tests); existing production records were not migrated. |
| CSV formula injection / report filtering (P2) | CSV quoting alone does not neutralize spreadsheet formulas; exports lacked search. | CSV escaping prefixes formula-leading values after whitespace; Admin/Faculty report search filters fetched, already-authorized rows. Unit tests cover formula prefixes, quoting, ordinary text, and filtering. Emulator verifies Faculty source query constraints. | PASS (unit + rules tests); actual authorized browser downloads remain BLOCKED. |
| External-origin QR redirect (P2) | Scanner accepted a QR URL based on path/query only. | Current scanner checks `url.origin === location.origin` before navigation. | PASS (source inspection; browser camera flow not run). |
| Dashboards, search, errors, icons, dialogs (P2) | Inert controls, success-shaped fallbacks, stale “Live” labels and incomplete dynamic rendering/accessibility. | Current overview actions/Analytics are wired; snapshot labels are accurate; unavailable recent/student dashboard data is shown as an error state. Search is connected in dashboard, sessions, attendance, marks, User Management, and reports. Dynamic icons are re-rendered after DOM changes; dialogs declare semantics, trap/restore focus, and close on Escape. Student/Faculty profile directory actions route through the atomic User Management editor. | PASS (source checks); authenticated content and assistive-tech testing remain BLOCKED. |
| Admin Auth account provisioning (P1) | Browser clients have no privileged Firebase Auth account-management API; no trusted backend is configured. | No client-side Admin SDK or service credentials were added. README and UI state that Auth accounts require trusted manual provisioning. | BLOCKED by Spark/no-backend constraint; do not claim in-dashboard Auth provisioning. |
| Collection scale/realtime (P2) | Full collection reads and no server/background process. | Misleading “Live” user labels and serial report fallbacks are corrected, but reads remain unpaginated and no `onSnapshot` listener/scheduler was introduced. | PARTIAL; remaining scale and stale-state risks disclosed below. |
| Authenticated workflows / responsive matrix / real-data exports | No authorized test identities or isolated UI Firebase configuration were supplied. | Public UI was exercised locally; selected security and workflow paths were seeded only in the Firestore Emulator. No synthetic dashboard data or production writes were used. | BLOCKED for authenticated UI and actual Firestore CSV download verification. |

### Files changed

- `firestore.rules` — exact marks-history/post-write equality, optional `tokenHash` identity preservation, and paired Student/user batch mapping.
- `js/admin.js` — accurate snapshot labels and errors, linked-profile management path, report search, role/profile mapping, Student batch selection, and ID reservation.
- `js/faculty.js` — report filtering and accessible search labels; session UI language no longer implies trusted server minting.
- `js/student.js` — explicit dashboard data-unavailable state rather than a zero-valued fallback.
- `js/utils.js` — shared report row filtering.
- `README.md` — accurate Spark QR architecture, provisioning limits, screenshot-sharing risks, test and deployment guidance.
- `package.json` — explicit Node ESM mode and expanded syntax/utility test command.
- `tests/firestore.rules.test.mjs` — isolated role, QR, session, attendance, PC, marks, batch, and registration tests.
- `tests/utils.test.mjs` — CSV formula escaping and report filtering tests.
- `HACKATHON_READINESS_AUDIT.md` — current classifications, evidence, changes, blockers, and deployment guidance.

### Firestore rules and schema

- No collection/schema migration or production data change was performed.
- `session_secrets` remains a private collection holding only token hashes and expiry; Attendance stores a hash, never the raw QR token.
- Rules enforce role/assignment scoping, session/status/expiry checks, Attendance identity and atomic audit, PC locking/release, and complete marks history.
- Student batch changes require `users/{uid}` and `students/{uid}` to contain the same valid batch in the same atomic operation. Student-ID changes create a `student_registration_ids/{studentId}` reservation; previous IDs remain reserved to avoid reassignment collisions.
- Rules preserve optional `tokenHash` identity for legacy/manual rows and compare the entire linked marks-history map with the final marks record.
- Existing user data was not backfilled, deleted, or silently rewritten.

### Tests and browser evidence

| Check | Result | Evidence |
|---|---|---|
| `npm test` | PASS | Syntax checks for application modules and 3 utility tests passed. |
| `npm run test:rules` | PASS | 12 Firestore Emulator tests passed against `demo-bvc-smart-solutions`; includes one-sided profile update and duplicate ID reservation denials. |
| `git diff --check` | PASS | No whitespace errors in the reviewed worktree changes. |
| Public responsive routes | PASS | Home, About, How-to-use, Login, Register, Check-in checked at 320, 360, 375, 393, 414, 768, 820, 1024, 1280, 1440, and 1920px; 66 route/width pairs, no overflow. Browser viewport rounding differed by at most 1px. |
| Public mobile navigation/icons | PASS | Menu open/Escape-close worked; all observed Lucide placeholders initialized. |
| Admin/Faculty/Student authenticated browser workflows and responsive widths | BLOCKED | No authorized role accounts or isolated browser-Firebase configuration provided. |
| CSV row export from actual authorized Firestore data | BLOCKED | Mapping/query tests and CSV utility tests passed, but no authenticated browser export was run. |
| Production rules, live records, deployment, and security headers | NOT TESTED | No production Firebase/Vercel access was used. |

### Remaining risks and deployment

- A QR URL or screenshot is a bearer credential. A currently enrolled student can share it; Rules prove possession of a valid short-lived token, not physical presence or who physically scanned it.
- The browser creates the QR token; this is not trusted server-side token minting. Strong trusted issuance/replay controls require a backend such as Cloud Functions or Cloud Run. Cloud Functions deployment generally requires Blaze; costs and deployment are separate approval decisions. No paid service was introduced.
- With Firebase Spark and no trusted scheduler, scheduled/expired session documents may not transition while all clients are closed. End-time and expiry restrictions are still enforced at check-in; Faculty page visits reconcile stored status.
- Admin/Faculty Auth creation remains a manual trusted setup step; the Admin UI cannot securely create Auth users.
- Existing Student-ID reservations were not backfilled. The new rules prevent reuse of IDs that are already reserved, but duplicate legacy IDs without reservation documents require a separate inventory/migration plan before uniqueness can be guaranteed for all existing records.
- Large Firestore reads remain unpaginated; no realtime listener, concurrency/load study, Lighthouse, screen-reader, or device testing was done.
- Authenticated dashboards, profile/card/table actions, real marks/attendance records, and CSV downloads still need testing in an isolated Firebase project before a live demo with real student data.
- No migration, GitHub push, or deployment was performed. After approving the target project, run `npm test` and `npm run test:rules`, review/deploy Firestore rules/indexes using the repository's deployment command, provision Admin/Faculty Auth accounts and profiles through a trusted process, then validate each role and export against non-production records before Vercel/Firebase Hosting deployment.

**Final readiness: NOT CERTIFIED for a live real-data hackathon demo.** Security-rule regressions and selected workflows pass in the Emulator, but authenticated end-to-end UI workflows, live exports, and target-project deployment remain BLOCKED/NOT TESTED.
