# Bug Fix Changelog

## Admin role changes

- **Issue:** Changing a role updated only `users/{uid}`.
- **Root cause:** Role profile creation and role assignment were separate/omitted.
- **Fix:** `js/admin.js` now creates or merges `students/{uid}` or `faculty/{uid}` in the same `writeBatch` as the role update.
- **Security:** `firestore.rules` requires corresponding profile data and batch/assignment state through `getAfter()`.
- **Evidence:** Emulator test "Admin role changes create the matching role profile atomically" passes.

## Confirmation dialog labels

- **Issue:** Every confirmation displayed "End Session".
- **Root cause:** `confirmAction()` used one hardcoded accept label.
- **Fix:** `js/utils.js` accepts title, confirm, and cancel labels plus destructive styling.
- **Evidence:** Admin deactivate and Faculty end/cancel call contextual labels in source.

## Scheduled session editing

- **Issue:** Scheduled sessions had no edit workflow and rules only allowed lifecycle writes.
- **Root cause:** Session update rules and UI omitted scheduled-field editing.
- **Fix:** Faculty can edit subject, batch, laboratory, date, start/end time and duration; rules restrict edits to future scheduled sessions.
- **Evidence:** Emulator test verifies assigned scheduled edits pass and ownership changes fail.

## Cryptographic session codes

- **Issue:** Session codes used browser randomness (`Math.random`).
- **Root cause:** Non-cryptographic generation.
- **Fix:** `js/faculty.js` now uses `crypto.getRandomValues()` and retries reserved codes transactionally.
- **Evidence:** Syntax tests pass; transaction collision behavior remains browser/production unverified.

## Student lab-session visibility

- **Issue:** Student dashboard had no Lab Sessions section.
- **Root cause:** Navigation omitted session rendering.
- **Fix:** `js/student.js` now includes a Lab Sessions section scoped by the Student batch.
- **Evidence:** Syntax check passes; authenticated Firestore rendering remains blocked.

## QR Check-in narrow-screen overflow

- **Issue:** The QR scanner video could overflow a 320px viewport.
- **Root cause:** html5-qrcode video retained a 360px intrinsic layout width.
- **Fix:** `css/style.css` caps the card/scanner and forces scanner video/canvas to 100%.
- **Evidence:** Local browser check at 320px passes without horizontal document overflow.

## Registration copy

- **Issue:** The registration form incorrectly referenced an exact batch ID.
- **Root cause:** Copy did not match the active batch dropdown.
- **Fix:** `register.html` now asks the Student to choose an active batch.
- **Evidence:** Public browser snapshot passes; no live batches were available.

## CSV content

- **Issue:** CSV content construction was not directly unit-tested.
- **Root cause:** Download logic was embedded in `downloadCsv`.
- **Fix:** Exported `buildCsvContent()` and added a seeded-row unit test.
- **Evidence:** Four utility tests pass.
