import { collection, doc, getDoc, getDocs, query, where } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { downloadCsv, formatDate, toast } from "./utils.js";

function documentRows(snapshot) {
  return snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
}

function personLabel(profile, fallback) {
  return profile?.name || profile?.displayName || fallback || "";
}

async function reportLookups(db, rows, facultyUid) {
  const [studentsSnap, sessionsSnap, facultySnap] = await Promise.all([
    getDocs(collection(db, "students")),
    facultyUid
      ? getDocs(query(collection(db, "lab_sessions"), where("facultyUid", "==", facultyUid)))
      : getDocs(collection(db, "lab_sessions")),
    facultyUid
      ? getDoc(doc(db, "faculty", facultyUid))
      : getDocs(collection(db, "faculty"))
  ]);
  const students = new Map(documentRows(studentsSnap).map((item) => [item.id, item]));
  const sessions = new Map(documentRows(sessionsSnap).map((item) => [item.id, item]));
  const facultyRows = facultyUid
    ? (facultySnap.exists() ? [{ id: facultyUid, ...facultySnap.data() }] : [])
    : documentRows(facultySnap);
  const faculty = new Map(facultyRows.map((item) => [item.id, item]));

  for (const row of rows) {
    const uid = row.studentUid || row.uid;
    if (uid && !students.has(uid)) {
      const snap = await getDoc(doc(db, "students", uid));
      if (snap.exists()) students.set(uid, { id: uid, ...snap.data() });
    }
  }
  return { students, sessions, faculty };
}

export async function loadAttendanceReportRows(db, facultyUid = null) {
  const attendanceQuery = facultyUid
    ? query(collection(db, "attendance"), where("facultyUid", "==", facultyUid))
    : collection(db, "attendance");
  const rows = documentRows(await getDocs(attendanceQuery));
  if (!rows.length) return [];
  const { students, sessions, faculty } = await reportLookups(db, rows, facultyUid);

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
  const marksQuery = facultyUid
    ? query(collection(db, "observation_marks"), where("facultyUid", "==", facultyUid))
    : collection(db, "observation_marks");
  const rows = documentRows(await getDocs(marksQuery));
  if (!rows.length) return [];
  const { students, sessions, faculty } = await reportLookups(db, rows, facultyUid);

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
