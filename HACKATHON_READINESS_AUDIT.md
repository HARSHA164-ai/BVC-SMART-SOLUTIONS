# BVC Smart Solution - Hackathon Readiness Audit

**Audit date:** 2026-07-14
**Repository revision inspected:** `4e73762` (`update`)
**Audit mode:** Read-only source review and local browser checks. No Firebase data, accounts, source code, or deployment were changed.

## Current revalidation and pre-implementation checklist

**Revalidated:** 2026-12-23  
**Current branch / commit:** `main` / `4e73762` (`update`)  
**Initial worktree:** no tracked changes; this audit report was the only untracked file. The current source revision is the same commit cited by the original audit, so no later source commit introduced regressions.

The report was reread in full and its source-level findings were compared with the current tracked rules and application modules before implementation. The classifications below are based on the current source, not a production Firestore run.

| Prior finding | Current classification | Revalidation evidence |
|---|---|---|
| Students can read session docs containing QR nonces; all active users can read session-code docs | STILL PRESENT | `firestore.rules` session and session-code read rules; `faculty.js` writes/rotates `qrNonce`; `attendance.js` checks it. |
| Faculty can read all student profiles; Students can read sessions across batches | STILL PRESENT | `firestore.rules` student/session read rules; Faculty client reads the full student collection in several flows. |
| Attendance updates can bypass a linked correction audit and mutate identity fields | STILL PRESENT | `firestore.rules` attendance update and audit-log create rules; UI transaction writes both but the rules do not require the pair. |
| Scheduled sessions cannot be activated by Faculty under the current update rule | STILL PRESENT | `faculty.js` reconciles `scheduled -> active`; `firestore.rules` Faculty update branch requires old status `active`. |
| Faculty PC-allocation reads are not scoped to the rule's `facultyUid` condition | STILL PRESENT | `faculty.js` queries all allocations or filters only by `sessionId`; `firestore.rules` restricts reads by the document's owner. |
| Completed-session marks are offered by the client but rejected by rules | STILL PRESENT | `faculty.js` selects active/completed; `firestore.rules` permits writes only for active sessions. |
| A physical PC can be allocated in multiple sessions and released inconsistently | STILL PRESENT | Allocation IDs include session ID; client does not reject an already occupied PC; session close marks PCs available. |
| Admin-generated batch IDs are not surfaced for registration | STILL PRESENT | Admin uses `addDoc` and table columns omit the generated batch ID; registration asks for the exact ID. |
| CSV values are quoted but formula prefixes are not neutralized | STILL PRESENT | `utils.js` `csvEscape`; report rows include user-provided student names. |
| QR scanner accepts a matching path on any origin | STILL PRESENT | `qr-scanner.js` checks path/query keys without checking origin. |
| Admin UI cannot provision Firebase Auth users for Student/Faculty | STILL PRESENT | `admin.js` explicitly throws and README documents manual provisioning. |
| Student Profile reads a batch ID not written to the user profile | STILL PRESENT | `register.js` writes batch only to `students/{uid}`; `student.js` renders the guard's `users/{uid}` profile. |
| Student dashboard labels an unordered mark as latest | STILL PRESENT | `student.js` uses the last element of an unordered marks query. |
| Blank mark inputs can be accepted as zero | STILL PRESENT | `faculty.js` converts input values with `Number("")` before validation. |
| Session, attendance, and workspace search controls are inactive | STILL PRESENT | Inputs are rendered; no corresponding filter handlers are registered. |
| Admin overview actions and Analytics are placeholders | STILL PRESENT | `admin.js` renders inert overview buttons and static Analytics panels. |
| Dynamic icons are not initialized consistently after rendering | PARTIALLY FIXED | Some overview/user-management paths call Lucide, but several dynamic section render paths do not. |
| Dashboard modal semantics and focus management are incomplete | STILL PRESENT | Admin/Faculty modal markup lacks dialog semantics and focus handling; shared confirmation dialog only partially addresses this. |
| Unpaginated reads, misleading "Live" labels, no realtime listeners, and serial report lookups | STILL PRESENT | Collection reads and report fallback lookups remain; no `onSnapshot` use found. |
| Public pages have horizontal overflow | NOT REPRODUCIBLE | Prior local measurements recorded no public-page overflow; the exact prior width-count inconsistency remains disclosed below. |
| Authenticated workflows, Firebase rules behavior, and live CSV records | BLOCKED | No authorized accounts, test dataset, or Emulator suite existed at the initial check. |
| Authenticated dashboard responsive matrix | BLOCKED | No authenticated role pages were available for the original browser run. |

### Additional current issues not listed in the earlier audit

These are already present at the same inspected commit; they were newly identified during revalidation, not introduced by a later commit:

- **P1: Faculty can mutate arbitrary PC document fields.** The `lab_pcs` update rule checks only that a Faculty's requested status is in an allowed set; it does not bind changes to an authorized allocation.
- **P1: Session updates are under-constrained.** A Faculty can update arbitrary fields of an owned active session while satisfying the current status/owner check.
- **P1: QR attendance rules permit `completed` sessions.** The client rejects completed sessions, but the create rule allows `active` or `completed`; the rule must be the authoritative restriction.
- **P1: Marks totals/history are not fully verifiable.** Rules do not prove `total` equals the component sum or require a linked history entry for an update.
- **P1: Manual/QR attendance payload identity fields are incompletely constrained.** Rules do not consistently require `facultyUid`, `batchId`, and all identity fields to match the trusted session/student documents.
- **P1: Faculty assignment fields are documented but not implemented.** The README calls for assigned batch/lab arrays, but no concrete assignment field names or client/rules enforcement exist.
- **P2: User-profile edits are non-atomic.** Admin updates `users/{uid}` and the corresponding role profile in separate writes, allowing partial profile changes.
- **P2: QR secret material is also persisted in the attendance record.** The student can read their own attendance row; a one-way token hash should be stored instead of the raw QR value.

### Remediation checklist created before implementation

- [x] Re-read the complete prior audit and record current branch, commit, and worktree state.
- [x] Compare prior findings against current Firestore rules and client source; classify each finding above.
- [x] Identify additional current issues and document the emulator/runtime limitations.
- [ ] Protect QR secrets and session reads; scope Faculty and Student access in rules and matching queries.
- [ ] Align session transitions, QR expiry, completed-session restrictions, and Spark-safe lazy reconciliation.
- [ ] Make PC locks globally unique and release/history operations transactionally consistent.
- [ ] Make attendance corrections atomic, auditable, and identity-preserving.
- [ ] Align marks policy, validation, history, and Student/dashboard views.
- [ ] Repair batch publication/selection, profile mapping, and Faculty assignments without silently migrating existing data.
- [ ] Verify authorized report rows, CSV safety, filters, and dashboard/accessibility defects.
- [ ] Add isolated Firebase Emulator rules/workflow tests and exercise authenticated role pages at the requested widths.
- [ ] Update this report with changes, evidence, deployment steps, and residual risks.

## 1. Executive verdict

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

## 14. Verification matrix and remaining issues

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

**Remaining issues:** the P0 QR exposure and P1 client/rules mismatches are sufficient to block a real-data demo. Authenticated behavior is still unverified; do not treat source inspection or a passing syntax script as proof that Firebase workflows work.
