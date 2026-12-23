import { requireRole } from "./guards.js";
import { renderShell, statCard } from "./dashboard.js";
import { escapeHtml, icon, toast, confirmAction, formatDate } from "./utils.js";
import { collection, getDocs, getDoc, addDoc, updateDoc, doc, serverTimestamp, Timestamp, query, where, runTransaction } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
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

  async function overview() {
    document.getElementById("mainContent").innerHTML=`<div class="page-heading"><div><h1>Faculty workspace</h1><p>Welcome back, ${escapeHtml(profile.displayName || "Faculty")}. Manage your assigned lab work.</p></div><button class="primary-action" id="startSession">${icon("play")}<span>Start lab session</span></button></div><div class="stats-grid" id="facultyStats"><div class="stat-card"><strong>—</strong><span>Loading faculty data</span></div></div><div class="dashboard-grid"><section class="panel"><div class="panel-header"><h2>Today's sessions</h2><button id="viewSessions">View all</button></div><div id="todaySessions" class="empty-state">Loading sessions...</div></section><section class="panel"><div class="panel-header"><h2>Attendance summary</h2><div id="attendanceSummary" class="empty-state">Loading attendance...</div></section></div>`;
    document.getElementById("startSession").addEventListener("click",sessionsView);
    document.getElementById("viewSessions").addEventListener("click",sessionsView);
    if(window.lucide)lucide.createIcons();
    await loadFacultyOverview();
  }

  function timestampMillis(value) {
    if(!value)return 0;
    if(typeof value.toMillis==="function")return value.toMillis();
    if(typeof value.seconds==="number")return value.seconds*1000;
    const date=new Date(value);
    return Number.isNaN(date.getTime())?0:date.getTime();
  }

  function kolkataDate(dateValue,timeValue) {
    return Timestamp.fromDate(new Date(`${dateValue}T${timeValue}:00+05:30`));
  }

  function kolkataToday() {
    return new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  }

  async function reconcileExpiredSessions(rows) {
    const now=Date.now();
    await Promise.all(rows.map(async(row)=>{
      const endMillis=row.endAt?timestampMillis(row.endAt):(row.expiresAt?timestampMillis(row.expiresAt):0);
      const startMillis=row.startAt?timestampMillis(row.startAt):0;
      if(row.status==="scheduled"&&startMillis&&startMillis<=now&&endMillis&&endMillis>now){
        await runTransaction(db,async(tx)=>{
          const ref=doc(db,"lab_sessions",row.id);
          const snap=await tx.get(ref);
          if(!snap.exists())return;
          const live=snap.data();
          if(live.status==="scheduled"){
            tx.update(ref,{status:"active",startedAt:serverTimestamp(),updatedAt:serverTimestamp()});
          }
        });
        row.status="active";
      }
      if((row.status==="active"||row.status==="scheduled")&&endMillis&&endMillis<=now){
        await runTransaction(db,async(tx)=>{
          const ref=doc(db,"lab_sessions",row.id);
          const snap=await tx.get(ref);
          if(!snap.exists())return;
          const live=snap.data();
          if(live.status==="completed"||live.status==="cancelled")return;
          const liveEnd=live.endAt?timestampMillis(live.endAt):(live.expiresAt?timestampMillis(live.expiresAt):0);
          if(liveEnd&&liveEnd<=Date.now()){
            tx.update(ref,{status:"completed",endedAt:serverTimestamp(),endedBy:"system",qrNonce:null,updatedAt:serverTimestamp()});
          }
        });
        row.status="completed";
      }
    }));
  }

  async function loadFacultyOverview() {
    try{
      const sessionSnap=await getDocs(query(collection(db,"lab_sessions"),where("facultyUid","==",auth.currentUser.uid)));
      const sessions=sessionSnap.docs.map(d=>({id:d.id,...d.data()}));
      await reconcileExpiredSessions(sessions);
      const batchIds=[...new Set(sessions.map(r=>r.batchId).filter(Boolean))];
      const studentResults=await Promise.all(batchIds.map(async(batchId)=>{
        const snap=await getDocs(query(collection(db,"students"),where("batchId","==",batchId),where("active","==",true)));
        return snap.docs.map(d=>d.id);
      }));
      const assignedStudentIds=[...new Set(studentResults.flat())];
      const today=kolkataToday();
      const todaySessions=sessions.filter(r=>{
        if(r.sessionDate)return r.sessionDate===today;
        const start=timestampMillis(r.startAt||r.createdAt);
        if(!start)return false;
        return new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(start))===today;
      });
      const [attendanceSnap,marksSnap]=await Promise.all([
        getDocs(query(collection(db,"attendance"),where("facultyUid","==",auth.currentUser.uid))),
        getDocs(query(collection(db,"observation_marks"),where("facultyUid","==",auth.currentUser.uid)))
      ]);
      const markedIds=new Set(marksSnap.docs.map(d=>d.id));
      const eligibleSessionStudentPairs=[];
      for(const sessionRow of sessions){
        if(sessionRow.status==="completed"||sessionRow.status==="active"){
          const students=await getDocs(query(collection(db,"students"),where("batchId","==",sessionRow.batchId),where("active","==",true)));
          students.docs.forEach(d=>eligibleSessionStudentPairs.push(`${sessionRow.id}_${d.id}`));
        }
      }
      const pendingMarks=eligibleSessionStudentPairs.filter(id=>!markedIds.has(id)).length;
      const attendanceRows=attendanceSnap.docs.map(d=>d.data());
      const present=attendanceRows.filter(r=>r.status==="present").length;
      document.getElementById("facultyStats").innerHTML=
        statCard("Assigned Students",String(assignedStudentIds.length),"graduation-cap","Live")+
        statCard("Assigned Batches",String(batchIds.length),"layers","Live")+
        statCard("Today's Sessions",String(todaySessions.length),"calendar-check","Live")+
        statCard("Pending Marks",String(pendingMarks),"badge-check","Live");
      const todayTarget=document.getElementById("todaySessions");
      if(!todaySessions.length){
        todayTarget.innerHTML=`${icon("calendar-x")}<strong>No sessions scheduled today</strong><span>Session records for ${escapeHtml(today)} will appear here.</span>`;
      }else{
        todayTarget.className="table-responsive";
        todayTarget.innerHTML=`<table class="data-table"><thead><tr><th>Session</th><th>Code</th><th>Time</th><th>Status</th></tr></thead><tbody>${todaySessions.map(r=>{
          const start=timestampMillis(r.startAt)?new Date(timestampMillis(r.startAt)).toLocaleTimeString("en-IN",{timeZone:"Asia/Kolkata",hour:"2-digit",minute:"2-digit"}):"—";
          const end=timestampMillis(r.endAt)?new Date(timestampMillis(r.endAt)).toLocaleTimeString("en-IN",{timeZone:"Asia/Kolkata",hour:"2-digit",minute:"2-digit"}):"—";
          return `<tr><td><strong>${escapeHtml(r.subject||"Lab Session")}</strong></td><td><code>${escapeHtml(r.sessionCode||"—")}</code></td><td>${start}–${end}</td><td><span class="status-pill ${r.status==="active"?"status-active":r.status==="completed"?"status-completed":"status-scheduled"}">${escapeHtml(r.status||"scheduled")}</span></td></tr>`;
        }).join("")}</tbody></table>`;
      }
      document.getElementById("attendanceSummary").innerHTML=`<div class="stat-card" style="box-shadow:none"><div class="stat-icon">${icon("clipboard-check")}</div><strong>${attendanceRows.length?Math.round(present/attendanceRows.length*100):0}%</strong><span>${present} present from ${attendanceRows.length} records</span></div>`;
      if(window.lucide)lucide.createIcons();
    }catch(error){
      document.getElementById("facultyStats").innerHTML=`<div class="stat-card"><strong>!</strong><span>${escapeHtml(error.message)}</span></div>`;
      document.getElementById("todaySessions").innerHTML=`<strong>Unable to load sessions</strong><span>${escapeHtml(error.message)}</span>`;
      document.getElementById("attendanceSummary").innerHTML=`<strong>Unable to load attendance</strong><span>${escapeHtml(error.message)}</span>`;
    }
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
      await reconcileExpiredSessions(rows);
      target.className="table-responsive";
      target.innerHTML=`<table class="data-table"><thead><tr><th>Session</th><th>Session code</th><th>Batch / Lab</th><th>Date / Time</th><th>Status</th><th>Actions</th></tr></thead><tbody>${rows.map(r=>{
        const normalized=String(r.status||"scheduled").toLowerCase();
        const statusClass=normalized==="active"?"status-active":normalized==="completed"?"status-completed":normalized==="cancelled"?"status-cancelled":"status-scheduled";
        const start=timestampMillis(r.startAt)?new Date(timestampMillis(r.startAt)).toLocaleTimeString("en-IN",{timeZone:"Asia/Kolkata",hour:"2-digit",minute:"2-digit"}):"—";
        const end=timestampMillis(r.endAt)?new Date(timestampMillis(r.endAt)).toLocaleTimeString("en-IN",{timeZone:"Asia/Kolkata",hour:"2-digit",minute:"2-digit"}):"—";
        return `<tr><td><strong>${escapeHtml(r.subject||r.title||"Lab Session")}</strong></td><td><code>${escapeHtml(r.sessionCode||"—")}</code></td><td>${escapeHtml(r.batchName||r.batchId||"—")} / ${escapeHtml(r.labName||r.labId||"—")}</td><td>${escapeHtml(r.sessionDate||formatDate(r.createdAt))}<br><small>${start}–${end}</small></td><td><span class="status-pill ${statusClass}">${escapeHtml(normalized)}</span></td><td><div class="table-actions">${normalized==="active"?`<button class="module-tab qr-row" data-id="${r.id}" title="Open session QR">${icon("qr-code")}<span>QR</span></button>`:""}${normalized==="active"?`<button class="module-tab danger-row" data-id="${r.id}" title="End this lab session">${icon("circle-stop")}<span>End</span></button>`:""}<button class="module-tab copy-code" data-code="${escapeHtml(r.sessionCode||"")}" title="Copy 8-digit session code">${icon("copy")}<span>Copy</span></button></div></td></tr>`;
      }).join("")}</tbody></table>`;
      target.querySelectorAll(".qr-row").forEach(b=>b.addEventListener("click",()=>showQr(b.dataset.id)));
      target.querySelectorAll(".danger-row").forEach(b=>b.addEventListener("click",()=>endSession(b.dataset.id)));
      target.querySelectorAll(".copy-code").forEach(b=>b.addEventListener("click",async()=>{if(!b.dataset.code)return;await navigator.clipboard.writeText(b.dataset.code);toast("Session code copied.");}));
    }catch(error){target.innerHTML=`<strong>Unable to load sessions</strong><span>${escapeHtml(error.message)}</span>`}
  }

  function newSessionModal(){
    openModal("Start Lab Session",`
      <div class="full"><label>Session title / subject</label><input id="subject" required maxlength="120"></div>
      <div><label>Batch</label><select id="batchId" required><option value="">Loading batches...</option></select></div>
      <div><label>Laboratory</label><select id="labId" required><option value="">Loading laboratories...</option></select></div>
      <div><label>Session date</label><input id="sessionDate" type="date" value="${kolkataToday()}" required></div>
      <div><label>Start time (Asia/Kolkata)</label><input id="startTime" type="time" value="09:00" required></div>
      <div><label>End time (Asia/Kolkata)</label><input id="endTime" type="time" value="10:30" required></div>`,async()=>{
      const batchId=document.getElementById("batchId").value.trim();
      const labId=document.getElementById("labId").value.trim();
      const subject=document.getElementById("subject").value.trim();
      const sessionDate=document.getElementById("sessionDate").value;
      const startTime=document.getElementById("startTime").value;
      const endTime=document.getElementById("endTime").value;
      if(!batchId||!labId||!subject||!sessionDate||!startTime||!endTime)throw new Error("All session fields are required.");
      const startAt=kolkataDate(sessionDate,startTime);
      const endAt=kolkataDate(sessionDate,endTime);
      if(endAt.toMillis()<=startAt.toMillis())throw new Error("End time must be after start time.");
      const now=Date.now();
      const status=startAt.toMillis()>now?"scheduled":"active";
      const qrNonce=crypto.getRandomValues(new Uint32Array(4)).join("-");

      const sessionRef=doc(collection(db,"lab_sessions"));
      let sessionCode="";
      await runTransaction(db,async(tx)=>{
        for(let attempt=0;attempt<12;attempt++){
          const code=String(Math.floor(10000000+Math.random()*90000000));
          const codeRef=doc(db,"session_codes",code);
          const codeSnap=await tx.get(codeRef);
          if(!codeSnap.exists()){
            sessionCode=code;
            tx.set(codeRef,{
              code,sessionId:sessionRef.id,facultyUid:auth.currentUser.uid,
              createdAt:serverTimestamp()
            });
            break;
          }
        }
        if(!sessionCode)throw new Error("Could not reserve a unique session code. Please try again.");
        const batchName=document.getElementById("batchId").selectedOptions[0]?.textContent||batchId;
        const labName=document.getElementById("labId").selectedOptions[0]?.textContent||labId;
        tx.set(sessionRef,{
          facultyUid:auth.currentUser.uid,batchId,labId,subject,sessionCode,status,
          batchName,labName,
          sessionDate,startAt,endAt,expiresAt:endAt,duration:Math.round((endAt.toMillis()-startAt.toMillis())/60000),
          qrNonce,endAt,startAt,
          createdAt:serverTimestamp(),updatedAt:serverTimestamp()
        });
      });
      const allocationSnap=await getDocs(query(collection(db,"pc_allocations"),where("sessionId","==",sessionId)));
      await runTransaction(db,async(tx)=>{
        for(const allocationDoc of allocationSnap.docs){
          const allocation=allocationDoc.data();
          const allocationRef=doc(db,"pc_allocations",allocationDoc.id);
          tx.update(allocationRef,{status:"released",releasedAt:serverTimestamp(),releaseReason:"session_completed"});
          if(allocation.pcId){
            const pcRef=doc(db,"lab_pcs",allocation.pcId);
            const pcSnap=await tx.get(pcRef);
            if(pcSnap.exists())tx.update(pcRef,{status:"available",currentStudentUid:null,updatedAt:serverTimestamp()});
          }
        }
      });
      await showQr(sessionRef.id,status==="active"?qrNonce:null);
      await overview();
      toast(`Lab session ${status==="scheduled"?"scheduled":"started"} with code ${sessionCode}.`);
    });
    Promise.all([getDocs(collection(db,"batches")),getDocs(collection(db,"labs"))]).then(([batches,labs])=>{
      const batchSelect=document.getElementById("batchId");
      const labSelect=document.getElementById("labId");
      if(batchSelect)batchSelect.innerHTML=`<option value="">Select batch</option>${batches.docs.map(d=>`<option value="${escapeHtml(d.id)}">${escapeHtml(d.data().name||d.id)}</option>`).join("")}`;
      if(labSelect)labSelect.innerHTML=`<option value="">Select laboratory</option>${labs.docs.map(d=>`<option value="${escapeHtml(d.id)}">${escapeHtml(d.data().name||d.data().labNumber||d.id)}</option>`).join("")}`;
    }).catch(error=>toast(error.message||"Could not load batches and laboratories.","error"));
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
    if(session.status==="scheduled")throw new Error("This lab session has not started yet.");
    const endMillis=session.endAt?timestampMillis(session.endAt):(session.expiresAt?timestampMillis(session.expiresAt):0);
    if(endMillis&&endMillis<=Date.now())throw new Error("This lab session has expired.");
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
        const liveEnd=live.endAt?timestampMillis(live.endAt):(live.expiresAt?timestampMillis(live.expiresAt):0);
        if(liveEnd&&liveEnd<=Date.now())throw new Error("This lab session has ended.");
        const refreshExpiry=new Date(Math.min(Date.now()+10*60000,liveEnd||Date.now()+10*60000));
        tx.update(sessionRef,{
          qrNonce:nonce,expiresAt:Timestamp.fromDate(refreshExpiry),updatedAt:serverTimestamp()
        });
      });
    }
    qrUrl+=`&token=${encodeURIComponent(nonce)}`;
    openModal("Session QR Attendance",`
      <div class="full"><div class="session-code-banner"><span>Session code</span><strong>${escapeHtml(session.sessionCode||"Not assigned")}</strong><button class="module-tab" id="copySessionCode" type="button">${icon("copy")}<span>Copy</span></button></div></div>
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
    document.getElementById("copySessionCode")?.addEventListener("click",async()=>{
      if(session.sessionCode)await navigator.clipboard.writeText(session.sessionCode);
      toast("Session code copied.");
    });
  }

  async function attendanceView(){
    document.getElementById("mainContent").innerHTML=`<div class="page-heading"><div><h1>Attendance</h1><p>Take manual attendance or correct a status with a mandatory audit reason.</p></div><div class="d-flex gap-2"><button class="primary-action" id="manualAttendance">${icon("clipboard-plus")}<span>Manual entry</span></button><button class="primary-action" id="exportAttendance">${icon("download")}<span>Export CSV</span></button></div></div><div class="data-panel"><div class="table-toolbar"><div class="search-control">${icon("search")}<input id="attendanceSearch" placeholder="Search session or student..."></div></div><div id="attendanceData" class="empty-state">Loading attendance...</div></div>`;
    document.getElementById("manualAttendance").addEventListener("click",manualAttendanceModal);
    document.getElementById("exportAttendance").addEventListener("click",async()=>{
      try{
        const snap=await getDocs(query(collection(db,"attendance"),where("facultyUid","==",auth.currentUser.uid)));
        const rows=snap.docs.map(d=>{const r=d.data();return{studentId:r.studentId||"",studentName:r.studentName||"",sessionId:r.sessionId||"",date:formatDate(r.recordedAt),status:r.status||"",recordedAt:r.recordedAt?.toDate?r.recordedAt.toDate().toISOString():""}});
        exportAttendance(rows);
      }catch(error){toast(error.message||"Could not export attendance.","error");}
    });
    try{
      const snap=await getDocs(query(collection(db,"attendance"),where("facultyUid","==",auth.currentUser.uid)));
      const rows=snap.docs.map(d=>({id:d.id,...d.data()}));
      const target=document.getElementById("attendanceData");
      if(!rows.length){target.innerHTML=`${icon("clipboard-x")}<strong>No attendance records</strong>`;return}
      const [studentSnap,sessionSnap]=await Promise.all([
        getDocs(collection(db,"students")),
        getDocs(query(collection(db,"lab_sessions"),where("facultyUid","==",auth.currentUser.uid)))
      ]);
      const studentMap=new Map(studentSnap.docs.map(d=>[d.id,{id:d.id,...d.data()}]));
      const sessionMap=new Map(sessionSnap.docs.map(d=>[d.id,{id:d.id,...d.data()}]));
      target.className="table-responsive";target.innerHTML=`<table class="data-table"><thead><tr><th>Student</th><th>Roll number</th><th>Session</th><th>Session code</th><th>Date / time</th><th>Status</th><th>Actions</th></tr></thead><tbody>${rows.map(r=>{
        const student=studentMap.get(r.studentUid)||{};
        const session=sessionMap.get(r.sessionId)||{};
        const studentName=r.studentName&&r.studentName!=="Student"?r.studentName:(student.name||"Student profile unavailable");
        const roll=r.studentId||student.studentId||"—";
        const recorded=r.recordedAt?.toDate?r.recordedAt.toDate().toLocaleString("en-IN",{timeZone:"Asia/Kolkata"}):"—";
        return `<tr><td><strong>${escapeHtml(studentName)}</strong></td><td>${escapeHtml(roll)}</td><td>${escapeHtml(session.subject||session.title||"Lab Session")}</td><td><code>${escapeHtml(session.sessionCode||"—")}</code></td><td>${escapeHtml(recorded)}</td><td><span class="status-pill ${r.status==="present"?"status-present":"status-absent"}">${escapeHtml(r.status||"absent")}</span></td><td><button class="module-tab override" data-id="${r.id}">${icon("pencil")}<span>Override</span></button></td></tr>`;
      }).join("")}</tbody></table>`;
      target.querySelectorAll(".override").forEach(b=>b.addEventListener("click",()=>overrideAttendance(b.dataset.id)));
    }catch(error){document.getElementById("attendanceData").innerHTML=`<strong>Unable to load attendance</strong><span>${escapeHtml(error.message)}</span>`}
  }

  function manualAttendanceModal(){
    openModal("Manual Attendance",`
      <div><label>Session</label><select id="manualSession"><option value="">Loading sessions...</option></select></div>
      <div><label>Student</label><select id="manualStudent"><option value="">Select a session first</option></select></div>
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
          const manualSession=sessionSnap.data();
          const manualEnd=manualSession.endAt?timestampMillis(manualSession.endAt):(manualSession.expiresAt?timestampMillis(manualSession.expiresAt):0);
          if(manualEnd&&manualEnd<=Date.now())throw new Error("This lab session has ended.");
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
    Promise.all([
      getDocs(query(collection(db,"lab_sessions"),where("facultyUid","==",auth.currentUser.uid))),
      getDocs(collection(db,"students"))
    ]).then(([sessionSnap,studentSnap])=>{
      const sessionSelect=document.getElementById("manualSession");
      const studentSelect=document.getElementById("manualStudent");
      const sessions=sessionSnap.docs.map(d=>({id:d.id,...d.data()})).filter(r=>r.status==="active");
      if(sessionSelect)sessionSelect.innerHTML=`<option value="">Select active session</option>${sessions.map(r=>`<option value="${escapeHtml(r.id)}">${escapeHtml(r.subject||"Lab Session")} — ${escapeHtml(r.sessionCode||r.id)}</option>`).join("")}`;
      const studentMap=studentSnap.docs.map(d=>({id:d.id,...d.data()}));
      if(sessionSelect&&studentSelect){
        sessionSelect.addEventListener("change",()=>{
          const session=sessions.find(r=>r.id===sessionSelect.value);
          const eligible=session?studentMap.filter(s=>s.batchId===session.batchId&&s.active!==false):[];
          studentSelect.innerHTML=`<option value="">Select student</option>${eligible.map(s=>`<option value="${escapeHtml(s.id)}">${escapeHtml(s.name||"Student")} — ${escapeHtml(s.studentId||s.id)}</option>`).join("")}`;
        });
      }
    }).catch(error=>toast(error.message||"Could not load attendance selections.","error"));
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
    document.getElementById("allocatePc").addEventListener("click",()=>openModal("Allocate PC",`<div><label>Active session</label><select id="sessionId"><option value="">Loading sessions...</option></select></div><div><label>Available PC</label><select id="pcId"><option value="">Loading PCs...</option></select></div><div class="full"><label>Student</label><select id="studentUid"><option value="">Select a session first</option></select></div>`,async()=>{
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
        const allocationSession=sessionSnap.data();
        const allocationEnd=allocationSession.endAt?timestampMillis(allocationSession.endAt):(allocationSession.expiresAt?timestampMillis(allocationSession.expiresAt):0);
        if(allocationEnd&&allocationEnd<=Date.now())throw new Error("This lab session has ended.");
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
      await pcView();
    }));
    Promise.all([
      getDocs(query(collection(db,"lab_sessions"),where("facultyUid","==",auth.currentUser.uid))),
      getDocs(collection(db,"lab_pcs")),
      getDocs(collection(db,"students"))
    ]).then(([sessionSnap,pcSnap,studentSnap])=>{
      const sessionSelect=document.getElementById("sessionId");
      const pcSelect=document.getElementById("pcId");
      const studentSelect=document.getElementById("studentUid");
      const sessions=sessionSnap.docs.map(d=>({id:d.id,...d.data()})).filter(r=>r.status==="active");
      const pcs=pcSnap.docs.map(d=>({id:d.id,...d.data()})).filter(r=>r.status!=="maintenance");
      const students=studentSnap.docs.map(d=>({id:d.id,...d.data()}));
      if(sessionSelect)sessionSelect.innerHTML=`<option value="">Select active session</option>${sessions.map(r=>`<option value="${escapeHtml(r.id)}">${escapeHtml(r.subject||"Lab Session")} — ${escapeHtml(r.sessionCode||r.id)}</option>`).join("")}`;
      if(pcSelect)pcSelect.innerHTML=`<option value="">Select PC</option>${pcs.map(r=>`<option value="${escapeHtml(r.id)}">${escapeHtml(r.pcNumber||r.name||r.pcName||r.id)}</option>`).join("")}`;
      if(sessionSelect&&studentSelect){
        sessionSelect.addEventListener("change",()=>{
          const session=sessions.find(r=>r.id===sessionSelect.value);
          const eligible=session?students.filter(s=>s.batchId===session.batchId&&s.active!==false):[];
          studentSelect.innerHTML=`<option value="">Select student</option>${eligible.map(s=>`<option value="${escapeHtml(s.id)}">${escapeHtml(s.name||"Student")} — ${escapeHtml(s.studentId||s.id)}</option>`).join("")}`;
        });
      }
    }).catch(error=>toast(error.message||"Could not load PC allocation selections.","error"));
    try{
      const [snap,allocationSnap,studentSnap,sessionSnap]=await Promise.all([
        getDocs(collection(db,"lab_pcs")),
        getDocs(collection(db,"pc_allocations")),
        getDocs(collection(db,"students")),
        getDocs(query(collection(db,"lab_sessions"),where("facultyUid","==",auth.currentUser.uid)))
      ]);
      const target=document.getElementById("pcGrid");
      if(snap.empty){target.innerHTML=`<div class="empty-state"><strong>No PCs configured</strong><span>Admin can add laboratory PCs.</span></div>`;return}
      const allocations=new Map(allocationSnap.docs.map(d=>[d.data().pcId,{id:d.id,...d.data()}]));
      const students=new Map(studentSnap.docs.map(d=>[d.id,{id:d.id,...d.data()}]));
      const sessions=new Map(sessionSnap.docs.map(d=>[d.id,{id:d.id,...d.data()}]));
      target.innerHTML=snap.docs.map(d=>{
        const r=d.data();
        const allocation=allocations.get(d.id);
        const student=allocation?students.get(allocation.studentUid):null;
        const session=allocation?sessions.get(allocation.sessionId):null;
        const status=r.status==="maintenance"?"maintenance":allocation&&allocation.status==="occupied"?"occupied":"available";
        const pcName=r.pcNumber||r.name||r.pcName||d.id;
        return`<div class="pc-card ${status}">${icon(status==="available"?"monitor-check":status==="maintenance"?"wrench":"monitor")}<strong>${escapeHtml(pcName)}</strong><div>${escapeHtml(status)}</div>${student?`<small>${escapeHtml(student.name||"Student")}<br>${escapeHtml(student.studentId||student.id)}</small>`:""}${session?`<small>${escapeHtml(session.subject||"Lab Session")} · ${escapeHtml(session.sessionCode||session.id)}</small>`:""}</div>`;
      }).join("");
    }catch(error){document.getElementById("pcGrid").innerHTML=`<span>${escapeHtml(error.message)}</span>`}
  }

  function marksView(){
    document.getElementById("mainContent").innerHTML=`<div class="page-heading"><div><h1>Observation Marks</h1><p>Enter the 20-mark assessment for each student and session.</p></div><button class="primary-action" id="exportMarks">${icon("download")}<span>Export CSV</span></button></div><div class="data-panel"><div class="table-toolbar"><div class="search-control">${icon("search")}<input id="marksSearch" placeholder="Search student or session..."></div></div><div id="marksData" class="empty-state">Loading saved marks...</div><div class="p-3"><button class="primary-action" id="addMarks">${icon("plus")}<span>Enter marks</span></button></div></div>`;
    document.getElementById("exportMarks").addEventListener("click",async()=>{
      try{
        const snap=await getDocs(query(collection(db,"observation_marks"),where("facultyUid","==",auth.currentUser.uid)));
        const rows=snap.docs.map(d=>{const r=d.data();return{studentId:r.studentId||"",studentName:r.studentName||"",sessionId:r.sessionId||"",labPreparation:r.labPreparation,practicalExecution:r.practicalExecution,code:r.code,record:r.record,viva:r.viva,total:r.total,maximum:r.maximum||20}});
        exportMarks(rows);
      }catch(error){toast(error.message||"Could not export marks.","error");}
    });
    document.getElementById("addMarks").addEventListener("click",()=>openMarksModal());
    loadSavedMarks();
  }

  async function loadSavedMarks() {
    const target=document.getElementById("marksData");
    try{
      const [marksSnap,studentSnap,sessionSnap]=await Promise.all([
        getDocs(query(collection(db,"observation_marks"),where("facultyUid","==",auth.currentUser.uid))),
        getDocs(collection(db,"students")),
        getDocs(query(collection(db,"lab_sessions"),where("facultyUid","==",auth.currentUser.uid)))
      ]);
      if(marksSnap.empty){target.innerHTML=`${icon("badge-x")}<strong>No marks saved</strong><span>Enter the first observation assessment.</span>`;return;}
      const students=new Map(studentSnap.docs.map(d=>[d.id,{id:d.id,...d.data()}]));
      const sessions=new Map(sessionSnap.docs.map(d=>[d.id,{id:d.id,...d.data()}]));
      target.className="table-responsive";
      target.innerHTML=`<table class="data-table"><thead><tr><th>Student</th><th>Roll number</th><th>Session</th><th>Code</th><th>Preparation</th><th>Execution</th><th>Code</th><th>Record</th><th>Viva</th><th>Total</th></tr></thead><tbody>${marksSnap.docs.map(d=>{
        const r=d.data();
        const student=students.get(r.studentUid)||{};
        const session=sessions.get(r.sessionId)||{};
        return `<tr><td><strong>${escapeHtml(student.name||r.studentName||"Student")}</strong></td><td>${escapeHtml(student.studentId||r.studentId||"—")}</td><td>${escapeHtml(session.subject||"Lab Session")}</td><td><code>${escapeHtml(session.sessionCode||"—")}</code></td><td>${r.labPreparation}/4</td><td>${r.practicalExecution}/6</td><td>${r.code}/5</td><td>${r.record}/3</td><td>${r.viva}/2</td><td><strong>${r.total}/20</strong></td></tr>`;
      }).join("")}</tbody></table>`;
      document.getElementById("marksSearch").addEventListener("input",event=>{
        const term=event.target.value.toLowerCase();
        target.querySelectorAll("tbody tr").forEach(tr=>tr.style.display=tr.textContent.toLowerCase().includes(term)?"":"none");
      });
    }catch(error){
      target.className="empty-state";
      target.innerHTML=`<strong>Unable to load observation marks</strong><span>${escapeHtml(error.message)}</span>`;
    }
  }

  function openMarksModal(){
    openModal("Observation Marks",`<div><label>Session</label><select id="marksSession"><option value="">Loading sessions...</option></select></div><div><label>Student</label><select id="studentUid"><option value="">Select a session first</option></select></div><div><label>Lab preparation (4)</label><input id="prep" type="number" min="0" max="4" required></div><div><label>Execution (6)</label><input id="execution" type="number" min="0" max="6" required></div><div><label>Code / Experiment (5)</label><input id="code" type="number" min="0" max="5" required></div><div><label>Record (3)</label><input id="record" type="number" min="0" max="3" required></div><div><label>Viva (2)</label><input id="viva" type="number" min="0" max="2" required></div>`,async()=>{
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
        if(!["active","completed"].includes(sessionSnap.data().status))throw new Error("Observation marks require an active or completed session.");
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
    Promise.all([
      getDocs(query(collection(db,"lab_sessions"),where("facultyUid","==",auth.currentUser.uid))),
      getDocs(collection(db,"students"))
    ]).then(([sessionSnap,studentSnap])=>{
      const sessionSelect=document.getElementById("marksSession");
      const studentSelect=document.getElementById("studentUid");
      const sessions=sessionSnap.docs.map(d=>({id:d.id,...d.data()})).filter(r=>["active","completed"].includes(r.status));
      const students=studentSnap.docs.map(d=>({id:d.id,...d.data()}));
      if(sessionSelect)sessionSelect.innerHTML=`<option value="">Select session</option>${sessions.map(r=>`<option value="${escapeHtml(r.id)}">${escapeHtml(r.subject||"Lab Session")} — ${escapeHtml(r.sessionCode||r.id)}</option>`).join("")}`;
      if(sessionSelect&&studentSelect){
        sessionSelect.addEventListener("change",()=>{
          const session=sessions.find(r=>r.id===sessionSelect.value);
          const eligible=session?students.filter(s=>s.batchId===session.batchId&&s.active!==false):[];
          studentSelect.innerHTML=`<option value="">Select student</option>${eligible.map(s=>`<option value="${escapeHtml(s.id)}">${escapeHtml(s.name||"Student")} — ${escapeHtml(s.studentId||s.id)}</option>`).join("")}`;
        });
      }
    }).catch(error=>toast(error.message||"Could not load marks selections.","error"));
  }

  function reportsView(){
    document.getElementById("mainContent").innerHTML=`<div class="page-heading"><div><h1>Authorized Reports</h1><p>Export only assigned batch attendance and marks.</p></div></div><div class="stats-grid"><div class="stat-card"><strong>Attendance</strong><span>CSV export</span><button class="primary-action mt-3" id="attExport">${icon("download")}<span>Export</span></button></div><div class="stat-card"><strong>Marks</strong><span>CSV export</span><button class="primary-action mt-3" id="markExport">${icon("download")}<span>Export</span></button></div></div>`;
    document.getElementById("attExport").addEventListener("click",async()=>{
      try{
        const snap=await getDocs(query(collection(db,"attendance"),where("facultyUid","==",auth.currentUser.uid)));
        const rows=snap.docs.map(d=>{const r=d.data();return{studentId:r.studentId||"",studentName:r.studentName||"",sessionId:r.sessionId||"",date:formatDate(r.recordedAt),status:r.status||"",recordedAt:r.recordedAt?.toDate?r.recordedAt.toDate().toISOString():""}});
        exportAttendance(rows);
      }catch(error){toast(error.message||"Could not export attendance.","error");}
    });
    document.getElementById("markExport").addEventListener("click",async()=>{
      try{
        const snap=await getDocs(query(collection(db,"observation_marks"),where("facultyUid","==",auth.currentUser.uid)));
        const rows=snap.docs.map(d=>{const r=d.data();return{studentId:r.studentId||"",studentName:r.studentName||"",sessionId:r.sessionId||"",labPreparation:r.labPreparation,practicalExecution:r.practicalExecution,code:r.code,record:r.record,viva:r.viva,total:r.total,maximum:r.maximum||20}});
        exportMarks(rows);
      }catch(error){toast(error.message||"Could not export marks.","error");}
    });
  }

  function openModal(title,fields,onSave){
    const backdrop=document.createElement("div");backdrop.className="modal-backdrop-custom";backdrop.innerHTML=`<div class="modal-card"><h2>${escapeHtml(title)}</h2><div class="form-grid">${fields}</div><div class="modal-actions"><button class="secondary-action" id="cancelModal">Cancel</button><button class="primary-action" id="saveModal"><span>Save</span></button></div></div>`;document.body.appendChild(backdrop);
    backdrop.querySelector("#cancelModal").addEventListener("click",()=>backdrop.remove());backdrop.addEventListener("click",e=>{if(e.target===backdrop)backdrop.remove()});
    backdrop.querySelector("#saveModal").addEventListener("click",async()=>{const b=backdrop.querySelector("#saveModal");b.disabled=true;try{await onSave();backdrop.remove()}catch(e){toast(e.message,"error");b.disabled=false}});
  }
}
start();
