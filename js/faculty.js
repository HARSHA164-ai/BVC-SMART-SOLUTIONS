import { requireRole } from "./guards.js";
import { renderShell, statCard } from "./dashboard.js";
import { escapeHtml, icon, toast, confirmAction, formatDate } from "./utils.js";
import { collection, getDocs, getDoc, addDoc, updateDoc, doc, serverTimestamp, query, where, runTransaction } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { exportAttendance, exportMarks } from "./reports.js";

async function start() {
  let session;
  try { session = await requireRole("faculty"); } catch { return; }
  const { profile, db, auth } = session;
  const sections=[
    {id:"overview",label:"Dashboard",icon:"layout-dashboard",render:overview},
    {id:"sessions",label:"Lab Sessions",icon:"calendar-clock",render:sessionsView},
    {id:"attendance",label:"Attendance",icon:"clipboard-check",render:attendanceView},
    {id:"pcs",label:"PC Allocation",icon:"monitor",render:pcView},
    {id:"marks",label:"Observation Marks",icon:"badge-check",render:marksView},
    {id:"reports",label:"Reports",icon:"file-down",render:reportsView}
  ];
  renderShell("faculty",profile,sections,"");
  overview();

  function overview() {
    document.getElementById("mainContent").innerHTML=`<div class="page-heading"><div><h1>Faculty workspace</h1><p>Welcome back, ${escapeHtml(profile.displayName || "Faculty")}. Manage your assigned lab work.</p></div><button class="primary-action" id="startSession">${icon("play")}<span>Start lab session</span></button></div><div class="stats-grid">${statCard("Assigned Students","0","graduation-cap","Live")}${statCard("Assigned Batches","0","layers","Live")}${statCard("Today's Sessions","0","calendar-check","Live")}${statCard("Pending Marks","0","badge-check","Live")}</div><div class="dashboard-grid"><section class="panel"><div class="panel-header"><h2>Today's sessions</h2><button id="viewSessions">View all</button></div><div id="todaySessions" class="empty-state"><strong>No sessions scheduled</strong><span>Start a lab session to generate attendance QR.</span></div></section><section class="panel"><div class="panel-header"><h2>Attendance summary</h2></div><div class="empty-state"><strong>Awaiting attendance data</strong></div></section></div>`;
    document.getElementById("startSession").addEventListener("click",sessionsView);
    document.getElementById("viewSessions").addEventListener("click",sessionsView);
    if(window.lucide)lucide.createIcons();
  }

  function sessionsView() {
    document.getElementById("mainContent").innerHTML=`<div class="page-heading"><div><h1>Lab Sessions</h1><p>Create sessions and generate secure QR attendance.</p></div><button class="primary-action" id="newSession">${icon("plus")}<span>New session</span></button></div><div class="data-panel"><div class="table-toolbar"><div class="search-control">${icon("search")}<input id="sessionSearch" placeholder="Search sessions..."></div></div><div id="sessionData" class="empty-state">Loading sessions...</div></div>`;
    document.getElementById("newSession").addEventListener("click",newSessionModal);
    loadSessions();
  }

  async function loadSessions() {
    const target=document.getElementById("sessionData");
    try{
      const snap=await getDocs(query(collection(db,"lab_sessions"),where("facultyUid","==",auth.currentUser.uid)));
      if(snap.empty){target.innerHTML=`${icon("calendar-x")}<strong>No lab sessions</strong><span>Create the first session for an assigned batch.</span>`;return}
      const rows=snap.docs.map(d=>({id:d.id,...d.data()}));
      target.className="table-responsive";
      target.innerHTML=`<table class="data-table"><thead><tr><th>Session</th><th>Batch / Lab</th><th>Date</th><th>Status</th><th>Actions</th></tr></thead><tbody>${rows.map(r=>{
        const normalized=String(r.status||"scheduled").toLowerCase();
        const statusClass=normalized==="active"?"status-active":normalized==="completed"?"status-completed":normalized==="cancelled"?"status-cancelled":"status-scheduled";
        return `<tr><td><strong>${escapeHtml(r.subject||r.title||"Lab Session")}</strong></td><td>${escapeHtml(r.batchName||r.batchId||"—")} / ${escapeHtml(r.labName||r.labId||"—")}</td><td>${formatDate(r.sessionDate||r.createdAt)}</td><td><span class="status-pill ${statusClass}">${escapeHtml(normalized)}</span></td><td><div class="table-actions">${normalized==="active"?`<button class="module-tab qr-row" data-id="${r.id}" title="Open session QR">${icon("qr-code")}<span>QR</span></button><button class="module-tab danger-row" data-id="${r.id}" title="End this lab session">${icon("circle-stop")}<span>End</span></button>`:""}</div></td></tr>`;
      }).join("")}</tbody></table>`;
      target.querySelectorAll(".qr-row").forEach(b=>b.addEventListener("click",()=>showQr(b.dataset.id)));
      target.querySelectorAll(".danger-row").forEach(b=>b.addEventListener("click",()=>endSession(b.dataset.id)));
    }catch(error){target.innerHTML=`<strong>Unable to load sessions</strong><span>${escapeHtml(error.message)}</span>`}
  }

  function newSessionModal(){
    openModal("Start Lab Session",`
      <div><label>Batch ID</label><input id="batchId" required></div><div><label>Laboratory ID</label><input id="labId" required></div>
      <div><label>Subject / Experiment</label><input id="subject" required></div><div><label>Duration (minutes)</label><input id="duration" type="number" min="5" value="120"></div>
      <div class="full"><label>Session date</label><input id="sessionDate" type="date" value="${new Date().toISOString().slice(0,10)}"></div>`,async()=>{
      const batchId=document.getElementById("batchId").value.trim(),labId=document.getElementById("labId").value.trim(),subject=document.getElementById("subject").value.trim();
      const duration=Number(document.getElementById("duration").value);
      if(!batchId||!labId||!subject||duration<5)throw new Error("Batch, laboratory, subject and duration are required.");
      const expiresAt=new Date(Date.now()+duration*60000);
      const qrNonce=crypto.getRandomValues(new Uint32Array(4)).join("-");
      const ref=await addDoc(collection(db,"lab_sessions"),{
        facultyUid:auth.currentUser.uid,batchId,labId,subject,duration,status:"active",
        sessionDate:document.getElementById("sessionDate").value,expiresAt,qrNonce,
        createdAt:serverTimestamp(),updatedAt:serverTimestamp()
      });
      await showQr(ref.id,qrNonce);
      toast("Lab session started.");
    });
  }

  async function endSession(sessionId){
    try{
      const sessionRef=doc(db,"lab_sessions",sessionId);
      const snap=await getDoc(sessionRef);
      if(!snap.exists())throw new Error("Session not found.");
      const session=snap.data();
      if(session.facultyUid!==auth.currentUser.uid)throw new Error("This session is not assigned to you.");
      if(session.status!=="active")throw new Error("Only active sessions can be ended.");
      const confirmed=await confirmAction(
        `End ${session.subject||"Lab Session"} for batch ${session.batchId}?\n\nAre you sure you want to end this lab session?`
      );
      if(!confirmed)return;
      await runTransaction(db,async(tx)=>{
        const live=await tx.get(sessionRef);
        if(!live.exists())throw new Error("Session not found.");
        const data=live.data();
        if(data.facultyUid!==auth.currentUser.uid)throw new Error("This session is not assigned to you.");
        if(data.status!=="active")throw new Error("This session is already closed.");
        tx.update(sessionRef,{
          status:"completed",
          endedAt:serverTimestamp(),
          endedBy:auth.currentUser.uid,
          qrNonce:null,
          expiresAt:serverTimestamp(),
          updatedAt:serverTimestamp()
        });
      });
      toast("Lab session ended successfully.");
      await loadSessions();
    }catch(error){
      toast(error.message||"The lab session could not be ended.","error");
    }
  }

  async function showQr(sessionId,existingNonce=null){
    const sessionRef=doc(db,"lab_sessions",sessionId);
    const sessionSnap=await getDoc(sessionRef);
    if(!sessionSnap.exists())throw new Error("Session not found.");
    const session=sessionSnap.data();
    if(session.facultyUid!==auth.currentUser.uid)throw new Error("This session is not assigned to you.");
    if(String(session.status).toLowerCase()==="completed")throw new Error("This lab session has ended.");
    if(session.status==="cancelled")throw new Error("This lab session was cancelled.");
    if(session.expiresAt?.toMillis&&session.expiresAt.toMillis()<=Date.now())throw new Error("This lab session has expired.");
    let qrUrl=`${location.origin}${location.pathname.replace(/[^/]*$/,"")}checkin.html?sessionId=${encodeURIComponent(sessionId)}`;
    let nonce=existingNonce;
    if(!nonce){
      nonce=crypto.getRandomValues(new Uint32Array(4)).join("-");
      await runTransaction(db,async(tx)=>{
        const liveSnap=await tx.get(sessionRef);
        if(!liveSnap.exists())throw new Error("Session not found.");
        const live=liveSnap.data();
        if(live.facultyUid!==auth.currentUser.uid)throw new Error("This session is not assigned to you.");
        if(live.status!=="active")throw new Error("This lab session is closed.");
        tx.update(sessionRef,{
          qrNonce:nonce,expiresAt:new Date(Date.now()+10*60000),updatedAt:serverTimestamp()
        });
      });
    }
    qrUrl+=`&token=${encodeURIComponent(nonce)}`;
    openModal("Session QR Attendance",`
      <div class="full" style="text-align:center"><div id="qrCode" style="display:grid;place-items:center;min-height:220px"></div><p style="font-size:12px;color:#64748B;word-break:break-all">${escapeHtml(qrUrl)}</p></div>
      <div class="full"><button class="primary-action" id="refreshQr">${icon("refresh-cw")}<span>Refresh QR</span></button></div>`,async()=>{
      await loadSessions();
    });
    if(window.QRCode) new QRCode(document.getElementById("qrCode"),{text:qrUrl,width:220,height:220});
    else {
      document.getElementById("qrCode").innerHTML=`<div class="empty-state"><strong>QRCode library not loaded</strong><span>Use the secure check-in link below.</span></div>`;
      const script=document.createElement("script");script.src="https://cdn.jsdelivr.net/npm/qrcodejs@1.0.0/qrcode.min.js";script.onload=()=>new QRCode(document.getElementById("qrCode"),{text:qrUrl,width:220,height:220});document.head.appendChild(script);
    }
    document.getElementById("refreshQr").addEventListener("click",()=>showQr(sessionId));
  }

  async function attendanceView(){
    document.getElementById("mainContent").innerHTML=`<div class="page-heading"><div><h1>Attendance</h1><p>Take manual attendance or correct a status with a mandatory audit reason.</p></div><div class="d-flex gap-2"><button class="primary-action" id="manualAttendance">${icon("clipboard-plus")}<span>Manual entry</span></button><button class="primary-action" id="exportAttendance">${icon("download")}<span>Export CSV</span></button></div></div><div class="data-panel"><div class="table-toolbar"><div class="search-control">${icon("search")}<input id="attendanceSearch" placeholder="Search session or student..."></div></div><div id="attendanceData" class="empty-state">Loading attendance...</div></div>`;
    document.getElementById("manualAttendance").addEventListener("click",manualAttendanceModal);
    document.getElementById("exportAttendance").addEventListener("click",()=>exportAttendance([]));
    try{
      const snap=await getDocs(query(collection(db,"attendance"),where("facultyUid","==",auth.currentUser.uid)));
      const rows=snap.docs.map(d=>({id:d.id,...d.data()}));
      const target=document.getElementById("attendanceData");
      if(!rows.length){target.innerHTML=`${icon("clipboard-x")}<strong>No attendance records</strong>`;return}
      target.className="table-responsive";target.innerHTML=`<table class="data-table"><thead><tr><th>Student</th><th>Session</th><th>Status</th><th>Actions</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${escapeHtml(r.studentName||r.studentId)}</td><td>${escapeHtml(r.sessionId)}</td><td><span class="status-pill ${r.status==="present"?"status-present":"status-absent"}">${escapeHtml(r.status||"absent")}</span></td><td><button class="module-tab override" data-id="${r.id}">Override</button></td></tr>`).join("")}</tbody></table>`;
      target.querySelectorAll(".override").forEach(b=>b.addEventListener("click",()=>overrideAttendance(b.dataset.id)));
    }catch(error){document.getElementById("attendanceData").innerHTML=`<strong>Unable to load attendance</strong><span>${escapeHtml(error.message)}</span>`}
  }

  function manualAttendanceModal(){
    openModal("Manual Attendance",`
      <div><label>Session ID</label><input id="manualSession"></div>
      <div><label>Student UID</label><input id="manualStudent"></div>
      <div class="full"><label>Status</label><select id="manualStatus"><option>present</option><option>absent</option><option>late</option><option>excused</option></select></div>`,
      async()=>{
        const sessionId=document.getElementById("manualSession").value.trim();
        const studentUid=document.getElementById("manualStudent").value.trim();
        const status=document.getElementById("manualStatus").value;
        if(!sessionId||!studentUid)throw new Error("Session and student UID are required.");
        await runTransaction(db,async(tx)=>{
          const sessionRef=doc(db,"lab_sessions",sessionId);
          const studentRef=doc(db,"students",studentUid);
          const attendanceRef=doc(db,"attendance",`${sessionId}_${studentUid}`);
          const [sessionSnap,studentSnap,attendanceSnap]=await Promise.all([tx.get(sessionRef),tx.get(studentRef),tx.get(attendanceRef)]);
          if(!sessionSnap.exists()||sessionSnap.data().facultyUid!==auth.currentUser.uid)throw new Error("Session is not authorized.");
          if(sessionSnap.data().status!=="active")throw new Error("Attendance can only be recorded during an active session.");
          if(!studentSnap.exists())throw new Error("Student not found.");
          if(studentSnap.data().batchId!==sessionSnap.data().batchId)throw new Error("Student is not in this batch.");
          if(attendanceSnap.exists())throw new Error("Attendance already exists. Use Override to correct it.");
          tx.set(attendanceRef,{
            sessionId,studentUid,studentId:studentSnap.data().studentId||"",
            studentName:studentSnap.data().name||"",batchId:sessionSnap.data().batchId,
            facultyUid:auth.currentUser.uid,status,source:"manual",recordedAt:serverTimestamp()
          });
        });
        toast("Manual attendance saved.");
        await attendanceView();
      });
  }

  function overrideAttendance(id){
    openModal("Correct Attendance",`<div><label>New status</label><select id="newStatus"><option>present</option><option>absent</option><option>late</option><option>excused</option></select></div><div class="full"><label>Mandatory reason</label><textarea id="reason" required></textarea></div>`,async()=>{
      const reason=document.getElementById("reason").value.trim();if(!reason)throw new Error("A correction reason is required.");
      const ref=doc(db,"attendance",id);
      await runTransaction(db,async tx=>{
        const snap=await tx.get(ref);if(!snap.exists())throw new Error("Attendance record not found.");
        const previous=snap.data().status;
        tx.update(ref,{status:document.getElementById("newStatus").value,updatedAt:serverTimestamp(),overriddenBy:auth.currentUser.uid});
        tx.set(doc(collection(db,"attendance_audit_logs")),{
          attendanceId:id,previousStatus:previous,updatedStatus:document.getElementById("newStatus").value,
          reason,facultyUid:auth.currentUser.uid,timestamp:serverTimestamp()
        });
      });
      toast("Attendance corrected and audited.");
      await attendanceView();
    });
  }

  async function pcView(){
    document.getElementById("mainContent").innerHTML=`<div class="page-heading"><div><h1>PC Allocation</h1><p>Manage session-wise student and laboratory PC assignments.</p></div><button class="primary-action" id="allocatePc">${icon("plus")}<span>Allocate PC</span></button></div><div class="panel"><div class="panel-header"><h2>Laboratory status</h2></div><div id="pcGrid" class="pc-grid"><div class="empty-state">Loading PCs...</div></div></div>`;
    document.getElementById("allocatePc").addEventListener("click",()=>openModal("Allocate PC",`<div><label>PC ID</label><input id="pcId"></div><div><label>Student UID</label><input id="studentUid"></div><div class="full"><label>Session ID</label><input id="sessionId"></div>`,async()=>{
      const pcId=document.getElementById("pcId").value.trim(),studentUid=document.getElementById("studentUid").value.trim(),sessionId=document.getElementById("sessionId").value.trim();
      if(!pcId||!studentUid||!sessionId)throw new Error("PC, student and session are required.");
      await runTransaction(db,async(tx)=>{
        const pcRef=doc(db,"lab_pcs",pcId);
        const sessionRef=doc(db,"lab_sessions",sessionId);
        const studentRef=doc(db,"students",studentUid);
        const allocationRef=doc(db,"pc_allocations",`${sessionId}_${pcId}`);
        const studentPcRef=doc(db,"pc_allocations",`${sessionId}_${studentUid}`);
        const [pcSnap,sessionSnap,studentSnap,allocationSnap,studentPcSnap]=await Promise.all([
          tx.get(pcRef),tx.get(sessionRef),tx.get(studentRef),tx.get(allocationRef),tx.get(studentPcRef)
        ]);
        if(!sessionSnap.exists()||sessionSnap.data().facultyUid!==auth.currentUser.uid)throw new Error("Session is not authorized.");
        if(sessionSnap.data().status!=="active")throw new Error("PC allocation is only allowed during an active session.");
        if(!pcSnap.exists())throw new Error("PC not found.");
        if(!studentSnap.exists())throw new Error("Student not found.");
        if(studentSnap.data().batchId!==sessionSnap.data().batchId)throw new Error("Student is not in this session batch.");
        if(pcSnap.data().status==="maintenance")throw new Error("PC is under maintenance.");
        if(allocationSnap.exists()||studentPcSnap.exists())throw new Error("This PC or student already has an allocation for this session.");
        tx.set(allocationRef,{pcId,studentUid,sessionId,facultyUid:auth.currentUser.uid,status:"occupied",allocatedAt:serverTimestamp()});
        tx.set(studentPcRef,{pcId,studentUid,sessionId,facultyUid:auth.currentUser.uid,status:"occupied",allocatedAt:serverTimestamp()});
        tx.update(pcRef,{status:"occupied",currentStudentUid:studentUid,updatedAt:serverTimestamp()});
      });
      toast("PC allocated.");
    }));
    try{
      const snap=await getDocs(collection(db,"lab_pcs"));const target=document.getElementById("pcGrid");
      if(snap.empty){target.innerHTML=`<div class="empty-state"><strong>No PCs configured</strong><span>Admin can add laboratory PCs.</span></div>`;return}
      target.innerHTML=snap.docs.map(d=>{const r=d.data();const status=r.status==="available"?"available":r.status==="maintenance"?"maintenance":"occupied";return`<div class="pc-card ${status}">${icon(status==="available"?"monitor-check":status==="maintenance"?"wrench":"monitor")}${escapeHtml(r.pcNumber||d.id)}<div>${escapeHtml(status)}</div></div>`}).join("");
    }catch(error){document.getElementById("pcGrid").innerHTML=`<span>${escapeHtml(error.message)}</span>`}
  }

  function marksView(){
    document.getElementById("mainContent").innerHTML=`<div class="page-heading"><div><h1>Observation Marks</h1><p>Enter the 20-mark assessment for each student and session.</p></div><button class="primary-action" id="exportMarks">${icon("download")}<span>Export CSV</span></button></div><div class="data-panel"><div id="marksData" class="empty-state"><strong>Add an assessment</strong><button class="primary-action mt-3" id="addMarks">${icon("plus")}<span>Enter marks</span></button></div></div>`;
    document.getElementById("exportMarks").addEventListener("click",()=>exportMarks([]));
    document.getElementById("addMarks").addEventListener("click",()=>openMarksModal());
  }

  function openMarksModal(){
    openModal("Observation Marks",`<div><label>Student UID</label><input id="studentUid"></div><div><label>Session ID</label><input id="marksSession"></div><div><label>Lab preparation (4)</label><input id="prep" type="number" min="0" max="4"></div><div><label>Execution (6)</label><input id="execution" type="number" min="0" max="6"></div><div><label>Code / Experiment (5)</label><input id="code" type="number" min="0" max="5"></div><div><label>Record (3)</label><input id="record" type="number" min="0" max="3"></div><div class="full"><label>Viva (2)</label><input id="viva" type="number" min="0" max="2"></div>`,async()=>{
      const values={labPreparation:Number(document.getElementById("prep").value),practicalExecution:Number(document.getElementById("execution").value),code:Number(document.getElementById("code").value),record:Number(document.getElementById("record").value),viva:Number(document.getElementById("viva").value)};
      const limits=[["Lab preparation",values.labPreparation,4],["Execution",values.practicalExecution,6],["Code",values.code,5],["Record",values.record,3],["Viva",values.viva,2]];
      for(const [name,value,max] of limits){if(!Number.isFinite(value)||value<0||value>max)throw new Error(`${name} must be between 0 and ${max}.`)}
      const total=Object.values(values).reduce((a,b)=>a+b,0);const studentUid=document.getElementById("studentUid").value.trim(),sessionId=document.getElementById("marksSession").value.trim();
      if(!studentUid||!sessionId)throw new Error("Student and session are required.");
      await runTransaction(db,async(tx)=>{
        const sessionRef=doc(db,"lab_sessions",sessionId);
        const studentRef=doc(db,"students",studentUid);
        const marksRef=doc(db,"observation_marks",`${sessionId}_${studentUid}`);
        const [sessionSnap,studentSnap,marksSnap]=await Promise.all([tx.get(sessionRef),tx.get(studentRef),tx.get(marksRef)]);
        if(!sessionSnap.exists()||sessionSnap.data().facultyUid!==auth.currentUser.uid)throw new Error("Session is not authorized.");
        if(sessionSnap.data().status!=="active")throw new Error("Observation marks can only be saved during an active session.");
        if(!studentSnap.exists())throw new Error("Student not found.");
        if(studentSnap.data().batchId!==sessionSnap.data().batchId)throw new Error("Student is not in this session batch.");
        const payload={...values,studentUid,sessionId,facultyUid:auth.currentUser.uid,total,maximum:20,updatedAt:serverTimestamp()};
        if(marksSnap.exists()){
          tx.set(doc(collection(db,"observation_mark_history")),{
            marksId:marksRef.id,previousMarks:marksSnap.data(),updatedMarks:payload,
            facultyUid:auth.currentUser.uid,timestamp:serverTimestamp()
          });
        }
        tx.set(marksRef,{...payload,createdAt:marksSnap.exists()?marksSnap.data().createdAt||serverTimestamp():serverTimestamp()},{merge:true});
      });
      toast(`Marks saved. Total: ${total}/20`);
      marksView();
    });
  }

  function reportsView(){
    document.getElementById("mainContent").innerHTML=`<div class="page-heading"><div><h1>Authorized Reports</h1><p>Export only assigned batch attendance and marks.</p></div></div><div class="stats-grid"><div class="stat-card"><strong>Attendance</strong><span>CSV export</span><button class="primary-action mt-3" id="attExport">${icon("download")}<span>Export</span></button></div><div class="stat-card"><strong>Marks</strong><span>CSV export</span><button class="primary-action mt-3" id="markExport">${icon("download")}<span>Export</span></button></div></div>`;
    document.getElementById("attExport").addEventListener("click",()=>exportAttendance([]));
    document.getElementById("markExport").addEventListener("click",()=>exportMarks([]));
  }

  function openModal(title,fields,onSave){
    const backdrop=document.createElement("div");backdrop.className="modal-backdrop-custom";backdrop.innerHTML=`<div class="modal-card"><h2>${escapeHtml(title)}</h2><div class="form-grid">${fields}</div><div class="modal-actions"><button class="secondary-action" id="cancelModal">Cancel</button><button class="primary-action" id="saveModal"><span>Save</span></button></div></div>`;document.body.appendChild(backdrop);
    backdrop.querySelector("#cancelModal").addEventListener("click",()=>backdrop.remove());backdrop.addEventListener("click",e=>{if(e.target===backdrop)backdrop.remove()});
    backdrop.querySelector("#saveModal").addEventListener("click",async()=>{const b=backdrop.querySelector("#saveModal");b.disabled=true;try{await onSave();backdrop.remove()}catch(e){toast(e.message,"error");b.disabled=false}});
  }
}
start();
