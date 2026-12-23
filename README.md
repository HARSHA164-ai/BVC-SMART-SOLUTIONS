# BVC Smart Solution

Spark-plan Smart Lab Attendance & Marks Tracker built with HTML5, CSS3, Bootstrap 5, ES modules, Firebase Authentication, and Cloud Firestore. No Cloud Functions or billing-dependent services are used.

## Features

- Admin, faculty, and student role-based dashboards
- Firebase Authentication with account activation checks
- Firestore-backed student, faculty, batch, laboratory, PC, session, attendance, and marks records
- Short-lived QR check-in validated by Firestore Security Rules
- Manual attendance and mandatory faculty correction audit
- PC allocation and student PC visibility
- 20-mark observation assessment with range validation
- CSV exports for attendance and marks
- Responsive navigation and mobile-ready UI

## Public website

The public landing page is `/` (also available as `index.html`). The public routes are `/about`, `/how-to-use`, `/register`, and `/login`. Vercel's `cleanUrls` setting serves these `.html` pages without extensions. Existing protected routes (`/admin`, `/faculty`, `/student`, and `/checkin`) are unchanged.

The college introduction is an explicitly marked placeholder: add only institution information verified and approved by BVC College before publishing.

## Student registration

Student registration is available at `/register`. It creates a Firebase Authentication account and, in one Firestore batch, creates `users/{uid}`, `students/{uid}`, and `student_registration_ids/{STUDENT_ID}` records. Public registration always writes `role: "student"`; the role is not selectable. Firestore rules require the matching student and user records to be created together by the authenticated owner, and registration ID claims cannot be updated by users. Passwords are handled only by Firebase Authentication.

Deploy the Firestore rules before enabling public registration:

```bash
firebase deploy --only firestore:rules
```

Before opening registration, reserve each existing student's ID in `student_registration_ids/{STUDENT_ID}` (uppercase letters, digits and hyphens) with the matching `uid`, `studentId`, and a creation timestamp. This prevents a public registration from reusing an ID in existing records that were created before the reservation collection was introduced. These reservation records are private to administrators. The registration form asks students for the exact batch ID supplied by the institution.

## 1. Firebase setup

1. Create a Firebase project.
2. Add a Web app under Project settings.
3. Copy the web app configuration into `js/firebase-config.js`.
   The module initializes the Firebase app once and exports the shared `app`, `auth`, and `db` instances.
4. Enable Email/Password authentication.
5. Create Cloud Firestore in production mode.
6. Keep the project on the Firebase Spark (free) plan.

## 2. Deploy security rules and indexes

```bash
npm install -g firebase-tools
firebase login
firebase use --add
firebase deploy --only firestore:rules,firestore:indexes
```

## 3. Initial role provisioning

Admin and faculty accounts must be provisioned by a trusted administrator. Create users in Firebase Authentication, then create the matching Firestore profile. The browser-only Admin screen cannot create Firebase Authentication accounts, and no service-account credentials belong in the client:

- `users/{uid}`: `{ role: "admin", active: true, displayName, email }`
- Admin accounts must be provisioned manually or through a future trusted admin workflow.
- `students/{uid}` must include `batchId`, `studentId`, `name`, and `active`. New student registrations create this profile atomically with the corresponding user profile.
- `faculty/{uid}` must include `displayName`, `active`, and assigned batch/lab arrays.

Do not place a service account private key in this repository or in frontend files.

## 4. Run locally

```bash
npm run serve
```

Open `http://localhost:3000/login.html`.

There is no Cloud Functions emulator or billing-dependent backend.

Run the Firestore Security Rules regression tests against the isolated `demo-bvc-smart-solutions` Emulator project with `npm run test:rules`. These tests do not connect to production.

## 5. GitHub

```bash
git init
git add .
git commit -m "Build BVC Smart Solution"
git branch -M main
git remote add origin <YOUR_GITHUB_REPOSITORY_URL>
git push -u origin main
```

## 6. Vercel

1. Import the GitHub repository in Vercel.
2. Use the repository root as project directory.
3. Framework preset: Other.
4. Build command: none.
5. Output directory: root (`.`).
6. Deploy.

The included `vercel.json` enables clean routing and SPA fallback. Firebase Hosting can alternatively be used, with `firebase deploy --only hosting`.

## 7. Required Firestore collections

`users`, `students`, `faculty`, `batches`, `labs`, `lab_pcs`, `lab_sessions`, `attendance`, `pc_allocations`, `observation_marks`, `attendance_audit_logs`, and `notifications`.

The attendance document ID is `"{sessionId}_{studentUid}"`; this provides one attendance record per student per session.

## 8. Security notes

- Frontend role guards improve navigation but are not security controls. Firestore rules enforce authorization.
- Create the initial admin and faculty/student Authentication accounts in the Firebase Console. This is a trusted manual provisioning step because Spark has no privileged server-side account creation service.
- Do not relax the rules.
- Attendance QR status is not accepted from the student.
- QR tokens are generated in the Faculty browser. Only a SHA-256 token hash and expiry are stored in the Faculty-readable `session_secrets` collection; Students cannot read that collection or `session_codes`. Session documents expose no raw nonce. Firestore Rules compare a submitted token hash against the current secret hash and enforce batch membership, session status, expiry, identity, and duplicate prevention.
- This Spark-plan design is not trusted server-side token issuance or anti-fraud verification. A QR link or screenshot is a bearer credential and can be shared with an enrolled student; successful check-in proves access to the current token, not physical presence. No client-only implementation can prevent screenshot sharing.
- Stronger trusted issuance or anti-replay guarantees require a trusted backend (for example Cloud Functions or Cloud Run) to mint/consume signed short-lived tokens. That requires separate deployment and billing-plan review (Cloud Functions deployment generally requires Blaze; usage may incur charges). No paid service is enabled by this repository.
- Duplicate attendance and session closure are enforced transactionally.
- Faculty overrides require a reason and create an immutable audit record.
- QR verification is performed by Firestore rules and transactions, but it is not trusted anti-fraud verification. A shared QR link or screenshot can be presented from a non-enrolled device if the user later authenticates as an enrolled student.

## 9. Live demo walkthrough

1. Provision the initial Admin and Faculty Auth accounts and profiles through the trusted setup process above. Create batches, labs, and PCs in the Admin dashboard; students can register against an active published batch.
2. Sign in as faculty and start a lab session.
3. The faculty receives a session-specific QR token.
4. Sign in as an enrolled student and open the check-in link.
5. Submit attendance; Firestore Rules validate role, account status, batch, session, token hash/expiry, and duplicate state.
6. Enter marks and allocate PCs. Session start/end transitions are reconciled when Faculty pages are used; Firestore Rules still reject check-ins after the configured end time. With no trusted scheduler on Spark, a session's stored status cannot be guaranteed to transition while every client is closed.
7. Sign in as student to verify personal attendance, marks, and PC allocation.

## 10. Remaining deployment requirement

The repository intentionally contains no Firebase credentials or private keys. Configure `js/firebase-config.js` with values from the Firebase web app before live use.
