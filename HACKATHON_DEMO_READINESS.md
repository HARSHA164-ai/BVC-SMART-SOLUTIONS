# Hackathon Demo Readiness

**Verdict: NOT READY**

## Ready now

- Public marketing and navigation pages.
- Login and protected-route redirects.
- Firestore rule isolation tests.
- QR and session rule safety selected in Emulator.
- CSV utility and formula protection tests.
- Cryptographically generated 8-digit session code client logic.
- Atomic role profile and batch profile enforcement.
- Scheduled-session edit rule/client workflow.

## Critical blockers

1. No authorized live Admin/Faculty/Student test accounts.
2. Live registration currently has no open batch.
3. No live session/attendance/PC/marks data tested.
4. Real CSV exports not inspected.
5. Production rules/deployment not verified.
6. Authenticated dashboard responsiveness not verified.
7. QR camera and screenshot/replay behavior not browser-tested.

## Safe demo preparation

Use an isolated Firebase project or Emulator, provision test Auth accounts and profiles through a trusted process, publish one active registration batch, seed non-production sessions/batches/labs/PCs, and run the role workflows and CSV exports.

Do not claim:
- QR proves physical presence.
- Firebase Auth deletion is implemented by the browser.
- Spark guarantees background session completion while all browsers are closed.
- 100/100 quality or production readiness.
