import { requireRole } from "./guards.js";
import { renderShell, statCard } from "./dashboard.js";
import { escapeHtml, icon, toast } from "./utils.js";
import { collection, getDocs, query, where, doc, getDoc } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

async function start(){
  let session;
  try{session=await requireRole("student")}catch{return}
  const {profile:accountProfile,db,auth}=session;
  let studentProfile=accountProfile;
  try{
    const studentSnap=await getDoc(doc(db,"students",auth.currentUser.uid));
    if(!studentSnap.exists())throw new Error("Your student academic profile is missing. Contact an administrator.");
    studentProfile={...accountProfile,...studentSnap.data(),displayName:accountProfile.displayName||studentSnap.data().name};
  }catch(error){
    toast(error.message||"Your student profile could not be loaded.","error");
  }
  const profile=studentProfile;
  const sections=[
    {id:"overview",label:"Dashboard",icon:"layout-dashboard",render:overview},
    {id:"attendance",label:"My Attendance",icon:"clipboard-check",render:attendanceView},
    {id:"sessions",label:"Lab Sessions",icon:"calendar-days",render:sessionsView},
    {id:"marks",label:"My Marks",icon:"badge-check",render:marksView},
    {id:"pc",label:"My PC",icon:"monitor",render:pcView},
    {id:"profile",label:"Profile",icon:"user",render:profileView}
  ];
  renderShell("student",profile,sections,"");
  overview();

  async function overview(){
    let attendance=[],marks=[];
    let dashboardError;
    try{
      [attendance,marks]=await Promise.all([
        getDocs(query(collection(db,"attendance"),where("studentUid","==",auth.currentUser.uid))),
        getDocs(query(collection(db,"observation_marks"),where("studentUid","==",auth.currentUser.uid)))
      ]);
    }catch(error){
      console.error("Could not load student dashboard records.",error);
      toast("Some dashboard records could not be loaded. Please refresh.","warning");
      dashboardError=error;
    }
    if(dashboardError){
      document.getElementById("mainContent").innerHTML=`<div class="page-heading"><div><h1>Welcome, ${escapeHtml(profile.displayName||"Student")}</h1><p>Track your laboratory attendance and performance.</p></div></div><div class="empty-state"><strong>Dashboard data unavailable</strong><span>${escapeHtml(dashboardError.message||"Refresh the page or contact your administrator.")}</span></div>`;
      return;
    }
    const records=attendance.docs.map(d=>d.data());
    const present=records.filter(r=>r.status==="present").length;
    const percent=records.length?Math.round(present/records.length*100):0;
    const markRows=marks.docs.map(d=>d.data()).sort((left,right)=>{
      const millis=(value)=>value?.toMillis?.()||0;
      return millis(right.updatedAt||right.createdAt)-millis(left.updatedAt||left.createdAt);
    });
    document.getElementById("mainContent").innerHTML=`<div class="page-heading"><div><h1>Welcome, ${escapeHtml(profile.displayName||"Student")}</h1><p>Track your laboratory attendance and performance.</p></div><button class="primary-action" id="scanQr">${icon("scan-line")}<span>Scan QR</span></button></div><div class="stats-grid">${statCard("Attendance",`${percent}%`,"pie-chart",percent<75?"Warning":"Snapshot")}${statCard("Total Sessions",records.length,"calendar-days","Records")}${statCard("Present",present,"clipboard-check","Records")}${statCard("Latest Marks",markRows.length?`${markRows[0].total}/20`:"—","badge-check","Latest")}</div>${percent<75&&records.length?`<div class="alert alert-warning" style="border-radius:12px">Your attendance is below the 75% warning threshold.</div>`:""}<div class="dashboard-grid"><section class="panel"><div class="panel-header"><h2>Attendance trend</h2></div><div class="empty-state"><strong>${records.length?"Personal attendance summary":"Awaiting attendance data"}</strong><span>${records.length?`${present} present across ${records.length} recorded sessions.`:"No attendance has been recorded yet."}</span></div></section><section class="panel"><div class="panel-header"><h2>Recent performance</h2></div><div class="empty-state"><strong>${markRows.length?"Latest assessment available":"No marks recorded"}</strong><span>${markRows.length?`Your latest result is ${markRows[0].total}/20.`:"Marks will appear after faculty evaluation."}</span></div></section></div>`;
    document.getElementById("scanQr").addEventListener("click",()=>{toast("Open the camera-enabled QR page for a session check-in.","warning");location.href="checkin.html"});
  }

  async function sessionsView(){
    document.getElementById("mainContent").innerHTML=`<div class="page-heading"><div><h1>My Lab Sessions</h1><p>Sessions available for your registered batch.</p></div></div><div class="data-panel"><div id="studentSessions" class="empty-state">Loading sessions...</div></div>`;
    try{
      const batchId=profile.batchId||profile.studentProfile?.batchId||"";
      if(!batchId){
        document.getElementById("studentSessions").innerHTML=`${icon("calendar-x")}<strong>No batch assigned</strong><span>Ask an administrator to assign your batch.</span>`;
        return;
      }
      const snap=await getDocs(query(collection(db,"lab_sessions"),where("batchId","==",batchId)));
      const target=document.getElementById("studentSessions");
      if(snap.empty){target.innerHTML=`${icon("calendar-x")}<strong>No lab sessions</strong><span>No sessions are available for your batch.</span>`;return}
      const rows=snap.docs.map(d=>({id:d.id,...d.data()})).sort((left,right)=>{
        const millis=(value)=>value?.toMillis?.()||0;
        return millis(right.startAt)-millis(left.startAt);
      });
      target.className="table-responsive";
      target.innerHTML=`<table class="data-table"><thead><tr><th>Session</th><th>Code</th><th>Date</th><th>Status</th></tr></thead><tbody>${rows.map(row=>`<tr><td><strong>${escapeHtml(row.subject||row.title||"Lab Session")}</strong></td><td><code>${escapeHtml(row.sessionCode||"—")}</code></td><td>${escapeHtml(row.sessionDate||"—")}</td><td><span class="status-pill ${row.status==="active"?"status-active":row.status==="completed"?"status-completed":row.status==="cancelled"?"status-cancelled":"status-scheduled"}">${escapeHtml(row.status||"scheduled")}</span></td></tr>`).join("")}</tbody></table>`;
    }catch(error){
      document.getElementById("studentSessions").innerHTML=`<strong>Unable to load lab sessions</strong><span>${escapeHtml(error.message||"Check your batch assignment and try again.")}</span>`;
    }
  }

  async function attendanceView(){
    document.getElementById("mainContent").innerHTML=`<div class="page-heading"><div><h1>My Attendance</h1><p>Personal attendance history and session status.</p></div></div><div class="data-panel"><div id="studentAttendance" class="empty-state">Loading attendance...</div></div>`;
    try{
      const snap=await getDocs(query(collection(db,"attendance"),where("studentUid","==",auth.currentUser.uid)));
      const target=document.getElementById("studentAttendance");
      if(snap.empty){target.innerHTML=`${icon("clipboard-x")}<strong>No attendance records</strong><span>Your session history will appear here.</span>`;return}
      const sessionIds=[...new Set(snap.docs.map(d=>d.data().sessionId).filter(Boolean))];
      const sessionEntries=await Promise.all(sessionIds.map(id=>getDoc(doc(db,"lab_sessions",id))));
      const sessionMap=new Map(sessionEntries.filter(s=>s.exists()).map(s=>[s.id,{id:s.id,...s.data()}]));
      target.className="table-responsive";target.innerHTML=`<table class="data-table"><thead><tr><th>Session</th><th>Session code</th><th>Date</th><th>Status</th></tr></thead><tbody>${snap.docs.map(d=>{const r=d.data();const session=sessionMap.get(r.sessionId)||{};return`<tr><td><strong>${escapeHtml(session.subject||"Lab Session")}</strong></td><td><code>${escapeHtml(session.sessionCode||"—")}</code></td><td>${escapeHtml(r.recordedAt?.toDate?.().toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})||"—")}</td><td><span class="status-pill ${r.status==="present"?"status-present":"status-absent"}">${escapeHtml(r.status||"absent")}</span></td></tr>`}).join("")}</tbody></table>`;
    }catch(error){document.getElementById("studentAttendance").innerHTML=`<strong>Unable to load attendance</strong><span>${escapeHtml(error.message)}</span>`}
  }

  async function marksView(){
    document.getElementById("mainContent").innerHTML=`<div class="page-heading"><div><h1>My Observation Marks</h1><p>Your authorized 20-mark assessment history.</p></div></div><div class="data-panel"><div id="studentMarks" class="empty-state">Loading marks...</div></div>`;
    try{
      const snap=await getDocs(query(collection(db,"observation_marks"),where("studentUid","==",auth.currentUser.uid)));
      const target=document.getElementById("studentMarks");
      if(snap.empty){target.innerHTML=`${icon("badge-x")}<strong>No marks recorded</strong>`;return}
      const sessionIds=[...new Set(snap.docs.map(d=>d.data().sessionId).filter(Boolean))];
      const entries=await Promise.all(sessionIds.map(id=>getDoc(doc(db,"lab_sessions",id))));
      const sessionMap=new Map(entries.filter(s=>s.exists()).map(s=>[s.id,{id:s.id,...s.data()}]));
      const rows=snap.docs.map(d=>({id:d.id,...d.data()})).sort((left,right)=>{
        const millis=(value)=>value?.toMillis?.()||0;
        return millis(right.updatedAt||right.createdAt)-millis(left.updatedAt||left.createdAt);
      });
      target.className="table-responsive";target.innerHTML=`<table class="data-table"><thead><tr><th>Session</th><th>Session code</th><th>Preparation</th><th>Execution</th><th>Code</th><th>Record</th><th>Viva</th><th>Total</th></tr></thead><tbody>${rows.map(r=>{const session=sessionMap.get(r.sessionId)||{};return`<tr><td><strong>${escapeHtml(session.subject||"Lab Session")}</strong></td><td><code>${escapeHtml(session.sessionCode||"—")}</code></td><td>${r.labPreparation}</td><td>${r.practicalExecution}</td><td>${r.code}</td><td>${r.record}</td><td>${r.viva}</td><td><strong>${r.total}/20</strong></td></tr>`}).join("")}</tbody></table>`;
    }catch(error){document.getElementById("studentMarks").innerHTML=`<strong>Unable to load marks</strong><span>${escapeHtml(error.message)}</span>`}
  }

  async function pcView(){
    document.getElementById("mainContent").innerHTML=`<div class="page-heading"><div><h1>Current PC Allocation</h1><p>Your active laboratory workstation assignment.</p></div></div><div class="data-panel"><div id="studentPc" class="empty-state">Loading allocation...</div></div>`;
    try{
      const snap=await getDocs(query(collection(db,"pc_allocations"),where("studentUid","==",auth.currentUser.uid),where("status","==","occupied")));
      const target=document.getElementById("studentPc");
      if(snap.empty){target.innerHTML=`${icon("monitor-off")}<strong>No active PC allocation</strong>`;return}
      const r=snap.docs[0].data();
      const [pcSnap,sessionSnap]=await Promise.all([
        getDoc(doc(db,"lab_pcs",r.pcId)),
        getDoc(doc(db,"lab_sessions",r.sessionId))
      ]);
      const pc=pcSnap.exists()?pcSnap.data():{};
      const session=sessionSnap.exists()?sessionSnap.data():{};
      target.className="panel";target.innerHTML=`<div class="stat-card" style="box-shadow:none"><div class="stat-icon">${icon("monitor")}</div><strong>${escapeHtml(pc.pcNumber||pc.name||pc.pcName||r.pcId)}</strong><span>${escapeHtml(session.subject||"Lab Session")} · Code ${escapeHtml(session.sessionCode||"—")}</span></div>`;
    }catch(error){document.getElementById("studentPc").innerHTML=`<strong>Unable to load allocation</strong><span>${escapeHtml(error.message)}</span>`}
  }

  async function profileView(){
    document.getElementById("mainContent").innerHTML=`<div class="page-heading"><div><h1>My Profile</h1><p>Account and academic information.</p></div></div><div class="panel"><div class="form-grid"><div><label>Display name</label><input value="${escapeHtml(profile.displayName||profile.name||"")}" readonly></div><div><label>Email</label><input value="${escapeHtml(profile.email||auth.currentUser.email||"")}" readonly></div><div><label>Student ID / roll number</label><input value="${escapeHtml(profile.studentId||"—")}" readonly></div><div><label>Department</label><input value="${escapeHtml(profile.department||"—")}" readonly></div><div><label>Year</label><input value="${escapeHtml(profile.year||"—")}" readonly></div><div><label>Semester</label><input value="${escapeHtml(profile.semester||"—")}" readonly></div><div><label>Role</label><input value="Student" readonly></div><div><label>Account status</label><input value="${profile.active===false?"Inactive":"Active"}" readonly></div><div class="full"><label>Batch</label><input id="studentBatchName" value="${escapeHtml(profile.batchId||"Not assigned")}" readonly></div></div></div>`;
    if(profile.batchId){
      try{
        const batchSnap=await getDoc(doc(db,"batches",profile.batchId));
        if(batchSnap.exists())document.getElementById("studentBatchName").value=`${batchSnap.data().name||profile.batchId} (${profile.batchId})`;
      }catch(error){toast(error.message||"Batch details could not be loaded.","warning")}
    }
  }
}
start();
