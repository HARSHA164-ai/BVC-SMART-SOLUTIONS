import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, beforeEach, test } from "node:test";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment
} from "@firebase/rules-unit-testing";
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  runTransaction,
  serverTimestamp,
  setLogLevel,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  query
} from "firebase/firestore";

const projectId = "demo-bvc-smart-solutions";
const facultyUid = "faculty-1";
const studentUid = "student-1";
const tokenHash = "a".repeat(64);
let testEnv;
setLogLevel("silent");

function futureTimestamp(milliseconds = 60 * 60 * 1000) {
  return Timestamp.fromMillis(Date.now() + milliseconds);
}

function pastTimestamp(milliseconds = 60 * 1000) {
  return Timestamp.fromMillis(Date.now() - milliseconds);
}

async function seedBase() {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    const session = (overrides = {}) => ({
      facultyUid,
      batchId: "batch-1",
      labId: "lab-1",
      subject: "Programming Lab",
      sessionCode: "12345678",
      status: "active",
      sessionDate: "2026-12-23",
      startAt: pastTimestamp(),
      endAt: futureTimestamp(),
      expiresAt: futureTimestamp(10 * 60 * 1000),
      duration: 60,
      qrNonce: null,
      activeAllocationCount: 0,
      createdAt: pastTimestamp(),
      updatedAt: pastTimestamp(),
      ...overrides
    });
    const documents = [
      ["users/faculty-1", { role: "faculty", active: true }],
      ["users/faculty-2", { role: "faculty", active: true }],
      ["users/student-1", { role: "student", active: true, batchId: "batch-1" }],
      ["users/student-2", { role: "student", active: true, batchId: "batch-2" }],
      ["users/admin-1", { role: "admin", active: true }],
      ["faculty/faculty-1", {
        active: true,
        assignedBatchIds: ["batch-1"],
        assignedLabIds: ["lab-1"]
      }],
      ["faculty/faculty-2", {
        active: true,
        assignedBatchIds: ["batch-2"],
        assignedLabIds: ["lab-1"]
      }],
      ["students/student-1", {
        active: true,
        batchId: "batch-1",
        studentId: "BVC-001",
        name: "Student One",
        email: "student1@example.test"
      }],
      ["students/student-2", {
        active: true,
        batchId: "batch-2",
        studentId: "BVC-002",
        name: "Student Two",
        email: "student2@example.test"
      }],
      ["student_registration_ids/BVC-001", {
        uid: studentUid,
        studentId: "BVC-001",
        createdAt: pastTimestamp()
      }],
      ["batches/batch-1", { name: "Batch 1", code: "B1", active: true }],
      ["batches/batch-2", { name: "Batch 2", code: "B2", active: true }],
      ["labs/lab-1", { name: "Lab 1", active: true }],
      ["lab_sessions/session-1", session()],
      ["lab_sessions/session-2", session({ sessionCode: "23456789" })],
      ["lab_sessions/session-foreign", session({
        facultyUid: "faculty-2",
        batchId: "batch-2",
        sessionCode: "34567891"
      })],
      ["lab_sessions/session-expired", session({ sessionCode: "45678912" })],
      ["session_codes/12345678", {
        code: "12345678",
        sessionId: "session-1",
        facultyUid,
        createdAt: pastTimestamp()
      }],
      ["session_secrets/session-1", {
        sessionId: "session-1",
        facultyUid,
        tokenHash,
        expiresAt: futureTimestamp(10 * 60 * 1000),
        updatedAt: pastTimestamp()
      }],
      ["session_secrets/session-expired", {
        sessionId: "session-expired",
        facultyUid,
        tokenHash,
        expiresAt: pastTimestamp(),
        updatedAt: pastTimestamp()
      }],
      ["lab_pcs/pc-doc-1", {
        pcNumber: "PC-01",
        labId: "lab-1",
        status: "available",
        currentSessionId: null,
        currentStudentUid: null
      }]
    ];
    await Promise.all(documents.map(([path, data]) => setDoc(doc(db, path), data)));
  });
}

function attendancePayload(overrides = {}) {
  return {
    sessionId: "session-1",
    studentUid,
    studentId: "BVC-001",
    studentName: "Student One",
    batchId: "batch-1",
    facultyUid,
    status: "present",
    source: "qr",
    recordedAt: serverTimestamp(),
    tokenHash,
    ...overrides
  };
}

async function createPcAllocation(db, sessionId) {
  const sessionRef = doc(db, "lab_sessions", sessionId);
  const pcRef = doc(db, "lab_pcs", "pc-doc-1");
  const studentRef = doc(db, "students", studentUid);
  const pcAllocationRef = doc(db, "pc_allocations", `${sessionId}_pc-doc-1`);
  const studentAllocationRef = doc(db, "pc_allocations", `${sessionId}_${studentUid}`);

  await runTransaction(db, async (transaction) => {
    const [sessionSnap, pcSnap, studentSnap] = await Promise.all([
      transaction.get(sessionRef),
      transaction.get(pcRef),
      transaction.get(studentRef)
    ]);
    assert.ok(sessionSnap.exists());
    assert.ok(pcSnap.exists());
    assert.ok(studentSnap.exists());
    const allocation = {
      pcId: "pc-doc-1",
      studentUid,
      sessionId,
      facultyUid,
      status: "occupied",
      allocatedAt: serverTimestamp()
    };
    transaction.set(pcAllocationRef, allocation);
    transaction.set(studentAllocationRef, allocation);
    transaction.update(pcRef, {
      status: "occupied",
      currentSessionId: sessionId,
      currentStudentUid: studentUid,
      updatedAt: serverTimestamp()
    });
    transaction.update(sessionRef, {
      activeAllocationCount: sessionSnap.data().activeAllocationCount + 1,
      updatedAt: serverTimestamp()
    });
  });
}

before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId,
    firestore: {
      rules: await readFile(new URL("../firestore.rules", import.meta.url), "utf8")
    }
  });
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await seedBase();
});

after(async () => {
  await testEnv?.cleanup();
});

test("students can read only same-batch sessions, never session secrets or codes", async () => {
  const db = testEnv.authenticatedContext(studentUid).firestore();
  await assertSucceeds(getDoc(doc(db, "lab_sessions", "session-1")));
  await assertFails(getDoc(doc(db, "lab_sessions", "session-foreign")));
  await assertFails(getDoc(doc(db, "session_secrets", "session-1")));
  await assertFails(getDoc(doc(db, "session_codes", "12345678")));
  await assertFails(getDocs(collection(db, "session_codes")));
});

test("QR attendance validates batch, token, expiry, status, and duplicate identity", async () => {
  const db = testEnv.authenticatedContext(studentUid).firestore();
  const attendanceRef = doc(db, "attendance", `session-1_${studentUid}`);
  await assertFails(setDoc(attendanceRef, attendancePayload({ tokenHash: "b".repeat(64) })));
  await assertSucceeds(setDoc(attendanceRef, attendancePayload()));
  await assertFails(setDoc(attendanceRef, attendancePayload()));
  await assertFails(setDoc(
    doc(testEnv.authenticatedContext("student-2").firestore(), "attendance", `session-1_student-2`),
    attendancePayload({ studentUid: "student-2", studentId: "BVC-002", studentName: "Student Two", batchId: "batch-2" })
  ));
  await assertFails(updateDoc(attendanceRef, { studentUid: "student-2" }));

  await testEnv.withSecurityRulesDisabled(async (context) => {
    const adminDb = context.firestore();
    await updateDoc(doc(adminDb, "lab_sessions", "session-2"), {
      status: "completed",
      expiresAt: pastTimestamp()
    });
  });
  await assertFails(setDoc(
    doc(db, "attendance", `session-2_${studentUid}`),
    attendancePayload({ sessionId: "session-2" })
  ));
  await assertFails(setDoc(
    doc(db, "attendance", `session-expired_${studentUid}`),
    attendancePayload({ sessionId: "session-expired" })
  ));
});

test("Faculty can activate a due scheduled session with a private token hash", async () => {
  const db = testEnv.authenticatedContext(facultyUid).firestore();
  const sessionRef = doc(db, "lab_sessions", "session-1");
  const secretRef = doc(db, "session_secrets", "session-1");
  const expiresAt = futureTimestamp(5 * 60 * 1000);
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const adminDb = context.firestore();
    const sessionRef = doc(adminDb, "lab_sessions", "session-1");
    const snapshot = await getDoc(sessionRef);
    await setDoc(sessionRef, { ...snapshot.data(), status: "scheduled", expiresAt: futureTimestamp() });
    await deleteDoc(doc(adminDb, "session_secrets", "session-1"));
  });

  await assertSucceeds(runTransaction(db, async (transaction) => {
    transaction.update(sessionRef, {
      status: "active",
      startedAt: serverTimestamp(),
      expiresAt,
      qrNonce: null,
      updatedAt: serverTimestamp()
    });
    transaction.set(secretRef, {
      sessionId: "session-1",
      facultyUid,
      tokenHash: "d".repeat(64),
      expiresAt,
      updatedAt: serverTimestamp()
    });
  }));
});

test("Faculty can edit only assigned future scheduled session fields", async () => {
  const db = testEnv.authenticatedContext(facultyUid).firestore();
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), "lab_sessions", "session-edit"), {
      facultyUid,
      batchId: "batch-1",
      labId: "lab-1",
      subject: "Old Subject",
      sessionCode: "56789012",
      status: "scheduled",
      sessionDate: "2026-12-24",
      startAt: futureTimestamp(24 * 60 * 60 * 1000),
      endAt: futureTimestamp(25 * 60 * 60 * 1000),
      expiresAt: futureTimestamp(25 * 60 * 60 * 1000),
      duration: 60,
      qrNonce: null,
      activeAllocationCount: 0,
      createdAt: pastTimestamp(),
      updatedAt: pastTimestamp()
    });
  });
  const ref = doc(db, "lab_sessions", "session-edit");
  await assertSucceeds(updateDoc(ref, {
    subject: "Updated Subject",
    batchId: "batch-1",
    labId: "lab-1",
    batchName: "Batch 1",
    labName: "Lab 1",
    sessionDate: "2026-12-25",
    startAt: futureTimestamp(48 * 60 * 60 * 1000),
    endAt: futureTimestamp(49 * 60 * 60 * 1000),
    expiresAt: futureTimestamp(49 * 60 * 60 * 1000),
    duration: 60,
    status: "scheduled",
    qrNonce: null,
    updatedAt: serverTimestamp()
  }));
  await assertFails(updateDoc(ref, { facultyUid: "faculty-2" }));
});

test("PC lock prevents allocation of one physical PC to a second active session", async () => {
  const db = testEnv.authenticatedContext(facultyUid).firestore();
  await assertSucceeds(createPcAllocation(db, "session-1"));
  await assertFails(createPcAllocation(db, "session-2"));
});

test("Faculty can create manual attendance only for assigned, same-batch students", async () => {
  const db = testEnv.authenticatedContext(facultyUid).firestore();
  const attendanceRef = doc(db, "attendance", `session-1_${studentUid}`);
  await assertSucceeds(setDoc(attendanceRef, {
    sessionId: "session-1",
    studentUid,
    studentId: "BVC-001",
    studentName: "Student One",
    batchId: "batch-1",
    facultyUid,
    status: "present",
    source: "manual",
    recordedAt: serverTimestamp()
  }));
  await assertFails(setDoc(
    doc(db, "attendance", "session-1_student-2"),
    {
      sessionId: "session-1",
      studentUid: "student-2",
      studentId: "BVC-002",
      studentName: "Student Two",
      batchId: "batch-2",
      facultyUid,
      status: "present",
      source: "manual",
      recordedAt: serverTimestamp()
    }
  ));
});

test("completing a session releases its PC lock without deleting allocation history", async () => {
  const db = testEnv.authenticatedContext(facultyUid).firestore();
  await assertSucceeds(createPcAllocation(db, "session-1"));
  const sessionRef = doc(db, "lab_sessions", "session-1");
  const pcRef = doc(db, "lab_pcs", "pc-doc-1");
  const pcAllocationRef = doc(db, "pc_allocations", "session-1_pc-doc-1");
  const studentAllocationRef = doc(db, "pc_allocations", `session-1_${studentUid}`);
  const secretRef = doc(db, "session_secrets", "session-1");

  await assertSucceeds(runTransaction(db, async (transaction) => {
    const [sessionSnap, pcAllocationSnap, studentAllocationSnap, secretSnap] = await Promise.all([
      transaction.get(sessionRef),
      transaction.get(pcAllocationRef),
      transaction.get(studentAllocationRef),
      transaction.get(secretRef)
    ]);
    assert.ok(sessionSnap.exists() && pcAllocationSnap.exists() && studentAllocationSnap.exists());
    transaction.update(sessionRef, {
      status: "completed",
      endedAt: serverTimestamp(),
      endedBy: facultyUid,
      activeAllocationCount: 0,
      qrNonce: null,
      expiresAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    for (const allocationRef of [pcAllocationRef, studentAllocationRef]) {
      transaction.update(allocationRef, {
        status: "released",
        releasedAt: serverTimestamp(),
        releaseReason: "session_completed"
      });
    }
    transaction.update(pcRef, {
      status: "available",
      currentSessionId: null,
      currentStudentUid: null,
      updatedAt: serverTimestamp()
    });
    if (secretSnap.exists()) transaction.delete(secretRef);
  }));

  const released = await assertSucceeds(getDoc(pcAllocationRef));
  const pc = await assertSucceeds(getDoc(pcRef));
  assert.equal(released.data().status, "released");
  assert.equal(pc.data().status, "available");
  assert.equal(pc.data().currentSessionId, null);
  await assertSucceeds(createPcAllocation(db, "session-2"));
});

test("attendance corrections require an atomic audit and preserve optional token identity", async () => {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const adminDb = context.firestore();
    await setDoc(doc(adminDb, "attendance", "session-1_student-1"), {
      sessionId: "session-1",
      studentUid,
      studentId: "BVC-001",
      studentName: "Student One",
      batchId: "batch-1",
      facultyUid,
      status: "present",
      source: "manual",
      recordedAt: pastTimestamp()
    });
  });
  const db = testEnv.authenticatedContext(facultyUid).firestore();
  const attendanceRef = doc(db, "attendance", "session-1_student-1");
  await assertFails(updateDoc(attendanceRef, {
    status: "late",
    overriddenBy: facultyUid,
    correctionReason: "Correcting entry",
    updatedAt: serverTimestamp()
  }));

  await assertSucceeds(runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(attendanceRef);
    const auditRef = doc(collection(db, "attendance_audit_logs"));
    transaction.update(attendanceRef, {
      status: "late",
      overriddenBy: facultyUid,
      correctionReason: "Correcting entry",
      lastAuditId: auditRef.id,
      updatedAt: serverTimestamp()
    });
    transaction.set(auditRef, {
      attendanceId: attendanceRef.id,
      sessionId: "session-1",
      studentUid,
      facultyUid,
      previousStatus: snapshot.data().status,
      updatedStatus: "late",
      reason: "Correcting entry",
      actorUid: facultyUid,
      actorRole: "faculty",
      timestamp: serverTimestamp()
    });
  }));
});

test("Faculty attendance report queries must constrain the assigned scope", async () => {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const adminDb = context.firestore();
    await Promise.all([
      setDoc(doc(adminDb, "attendance", "session-1_student-1"), {
        sessionId: "session-1",
        studentUid,
        batchId: "batch-1",
        facultyUid,
        status: "present"
      }),
      setDoc(doc(adminDb, "attendance", "session-foreign_student-2"), {
        sessionId: "session-foreign",
        studentUid: "student-2",
        batchId: "batch-2",
        facultyUid: "faculty-2",
        status: "present"
      })
    ]);
  });
  const db = testEnv.authenticatedContext(facultyUid).firestore();
  await assertFails(getDocs(query(
    collection(db, "attendance"),
    where("facultyUid", "==", facultyUid)
  )));
  const rows = await assertSucceeds(getDocs(query(
    collection(db, "attendance"),
    where("facultyUid", "==", facultyUid),
    where("sessionId", "==", "session-1"),
    where("batchId", "==", "batch-1")
  )));
  assert.equal(rows.size, 1);
  assert.equal(rows.docs[0].id, "session-1_student-1");
});

test("marks enforce authorized status, numeric ranges, totals, and complete history", async () => {
  const db = testEnv.authenticatedContext(facultyUid).firestore();
  const marksRef = doc(db, "observation_marks", "session-1_student-1");
  const initial = {
    sessionId: "session-1",
    studentUid,
    facultyUid,
    labPreparation: 3,
    practicalExecution: 4,
    code: 4,
    record: 2,
    viva: 1,
    total: 14,
    maximum: 20,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };
  await assertFails(setDoc(marksRef, { ...initial, labPreparation: "", total: 11 }));
  await assertFails(setDoc(marksRef, { ...initial, total: 13 }));
  await assertSucceeds(setDoc(marksRef, initial));
  await assertFails(updateDoc(marksRef, { total: 15, updatedAt: serverTimestamp() }));

  await assertSucceeds(runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(marksRef);
    const historyRef = doc(collection(db, "observation_mark_history"));
    const updatedMarks = {
      ...snapshot.data(),
      labPreparation: 4,
      total: 15,
      updatedAt: serverTimestamp(),
      historyId: historyRef.id
    };
    transaction.set(historyRef, {
      marksId: marksRef.id,
      previousMarks: snapshot.data(),
      updatedMarks,
      facultyUid,
      timestamp: serverTimestamp()
    });
    transaction.update(marksRef, updatedMarks);
  }));

  await assertFails(updateDoc(marksRef, {
    labPreparation: 2,
    total: 13,
    updatedAt: serverTimestamp(),
    historyId: "unlinked-history"
  }));

  await testEnv.withSecurityRulesDisabled(async (context) => {
    const adminDb = context.firestore();
    await updateDoc(doc(adminDb, "lab_sessions", "session-2"), {
      status: "completed",
      endAt: pastTimestamp(),
      expiresAt: pastTimestamp()
    });
  });
  await assertSucceeds(setDoc(
    doc(db, "observation_marks", "session-2_student-1"),
    { ...initial, sessionId: "session-2" }
  ));
});

test("Admin batch publication keeps public registration mapping in the same commit", async () => {
  const db = testEnv.authenticatedContext("admin-1").firestore();
  const batch = writeBatch(db);
  batch.set(doc(db, "batches", "batch-new"), {
    name: "Batch 2027",
    code: "B27",
    active: true,
    createdAt: serverTimestamp()
  });

  batch.set(doc(db, "registration_batches", "batch-new"), {
    name: "Batch 2027",
    code: "B27",
    active: true
  });
  await assertSucceeds(batch.commit());
  await assertSucceeds(getDoc(doc(
    testEnv.authenticatedContext(studentUid).firestore(),
    "registration_batches",
    "batch-new"
  )));
});

test("Student registration atomically maps Auth, student, and batch records", async () => {
  const db = testEnv.authenticatedContext("new-student", {
    email: "new.student@example.test"
  }).firestore();
  const batch = writeBatch(db);
  const createdAt = serverTimestamp();
  batch.set(doc(db, "users", "new-student"), {
    role: "student",
    active: true,
    displayName: "New Student",
    email: "new.student@example.test",
    batchId: "batch-1",
    createdAt
  });
  batch.set(doc(db, "students", "new-student"), {
    name: "New Student",
    email: "new.student@example.test",
    studentId: "BVC-NEW-1",
    department: "Computer Science",
    year: "1",
    semester: "Semester 1",
    batchId: "batch-1",
    active: true,
    createdAt
  });
  batch.set(doc(db, "student_registration_ids", "BVC-NEW-1"), {
    uid: "new-student",
    studentId: "BVC-NEW-1",
    createdAt
  });
  await assertSucceeds(batch.commit());
  const profile = await assertSucceeds(getDoc(doc(db, "students", "new-student")));
  const account = await assertSucceeds(getDoc(doc(db, "users", "new-student")));
  assert.equal(profile.data().batchId, account.data().batchId);
});

test("Admin Student batch and ID changes preserve linked profile and unique reservation", async () => {
  const db = testEnv.authenticatedContext("admin-1").firestore();
  await assertFails(updateDoc(doc(db, "students", studentUid), { batchId: "batch-2" }));
  await assertFails(updateDoc(doc(db, "users", studentUid), { batchId: "batch-2" }));

  const batch = writeBatch(db);
  batch.update(doc(db, "students", studentUid), {
    batchId: "batch-2",
    studentId: "BVC-003",
    updatedAt: serverTimestamp()
  });
  batch.update(doc(db, "users", studentUid), {
    batchId: "batch-2",
    updatedAt: serverTimestamp()
  });
  batch.set(doc(db, "student_registration_ids", "BVC-003"), {
    uid: studentUid,
    studentId: "BVC-003",
    createdAt: serverTimestamp()
  });
  await assertSucceeds(batch.commit());
  const [student, account, previousReservation] = await Promise.all([
    assertSucceeds(getDoc(doc(db, "students", studentUid))),
    assertSucceeds(getDoc(doc(db, "users", studentUid))),
    assertSucceeds(getDoc(doc(db, "student_registration_ids", "BVC-001")))
  ]);
  assert.equal(student.data().batchId, account.data().batchId);
  assert.equal(student.data().studentId, "BVC-003");
  assert.equal(previousReservation.data().uid, studentUid);
  await assertFails(setDoc(doc(db, "student_registration_ids", "BVC-003"), {
    uid: "student-2",
    studentId: "BVC-003",
    createdAt: serverTimestamp()
  }));
});

test("Admin role changes create the matching role profile atomically", async () => {
  const db = testEnv.authenticatedContext("admin-1").firestore();

  const toFaculty = writeBatch(db);
  toFaculty.update(doc(db, "users", studentUid), {
    role: "faculty",
    updatedAt: serverTimestamp()
  });
  toFaculty.set(doc(db, "faculty", studentUid), {
    name: "Student One",
    email: "student1@example.test",
    facultyId: "FAC-001",
    assignedBatchIds: ["batch-1"],
    assignedLabIds: ["lab-1"],
    active: true,
    createdAt: serverTimestamp()
  });
  await assertSucceeds(toFaculty.commit());

  const facultyProfile = await assertSucceeds(getDoc(doc(db, "faculty", studentUid)));
  const account = await assertSucceeds(getDoc(doc(db, "users", studentUid)));
  assert.equal(account.data().role, "faculty");
  assert.deepEqual(facultyProfile.data().assignedBatchIds, ["batch-1"]);
  assert.deepEqual(facultyProfile.data().assignedLabIds, ["lab-1"]);

  const toStudent = writeBatch(db);
  toStudent.update(doc(db, "users", studentUid), {
    role: "student",
    batchId: "batch-1",
    updatedAt: serverTimestamp()
  });
  toStudent.set(doc(db, "students", studentUid), {
    name: "Student One",
    email: "student1@example.test",
    studentId: "BVC-001",
    department: "Computer Science",
    year: "1",
    semester: "Semester 1",
    batchId: "batch-1",
    active: true,
    createdAt: serverTimestamp()
  });
  await assertSucceeds(toStudent.commit());

  await assertSucceeds(getDoc(doc(db, "students", studentUid)));
});
