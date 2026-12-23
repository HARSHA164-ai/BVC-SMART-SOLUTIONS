import { collection, doc, getDoc, getDocs, query, where } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { downloadCsv, formatDate, toast } from "./utils.js";

function documentRows(snapshot) {
  return snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
}

function personLabel(profile, fallback) {
  return profile?.name || profile?.displayName || fallback || "";
}

async function reportContext(db, facultyUid) {
  if (!facultyUid) {
    const [studentsSnap, sessionsSnap, facultySnap] = await Promise.all([
      getDocs(collection(db, "students")),
      getDocs(collection(db, "lab_sessions")),
      getDocs(collection(db, "faculty"))
    ]);
    return {
      students: new Map(documentRows(studentsSnap).map((item) => [item.id, item])),
      sessions: new Map(documentRows(sessionsSnap).map((item) => [item.id, item])),
      faculty: new Map(documentRows(facultySnap).map((item) => [item.id, item]))
    };
  }

  const facultySnap = await getDoc(doc(db, "faculty", facultyUid));
  if (!facultySnap.exists()) throw new Error("Faculty assignments are unavailable; reports cannot be scoped safely.");
  const assignment = facultySnap.data();
  const batchIds = [...new Set((Array.isArray(assignment.assignedBatchIds)
    ? assignment.assignedBatchIds
    : Array.isArray(assignment.assignedBatches) ? assignment.assignedBatches : [])
    .filter((value) => typeof value === "string" && value))];
  const labIds = [...new Set((Array.isArray(assignment.assignedLabIds)
    ? assignment.assignedLabIds
    : Array.isArray(assignment.assignedLabs) ? assignment.assignedLabs : [])
    .filter((value) => typeof value === "string" && value))];
  const sessionSnaps = await Promise.all(batchIds.flatMap((batchId) => labIds.map((labId) =>
    getDocs(query(
      collection(db, "lab_sessions"),
      where("facultyUid", "==", facultyUid),
      where("batchId", "==", batchId),
      where("labId", "==", labId)
    )))));
  const sessions = new Map(sessionSnaps.flatMap(documentRows).map((item) => [item.id, item]));
  const studentSnaps = await Promise.all(batchIds.map((batchId) =>
    getDocs(query(collection(db, "students"), where("batchId", "==", batchId)))));
  return {
    students: new Map(studentSnaps.flatMap(documentRows).map((item) => [item.id, item])),
    sessions,
    faculty: new Map([[facultyUid, { id: facultyUid, ...assignment }]])
  };
}

async function loadReportRows(db, collectionName, facultyUid, context, includeBatch) {
  if (!facultyUid) return documentRows(await getDocs(collection(db, collectionName)));
  const queries = [...context.sessions.values()].map((session) => {
    const filters = [
      where("facultyUid", "==", facultyUid),
      where("sessionId", "==", session.id)
    ];
    if (includeBatch) filters.push(where("batchId", "==", session.batchId));
    return getDocs(query(collection(db, collectionName), ...filters));
  });
  const snapshots = await Promise.all(queries);
  return [...new Map(snapshots.flatMap(documentRows).map((item) => [item.id, item])).values()];
}

export async function loadAttendanceReportRows(db, facultyUid = null) {
  const context = await reportContext(db, facultyUid);
  const rows = await loadReportRows(db, "attendance", facultyUid, context, true);
  if (!rows.length) return [];
  const { students, sessions, faculty } = context;

  return rows.map((row) => {
    const student = students.get(row.studentUid || row.uid);
    const session = sessions.get(row.sessionId);
    const recordedByUid = row.overriddenBy || row.facultyUid || "";
    return {
      studentId: row.studentId || student?.studentId || "",
      studentName: row.studentName && row.studentName !== "Student"
        ? row.studentName
        : personLabel(student, "Student profile unavailable"),
      studentEmail: student?.email || "",
      batch: row.batchId || student?.batchId || session?.batchId || "",
      sessionName: session?.subject || session?.title || row.sessionName || "Session unavailable",
      sessionCode: session?.sessionCode || "",
      date: session?.sessionDate || formatDate(row.recordedAt),
      status: row.status || "",
      recordedAt: row.recordedAt?.toDate ? row.recordedAt.toDate().toISOString() : "",
      recordedBy: personLabel(faculty.get(recordedByUid), recordedByUid)
    };
  });
}

export async function loadMarksReportRows(db, facultyUid = null) {
  const context = await reportContext(db, facultyUid);
  const rows = await loadReportRows(db, "observation_marks", facultyUid, context, false);
  if (!rows.length) return [];
  const { students, sessions, faculty } = context;

  return rows.map((row) => {
    const student = students.get(row.studentUid || row.uid);
    const session = sessions.get(row.sessionId);
    const evaluatedByUid = row.facultyUid || "";
    return {
      studentId: row.studentId || student?.studentId || "",
      studentName: row.studentName || personLabel(student, "Student profile unavailable"),
      studentEmail: student?.email || "",
      batch: row.batchId || student?.batchId || session?.batchId || "",
      subject: session?.subject || session?.title || "",
      sessionName: session?.subject || session?.title || "Session unavailable",
      sessionCode: session?.sessionCode || "",
      lab: session?.labName || session?.labId || "",
      labPreparation: row.labPreparation ?? "",
      practicalExecution: row.practicalExecution ?? "",
      code: row.code ?? "",
      record: row.record ?? "",
      viva: row.viva ?? "",
      total: row.total ?? "",
      maximum: row.maximum ?? 20,
      assessmentDate: session?.sessionDate || formatDate(row.createdAt || row.updatedAt),
      evaluatedBy: personLabel(faculty.get(evaluatedByUid), evaluatedByUid),
      lastUpdatedAt: row.updatedAt?.toDate ? row.updatedAt.toDate().toISOString() : ""
    };
  });
}

export function exportAttendance(rows) {
  if (!rows.length) {
    toast("No attendance records found for the selected scope.", "warning");
    return false;
  }
  downloadCsv(
    "attendance-report.csv",
    ["Student ID / Roll Number","Student Name","Student Email","Batch","Session Name","Session Code","Session Date","Attendance Status","Recorded At","Recorded By"],
    rows.map((row) => [
      row.studentId,row.studentName,row.studentEmail,row.batch,row.sessionName,row.sessionCode,
      row.date,row.status,row.recordedAt,row.recordedBy
    ])
  );
  toast(`Attendance report downloaded (${rows.length} records).`);
  return true;
}

export function exportMarks(rows) {
  if (!rows.length) {
    toast("No observation marks found for the selected scope.", "warning");
    return false;
  }
  downloadCsv(
    "marks-report.csv",
    ["Student ID / Roll Number","Student Name","Student Email","Batch","Subject / Lab","Session Name","Session Code","Laboratory","Lab Preparation","Practical Execution","Code / Experiment","Record Maintenance","Viva","Marks Obtained","Maximum Marks","Assessment Date","Evaluated By","Last Updated At"],
    rows.map((row) => [
      row.studentId,row.studentName,row.studentEmail,row.batch,row.subject,row.sessionName,row.sessionCode,
      row.lab,row.labPreparation,row.practicalExecution,row.code,row.record,row.viva,row.total,row.maximum,
      row.assessmentDate,row.evaluatedBy,row.lastUpdatedAt
    ])
  );
  toast(`Marks report downloaded (${rows.length} records).`);
  return true;
}
