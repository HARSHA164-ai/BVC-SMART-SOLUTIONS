# BVC Smart Solution Architecture Map

## 1. Application architecture

- Static HTML/CSS/JavaScript single-page-style multi-page application.
- Firebase Authentication provides identity.
- Cloud Firestore provides role profiles and application records.
- Firestore Security Rules are the authorization boundary.
- Firebase Spark has no application backend or scheduled server process.
- Vercel and Firebase Hosting are deployment options.
- QR, report, and dashboard behavior runs in the browser.

## 2. Page-to-script map

| Page | Primary module | Role |
|---|---|---|
| `index.html` | `js/public.js` | Public |
| `about.html` | `js/public.js` | Public |
| `how-to-use.html` | `js/public.js` | Public |
| `login.html` | `js/auth.js` | Public |
| `register.html` | `js/register.js`, `js/utils.js` | Public/Student registration |
| `checkin.html` | `js/attendance.js`, `js/qr-scanner.js` | Student |
| `admin.html` | `js/admin.js`, `js/dashboard.js`, `js/reports.js` | Admin |
| `faculty.html` | `js/faculty.js`, `js/dashboard.js`, `js/reports.js` | Faculty |
| `student.html` | `js/student.js`, `js/dashboard.js` | Student |

## 3. Firestore collection map

| Collection | Purpose | Primary access |
|---|---|---|
| `users/{uid}` | Authentication role, active state, account/profile fields | Owner/Admin |
| `students/{uid}` | Student academic profile | Student-owner/Faculty assignment/Admin |
| `faculty/{uid}` | Faculty assignments and profile | Faculty-owner/Admin |
| `batches/{id}` | Institution batch records | Admin; scoped Faculty/Student |
| `registration_batches/{id}` | Public active registration mapping | Public read |
| `student_registration_ids/{studentId}` | Student ID reservation | Student registration/Admin |
| `labs/{id}` | Laboratory records | Admin; assigned Faculty |
| `lab_pcs/{id}` | Physical PC status and lock | Admin; assigned Faculty; allocated Student |
| `lab_sessions/{id}` | Session schedule/status/identity | Scoped Faculty/Admin/Same-batch Student |
| `session_codes/{code}` | 8-digit code reservation | Faculty create |
| `session_secrets/{sessionId}` | Private token hash and expiry | Faculty/Admin |
| `attendance/{sessionId_studentUid}` | One attendance record per Student/session | Student-owner/assigned Faculty/Admin |
| `attendance_audit_logs/{id}` | Attendance corrections | Assigned Faculty/Admin |
| `pc_allocations/{id}` | PC/session/student allocation history | Assigned Faculty/Admin/Student |
| `observation_marks/{sessionId_studentUid}` | Final 20-mark assessment | Student-owner/assigned Faculty/Admin |
| `observation_mark_history/{id}` | Atomic marks update history | Assigned Faculty/Admin |

## 4. Authentication flow

1. Firebase Authentication creates or signs in a browser account.
2. `users/{uid}` supplies role and active state.
3. `requireRole()` enforces the route role and deactivated-account state.
4. Admin role changes update `users` and any required `students` or `faculty` profile atomically.
5. Firebase Auth deletion remains a trusted Administrator/SDK operation outside this browser-only implementation.

## 5. Role permissions

- Admin: manage institution records, profiles, assignments, and report reads permitted by rules.
- Faculty: create/update assigned sessions and scoped attendance/marks/PC records.
- Student: read own profile, own attendance/marks/allocations, and same-batch permitted session information.
- Rules, not UI conditions, are the security boundary.

## 6. Session workflow

1. Faculty creates `SCHEDULED` or `ACTIVE` session with an 8-digit code reservation.
2. Faculty activation uses a private token hash in `session_secrets`.
3. QR links contain the session ID and raw bearer token fragment.
4. Critical writes validate status and end time.
5. Dashboard loads reconcile overdue scheduled/active sessions.
6. Completion/cancellation releases occupied PCs and deletes the secret.

Spark limitation: closed browsers cannot guarantee a background status transition. Expiry is enforced by rules and reconciled on authorized workspace actions.

## 7. Attendance workflow

- QR and manual writes produce `attendance/{sessionId_studentUid}`.
- Manual/QR writes validate Student identity and session batch/status.
- Corrections require a mandatory reason and an atomic matching audit document.
- Student reads are limited to own attendance.
- Faculty reads are limited to assigned session/batch records.

## 8. Marks workflow

- Faculty writes marks for active/completed assigned sessions.
- Components, blanks, ranges, total, and Student/session identity are validated.
- Marks updates create matching history atomically.
- Students read only own marks.

## 9. Reporting workflow

- Admin loads authorized collection records and maps Student/session details.
- Faculty loads sessions for assigned batch/lab scope, then loads matching Attendance/Marks records.
- CSV output uses UTF-8 BOM, CRLF rows, quoting, and formula-prefix neutralization.
- Export functions reject empty result sets instead of creating header-only success exports.

## 10. Module dependencies

- `guards.js` -> Firebase Auth/Firestore profile role verification.
- `dashboard.js` -> shared shell, navigation, global search, mobile menu, icons.
- `admin.js` -> institution/user/report modules.
- `faculty.js` -> session/attendance/PC/marks/report workflows.
- `student.js` -> own-record dashboard/profile workflows.
- `attendance.js` -> QR Student submission.
- `reports.js` -> report row mapping and CSV export adapters.
- `utils.js` -> escaping, CSV, icons, dialogs, QR helpers.
