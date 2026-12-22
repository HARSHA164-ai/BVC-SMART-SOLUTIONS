# BVC Smart Solution

Spark-plan Smart Lab Attendance & Marks Tracker built with HTML5, CSS3, Bootstrap 5, ES modules, Firebase Authentication, and Cloud Firestore. No Cloud Functions or billing-dependent services are used.

## Features

- Admin, faculty, and student role-based dashboards
- Firebase Authentication with account activation checks
- Firestore-backed student, faculty, batch, laboratory, PC, session, attendance, and marks records
- Secure server-side QR token creation and attendance submission
- Manual attendance and mandatory faculty correction audit
- PC allocation and student PC visibility
- 20-mark observation assessment with range validation
- CSV exports for attendance and marks
- Responsive navigation and mobile-ready UI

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
firebase deploy --only firestore:rules,firestore:indexes,functions
```

## 3. Initial role provisioning

Roles must not be selected during public signup. Create users in Firebase Authentication, then create the matching profile:

- `users/{uid}`: `{ role: "admin", active: true, displayName, email }`
- Admin accounts must be provisioned manually or through a future trusted admin workflow.
- `students/{uid}` must include `batchId`, `studentId`, `name`, and `active`.
- `faculty/{uid}` must include `displayName`, `active`, and assigned batch/lab arrays.

Do not place a service account private key in this repository or in frontend files.

## 4. Run locally

```bash
npm run serve
```

Open `http://localhost:3000/login.html`.

There is no Cloud Functions emulator or billing-dependent backend.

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
- Token validity and batch membership are validated in `submitAttendance`.
- Duplicate attendance and session closure are enforced transactionally.
- Faculty overrides require a reason and create an immutable audit record.
- QR verification is performed by Firestore rules and transactions, but it is not trusted anti-fraud verification. A shared QR link or screenshot can be presented from a non-enrolled device if the user later authenticates as an enrolled student.

## 9. Live demo walkthrough

1. Sign in as admin and create the initial batches, labs, PCs, faculty, and students.
2. Sign in as faculty and start a lab session.
3. The faculty receives a session-specific QR token.
4. Sign in as an enrolled student and open the check-in link.
5. Submit attendance; the server verifies role, account status, batch, session, token expiry, and duplicate state.
6. Enter marks and allocate PCs.
7. Sign in as student to verify personal attendance, marks, and PC allocation.

## 10. Remaining deployment requirement

The repository intentionally contains no Firebase credentials or private keys. Configure `js/firebase-config.js` with values from the Firebase web app before live use.
