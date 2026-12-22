import { downloadCsv, toast } from "./utils.js";

export function exportAttendance(rows) {
  downloadCsv(
    "attendance-report.csv",
    ["Student ID","Student Name","Session","Date","Status","Recorded At"],
    rows.map((row) => [row.studentId,row.studentName,row.sessionId,row.date,row.status,row.recordedAt])
  );
  toast("Attendance report downloaded.");
}

export function exportMarks(rows) {
  downloadCsv(
    "marks-report.csv",
    ["Student ID","Student Name","Session","Lab Preparation","Practical Execution","Code / Experiment","Record Maintenance","Viva","Total","Maximum"],
    rows.map((row) => [row.studentId,row.studentName,row.sessionId,row.labPreparation,row.practicalExecution,row.code,row.record,row.viva,row.total,row.maximum])
  );
  toast("Marks report downloaded.");
}
