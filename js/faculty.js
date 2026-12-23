import { requireRole } from "./guards.js";
import { renderShell, statCard } from "./dashboard.js";
import { escapeHtml, icon, toast, confirmAction, filterReportRows, formatDate, createQrToken, hashQrToken, trapDialogFocus } from "./utils.js";
import { collection, getDocs, getDoc, doc, serverTimestamp, Timestamp, query, where, runTransaction } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { exportAttendance, exportMarks, loadAttendanceReportRows, loadMarksReportRows } from "./reports.js";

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
  let assignments;
  try{
    const assignmentSnap=await getDoc(doc(db,"faculty",auth.currentUser.uid));
    if(!assignmentSnap.exists())throw new Error("Your faculty profile and batch/laboratory assignments are missing. Ask an administrator to configure them.");
    const data=assignmentSnap.data();
    const ids=(primary,legacy)=>[...new Set((Array.isArray(data[primary])?data[primary]:Array.isArray(data[legacy])?data[legacy]:[]).filter(value=>typeof value==="string"&&value.length>0))];
    assignments={batchIds:ids("assignedBatchIds","assignedBatches"),labIds:ids("assignedLabIds","assignedLabs")};
  }catch(error){
    assignments={batchIds:[],labIds:[],error};
  }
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

  function createSessionCode() {
    if(!globalThis.crypto?.getRandomValues)throw new Error("Secure session code generation is unavailable.");
    const values=new Uint32Array(1);
    globalThis.crypto.getRandomValues(values);
    return String(10000000+(values[0]%90000000));
  }

  async function getAssignedSessions() {
    if(!assignments.batchIds.length||!assignments.labIds.length)return [];
    const queries=[];
    assignments.batchIds.forEach(batchId=>assignments.labIds.forEach(labId=>{
      queries.push(getDocs(query(collection(db,"lab_sessions"),where("facultyUid","==",auth.currentUser.uid),where("batchId","==",batchId),where("labId","==",labId))));
    }));
    const snapshots=await Promise.all(queries);
    const rows=new Map();
    snapshots.forEach(snap=>snap.docs.forEach(item=>rows.set(item.id,{id:item.id,...item.data()})));
    return [...rows.values()];
  }

  async function getStudentsForBatches(batchIds=assignments.batchIds) {
    const snapshots=await Promise.all(batchIds.map(batchId=>getDocs(query(collection(db,"students"),where("batchId","==",batchId)))));
    const rows=new Map();
    snapshots.forEach(snap=>snap.docs.forEach(item=>rows.set(item.id,{id:item.id,...item.data()})));
    return [...rows.values()].filter(row=>row.active!==false);
  }

  async function getSessionsRecords(collectionName,sessions,includeBatch=false) {
    const snapshots=await Promise.all(sessions.map(sessionRow=>{
      const filters=[where("facultyUid","==",auth.currentUser.uid),where("sessionId","==",sessionRow.id)];
      if(includeBatch)filters.push(where("batchId","==",sessionRow.batchId));
      return getDocs(query(collection(db,collectionName),...filters));
    }));
    const rows=new Map();
    snapshots.forEach(snap=>snap.docs.forEach(item=>rows.set(item.id,{id:item.id,...item.data()})));
    return [...rows.values()];
  }

  async function getAssignedPcs() {
    const snapshots=await Promise.all(assignments.labIds.map(labId=>getDocs(query(collection(db,"lab_pcs"),where("labId","==",labId)))));
    const rows=new Map();
    snapshots.forEach(snap=>snap.docs.forEach(item=>rows.set(item.id,{id:item.id,...item.data()})));
    return [...rows.values()];
  }

  async function activateScheduledSession(sessionId) {
    const token=createQrToken();
    const tokenHash=await hashQrToken(token);
    const sessionRef=doc(db,"lab_sessions",sessionId);
    const secretRef=doc(db,"session_secrets",sessionId);
    let activated=false;
    await runTransaction(db,async(tx)=>{
      const snap=await tx.get(sessionRef);
      if(!snap.exists())throw new Error("Session not found.");
      const row=snap.data();
      if(row.facultyUid!==auth.currentUser.uid)throw new Error("This session is not assigned to you.");
      if(row.status!=="scheduled")return;
      const start=timestampMillis(row.startAt),end=timestampMillis(row.endAt),now=Date.now();
      if(start>now||end<=now)return;
      const expiresAt=Timestamp.fromDate(new Date(Math.min(now+10*60*1000,end)));
      tx.update(sessionRef,{status:"active",startedAt:serverTimestamp(),expiresAt,qrNonce:null,updatedAt:serverTimestamp()});
      tx.set(secretRef,{sessionId,facultyUid:auth.currentUser.uid,tokenHash,expiresAt,updatedAt:serverTimestamp()});
      activated=true;
    });
    return activated;
  }

  async function finishSession(sessionId,nextStatus="completed",retry=0) {
    if(!["completed","cancelled"].includes(nextStatus))throw new Error("Unsupported session transition.");
    const sessionRef=doc(db,"lab_sessions",sessionId);
    const allocationSnap=await getDocs(query(collection(db,"pc_allocations"),where("facultyUid","==",auth.currentUser.uid),where("sessionId","==",sessionId)));
    const refs=allocationSnap.docs.map(item=>({id:item.id,ref:doc(db,"pc_allocations",item.id)}));
    const pcIds=[...new Set(allocationSnap.docs.map(item=>item.data().pcId).filter(Boolean))];
    const pcRefs=pcIds.map(pcId=>doc(db,"lab_pcs",pcId));
    const secretRef=doc(db,"session_secrets",sessionId);
    let stateChanged=false;
    await runTransaction(db,async(tx)=>{
      const sessionSnap=await tx.get(sessionRef);
      if(!sessionSnap.exists())throw new Error("Session not found.");
      const live=sessionSnap.data();
      if(live.facultyUid!==auth.currentUser.uid)throw new Error("This session is not assigned to you.");
      if(!assignments.batchIds.includes(live.batchId)||!assignments.labIds.includes(live.labId))throw new Error("This session is no longer within your assigned scope.");
      if(live.status==="completed"||live.status==="cancelled")return;
      if(!["scheduled","active"].includes(live.status))throw new Error("This session cannot be closed from its current state.");
      if(nextStatus==="completed"&&live.status==="scheduled"&&timestampMillis(live.endAt)>Date.now())throw new Error("A scheduled session can only be completed after its end time; cancel it instead.");

      const [allocationSnaps,pcSnaps,secretSnap]=await Promise.all([
        Promise.all(refs.map(item=>tx.get(item.ref))),
        Promise.all(pcRefs.map(ref=>tx.get(ref))),
        tx.get(secretRef)
      ]);
      const liveAllocations=allocationSnaps.map((snap,index)=>({snap,id:refs[index].id}))
        .filter(item=>item.snap.exists()&&item.snap.data().status==="occupied");
      const occupiedPcIds=new Set(liveAllocations
        .filter(item=>item.id===`${sessionId}_${item.snap.data().pcId}`)
        .map(item=>item.snap.data().pcId));
      const countIsTracked=Object.prototype.hasOwnProperty.call(live,"activeAllocationCount");
      if(countIsTracked&&live.activeAllocationCount!==occupiedPcIds.size){
        const error=new Error("PC allocation state changed while closing the session. Please retry.");
        error.code="allocation-state-changed";
        throw error;
      }

      const nowFields=nextStatus==="completed"
        ?{status:"completed",endedAt:serverTimestamp(),endedBy:auth.currentUser.uid}
        :{status:"cancelled",cancelledAt:serverTimestamp(),cancelledBy:auth.currentUser.uid};
      tx.update(sessionRef,{...nowFields,activeAllocationCount:0,qrNonce:null,expiresAt:serverTimestamp(),updatedAt:serverTimestamp()});
      if(secretSnap.exists())tx.delete(secretRef);

      liveAllocations.forEach(({snap,id})=>{
        const allocation=snap.data();
        tx.update(doc(db,"pc_allocations",id),{status:"released",releasedAt:serverTimestamp(),releaseReason:nextStatus==="cancelled"?"session_cancelled":"session_completed"});
      });
      pcSnaps.forEach((snap,index)=>{
        if(!snap.exists())return;
        const pc=snap.data();
        if(pc.status==="occupied"&&pc.currentSessionId===sessionId&&occupiedPcIds.has(pcIds[index])){
          tx.update(pcRefs[index],{status:"available",currentSessionId:null,currentStudentUid:null,updatedAt:serverTimestamp()});
        }
      });
      stateChanged=true;
    }).catch(async(error)=>{
      if(error.code==="allocation-state-changed"){
        if(retry<3)return finishSession(sessionId,nextStatus,retry+1);
        throw new Error("PC allocations kept changing. Refresh the session and try again.");
      }
      throw error;
    });
    return stateChanged;
  }

  async function reconcileExpiredSessions(rows) {
    await Promise.all(rows.map(async(row)=>{
      const endMillis=timestampMillis(row.endAt||row.expiresAt);
      const startMillis=timestampMillis(row.startAt);
      if(row.status==="scheduled"&&endMillis&&endMillis<=Date.now()){
        await finishSession(row.id,"completed");
        row.status="completed";
      }else if(row.status==="scheduled"&&startMillis&&startMillis<=Date.now()&&endMillis>Date.now()){
        const activated=await activateScheduledSession(row.id);
        if(activated)row.status="active";
      }else if(row.status==="active"&&endMillis&&endMillis<=Date.now()){
        await finishSession(row.id,"completed");
        row.status="completed";
      }
    }));
  }

  async function loadFacultyOverview() {
    try{
      if(assignments.error)throw assignments.error;
      const sessions=await getAssignedSessions();
      await reconcileExpiredSessions(sessions);
      const batchIds=assignments.batchIds;
      const students=await getStudentsForBatches(batchIds);
      const today=kolkataToday();
      const todaySessions=sessions.filter(r=>{
        if(r.sessionDate)return r.sessionDate===today;
        const start=timestampMillis(r.startAt||r.createdAt);
        if(!start)return false;
        return new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(start))===today;
      });
      const [attendanceRows,marksRows]=await Promise.all([
        getSessionsRecords("attendance",sessions,true),
        getSessionsRecords("observation_marks",sessions)
      ]);
      const markedIds=new Set(marksRows.map(row=>row.id));
      const eligibleSessionStudentPairs=[];
      for(const sessionRow of sessions){
        if(sessionRow.status==="completed"||sessionRow.status==="active"){
          students.filter(student=>student.batchId===sessionRow.batchId).forEach(student=>eligibleSessionStudentPairs.push(`${sessionRow.id}_${student.id}`));
        }
      }
      const pendingMarks=eligibleSessionStudentPairs.filter(id=>!markedIds.has(id)).length;
      const present=attendanceRows.filter(r=>r.status==="present").length;
      document.getElementById("facultyStats").innerHTML=
        statCard("Assigned Students",String(students.length),"graduation-cap","Snapshot")+
        statCard("Assigned Batches",String(batchIds.length),"layers","Assigned")+
        statCard("Today's Sessions",String(todaySessions.length),"calendar-check","Today")+
        statCard("Pending Marks",String(pendingMarks),"badge-check","Eligible");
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
    }catch(error){
      document.getElementById("facultyStats").innerHTML=`<div class="stat-card"><strong>!</strong><span>${escapeHtml(error.message)}</span></div>`;
      document.getElementById("todaySessions").innerHTML=`<strong>Unable to load sessions</strong><span>${escapeHtml(error.message)}</span>`;
      document.getElementById("attendanceSummary").innerHTML=`<strong>Unable to load attendance</strong><span>${escapeHtml(error.message)}</span>`;
    }
  }

  function sessionsView() {
    document.getElementById("mainContent").innerHTML=`<div class="page-heading"><div><h1>Lab Sessions</h1><p>Create sessions and generate short-lived QR attendance.</p></div><button class="primary-action" id="newSession">${icon("plus")}<span>New session</span></button></div><div class="data-panel"><div class="table-toolbar"><div class="search-control">${icon("search")}<input id="sessionSearch" aria-label="Search lab sessions" placeholder="Search sessions..."></div></div><div id="sessionData" class="empty-state">Loading sessions...</div></div>`;
    document.getElementById("newSession").addEventListener("click",newSessionModal);
    loadSessions();
  }

  async function loadSessions() {
    const target=document.getElementById("sessionData");
    try{
      if(assignments.error)throw assignments.error;
      const rows=await getAssignedSessions();
      if(!rows.length){target.innerHTML=`${icon("calendar-x")}<strong>No lab sessions</strong><span>${assignments.batchIds.length&&assignments.labIds.length?"Create the first session for an assigned batch.":"Ask an administrator to assign batches and laboratories to your account."}</span>`;return}
      await reconcileExpiredSessions(rows);
      target.className="table-responsive";
      target.innerHTML=`<table class="data-table"><thead><tr><th>Session</th><th>Session code</th><th>Batch / Lab</th><th>Date / Time</th><th>Status</th><th>Actions</th></tr></thead><tbody>${rows.map(r=>{
        const normalized=String(r.status||"scheduled").toLowerCase();
        const statusClass=normalized==="active"?"status-active":normalized==="completed"?"status-completed":normalized==="cancelled"?"status-cancelled":"status-scheduled";
        const start=timestampMillis(r.startAt)?new Date(timestampMillis(r.startAt)).toLocaleTimeString("en-IN",{timeZone:"Asia/Kolkata",hour:"2-digit",minute:"2-digit"}):"—";
        const end=timestampMillis(r.endAt)?new Date(timestampMillis(r.endAt)).toLocaleTimeString("en-IN",{timeZone:"Asia/Kolkata",hour:"2-digit",minute:"2-digit"}):"—";
        return `<tr><td><strong>${escapeHtml(r.subject||r.title||"Lab Session")}</strong></td><td><code>${escapeHtml(r.sessionCode||"—")}</code></td><td>${escapeHtml(r.batchName||r.batchId||"—")} / ${escapeHtml(r.labName||r.labId||"—")}</td><td>${escapeHtml(r.sessionDate||formatDate(r.createdAt))}<br><small>${start}–${end}</small></td><td><span class="status-pill ${statusClass}">${escapeHtml(normalized)}</span></td><td><div class="table-actions">${normalized==="scheduled"?`<button class="module-tab edit-session" data-id="${r.id}" title="Edit scheduled session">${icon("pencil")}<span>Edit</span></button>`:""}${normalized==="active"?`<button class="module-tab qr-row" data-id="${r.id}" title="Open session QR">${icon("qr-code")}<span>QR</span></button><button class="module-tab danger-row" data-id="${r.id}" title="End this lab session">${icon("circle-stop")}<span>End</span></button>`:""}${["active","scheduled"].includes(normalized)?`<button class="module-tab cancel-row" data-id="${r.id}" title="Cancel this lab session">${icon("x-circle")}<span>Cancel</span></button>`:""}<button class="module-tab copy-code" data-code="${escapeHtml(r.sessionCode||"")}" title="Copy 8-digit session code">${icon("copy")}<span>Copy</span></button></div></td></tr>`;
      }).join("")}</tbody></table>`;
      target.querySelectorAll(".edit-session").forEach(b=>b.addEventListener("click",()=>editSessionModal(b.dataset.id)));
      target.querySelectorAll(".qr-row").forEach(b=>b.addEventListener("click",()=>showQr(b.dataset.id)));
      target.querySelectorAll(".danger-row").forEach(b=>b.addEventListener("click",()=>endSession(b.dataset.id)));
      target.querySelectorAll(".cancel-row").forEach(b=>b.addEventListener("click",()=>cancelSession(b.dataset.id)));
      target.querySelectorAll(".copy-code").forEach(b=>b.addEventListener("click",async()=>{if(!b.dataset.code)return;try{await navigator.clipboard.writeText(b.dataset.code);toast("Session code copied.");}catch(error){toast(error.message||"Could not copy the session code.","error")}}));
      document.getElementById("sessionSearch").addEventListener("input",event=>{
        const term=event.target.value.trim().toLowerCase();
        target.querySelectorAll("tbody tr").forEach(row=>row.style.display=row.textContent.toLowerCase().includes(term)?"":"none");
      });
    }catch(error){target.innerHTML=`<strong>Unable to load sessions</strong><span>${escapeHtml(error.message)}</span>`}
  }

  async function editSessionModal(sessionId){
    try{
      const snap=await getDoc(doc(db,"lab_sessions",sessionId));
      if(!snap.exists())throw new Error("Session not found.");
      const row=snap.data();
      if(row.facultyUid!==auth.currentUser.uid)throw new Error("This session is not assigned to you.");
      if(row.status!=="scheduled")throw new Error("Only scheduled sessions can be edited.");
      const [batchSnaps,labSnaps]=await Promise.all([
        Promise.all(assignments.batchIds.map(id=>getDoc(doc(db,"batches",id)))),
        Promise.all(assignments.labIds.map(id=>getDoc(doc(db,"labs",id))))
      ]);
      const sessionDate=row.sessionDate||new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(timestampMillis(row.startAt)?new Date(timestampMillis(row.startAt)):new Date());
      const startTime=timestampMillis(row.startAt)?new Date(timestampMillis(row.startAt)).toLocaleTimeString("en-GB",{timeZone:"Asia/Kolkata",hour:"2-digit",minute:"2-digit",hour12:false}):"09:00";
      const endTime=timestampMillis(row.endAt)?new Date(timestampMillis(row.endAt)).toLocaleTimeString("en-GB",{timeZone:"Asia/Kolkata",hour:"2-digit",minute:"2-digit",hour12:false}):"10:30";
      openModal("Edit Scheduled Session",`
        <div class="full"><label for="editSubject">Session title / subject</label><input id="editSubject" required maxlength="120" value="${escapeHtml(row.subject||row.title||"")}"></div>
        <div><label for="editBatch">Batch</label><select id="editBatch" required>${batchSnaps.filter(s=>s.exists()).map(s=>`<option value="${escapeHtml(s.id)}" ${s.id===row.batchId?"selected":""}>${escapeHtml(s.data().name||s.id)}</option>`).join("")}</select></div>
        <div><label for="editLab">Laboratory</label><select id="editLab" required>${labSnaps.filter(s=>s.exists()).map(s=>`<option value="${escapeHtml(s.id)}" ${s.id===row.labId?"selected":""}>${escapeHtml(s.data().name||s.data().labNumber||s.id)}</option>`).join("")}</select></div>
        <div><label for="editSessionDate">Session date</label><input id="editSessionDate" type="date" required value="${escapeHtml(sessionDate)}"></div>
        <div><label for="editStartTime">Start time (Asia/Kolkata)</label><input id="editStartTime" type="time" required value="${escapeHtml(startTime)}"></div>
        <div><label for="editEndTime">End time (Asia/Kolkata)</label><input id="editEndTime" type="time" required value="${escapeHtml(endTime)}"></div>`,async()=>{
          const subject=document.getElementById("editSubject").value.trim();
          const batchId=document.getElementById("editBatch").value.trim();
          const labId=document.getElementById("editLab").value.trim();
          const sessionDate=document.getElementById("editSessionDate").value;
          const startTime=document.getElementById("editStartTime").value;
          const endTime=document.getElementById("editEndTime").value;
          if(!subject||!batchId||!labId||!sessionDate||!startTime||!endTime)throw new Error("All session fields are required.");
          const startAt=kolkataDate(sessionDate,startTime);
          const endAt=kolkataDate(sessionDate,endTime);
          if(startAt.toMillis()<=Date.now())throw new Error("Scheduled sessions must start in the future.");
          if(endAt.toMillis()<=startAt.toMillis())throw new Error("End time must be after start time.");
          if(endAt.toMillis()-startAt.toMillis()<5*60000)throw new Error("A lab session must be at least five minutes long.");
          const batchName=document.getElementById("editBatch").selectedOptions[0]?.textContent||batchId;
          const labName=document.getElementById("editLab").selectedOptions[0]?.textContent||labId;
          await runTransaction(db,async(tx)=>{
            const ref=doc(db,"lab_sessions",sessionId);
            const live=await tx.get(ref);
            if(!live.exists())throw new Error("Session not found.");
            const current=live.data();
            if(current.facultyUid!==auth.currentUser.uid||current.status!=="scheduled")throw new Error("This session cannot be edited.");
            tx.update(ref,{
              subject,batchId,labId,batchName,labName,sessionDate,startAt,endAt,
              expiresAt:endAt,duration:Math.round((endAt.toMillis()-startAt.toMillis())/60000),
              status:"scheduled",qrNonce:null,updatedAt:serverTimestamp()
            });
          });
          toast("Scheduled session updated.");
          await loadSessions();
        });
    }catch(error){toast(error.message||"Could not open the session editor.","error")}
  }

  function newSessionModal(){
    if(assignments.error){toast(assignments.error.message,"error");return}
    if(!assignments.batchIds.length||!assignments.labIds.length){toast("An administrator must assign at least one batch and laboratory before you can create a session.","error");return}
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
      if(endAt.toMillis()-startAt.toMillis()<5*60000)throw new Error("A lab session must be at least five minutes long.");
      const now=Date.now();
      const status=startAt.toMillis()>now?"scheduled":"active";
      const token=status==="active"?createQrToken():null;
      const tokenHash=token?await hashQrToken(token):null;
      const expiresAt=status==="active"
        ?Timestamp.fromDate(new Date(Math.min(Date.now()+10*60000,endAt.toMillis())))
        :endAt;

      const sessionRef=doc(collection(db,"lab_sessions"));
      const secretRef=doc(db,"session_secrets",sessionRef.id);
      let sessionCode="";
      await runTransaction(db,async(tx)=>{
        for(let attempt=0;attempt<12;attempt++){
          const code=createSessionCode();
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
          sessionDate,startAt,endAt,expiresAt,duration:Math.round((endAt.toMillis()-startAt.toMillis())/60000),
          qrNonce:null,activeAllocationCount:0,
          createdAt:serverTimestamp(),updatedAt:serverTimestamp()
        });
        if(tokenHash)tx.set(secretRef,{sessionId:sessionRef.id,facultyUid:auth.currentUser.uid,tokenHash,expiresAt,updatedAt:serverTimestamp()});
      });
      if(token)await showQr(sessionRef.id,token);
      await overview();
      toast(`Lab session ${status==="scheduled"?"scheduled":"started"} with code ${sessionCode}.`);
    });
    Promise.all([
      Promise.all(assignments.batchIds.map(id=>getDoc(doc(db,"batches",id)))),
      Promise.all(assignments.labIds.map(id=>getDoc(doc(db,"labs",id))))
    ]).then(([batches,labs])=>{
      const batchSelect=document.getElementById("batchId");
      const labSelect=document.getElementById("labId");
      if(batchSelect)batchSelect.innerHTML=`<option value="">Select batch</option>${batches.filter(snap=>snap.exists()).map(d=>`<option value="${escapeHtml(d.id)}">${escapeHtml(d.data().name||d.id)}</option>`).join("")}`;
      if(labSelect)labSelect.innerHTML=`<option value="">Select laboratory</option>${labs.filter(snap=>snap.exists()).map(d=>`<option value="${escapeHtml(d.id)}">${escapeHtml(d.data().name||d.data().labNumber||d.id)}</option>`).join("")}`;
    }).catch(error=>toast(error.message||"Could not load batches and laboratories.","error"));
  }

  async function endSession(sessionId){
    try{
      const snap=await getDoc(doc(db,"lab_sessions",sessionId));
      if(!snap.exists())throw new Error("Session not found.");
      const session=snap.data();
      if(session.facultyUid!==auth.currentUser.uid)throw new Error("This session is not assigned to you.");
      if(session.status!=="active")throw new Error("Only active sessions can be ended.");
      const confirmed=await confirmAction(
        `End ${session.subject||"Lab Session"} for batch ${session.batchId}?\n\nAre you sure you want to end this lab session?`,
        {title:"End lab session",confirmLabel:"End session",cancelLabel:"Keep active",destructive:true}
      );
      if(!confirmed)return;
      await finishSession(sessionId,"completed");
      toast("Lab session ended successfully.");
      await loadSessions();
      await overview();
    }catch(error){
      toast(error.message||"The lab session could not be ended.","error");
    }
  }

  async function cancelSession(sessionId){
    try{
      const snap=await getDoc(doc(db,"lab_sessions",sessionId));
      if(!snap.exists())throw new Error("Session not found.");
      const row=snap.data();
      if(row.facultyUid!==auth.currentUser.uid)throw new Error("This session is not assigned to you.");
      const confirmed=await confirmAction(
        `Cancel ${row.subject||"Lab Session"} for batch ${row.batchId}?`,
        {title:"Cancel lab session",confirmLabel:"Cancel session",cancelLabel:"Keep session",destructive:true}
      );
      if(!confirmed)return;
      await finishSession(sessionId,"cancelled");
      toast("Lab session cancelled and active PC allocations released.");
      await loadSessions();
      await overview();
    }catch(error){toast(error.message||"The lab session could not be cancelled.","error")}
  }

  async function showQr(sessionId,initialToken=null){
    const sessionRef=doc(db,"lab_sessions",sessionId);
    const sessionSnap=await getDoc(sessionRef);
    if(!sessionSnap.exists())throw new Error("Session not found.");
    const session=sessionSnap.data();
    if(session.facultyUid!==auth.currentUser.uid)throw new Error("This session is not assigned to you.");
    if(session.status==="completed")throw new Error("This lab session has ended.");
    if(session.status==="cancelled")throw new Error("This lab session was cancelled.");
    if(session.status==="scheduled")throw new Error("This lab session has not started yet.");
    const endMillis=timestampMillis(session.endAt);
    if(endMillis<=Date.now())throw new Error("This lab session has expired.");
    let qrUrl=`${location.origin}${location.pathname.replace(/[^/]*$/,"")}checkin.html?sessionId=${encodeURIComponent(sessionId)}`;
    let token=initialToken;
    if(!token){
      token=createQrToken();
      const tokenHash=await hashQrToken(token);
      await runTransaction(db,async(tx)=>{
        const liveSnap=await tx.get(sessionRef);
        if(!liveSnap.exists())throw new Error("Session not found.");
        const live=liveSnap.data();
        if(live.facultyUid!==auth.currentUser.uid)throw new Error("This session is not assigned to you.");
        if(live.status!=="active")throw new Error("This lab session is closed.");
        const liveEnd=live.endAt?timestampMillis(live.endAt):(live.expiresAt?timestampMillis(live.expiresAt):0);
        if(liveEnd&&liveEnd<=Date.now())throw new Error("This lab session has ended.");
        const refreshExpiry=Timestamp.fromDate(new Date(Math.min(Date.now()+10*60000,liveEnd)));
        tx.update(sessionRef,{
          qrNonce:null,expiresAt:refreshExpiry,updatedAt:serverTimestamp()
        });
        tx.set(doc(db,"session_secrets",sessionId),{
          sessionId,facultyUid:auth.currentUser.uid,tokenHash,expiresAt:refreshExpiry,updatedAt:serverTimestamp()
        });
      });
    }
    qrUrl+=`#token=${encodeURIComponent(token)}`;
    const closeQrModal=openModal("Session QR Attendance",`
      <div class="full"><div class="session-code-banner"><span>Session code</span><strong>${escapeHtml(session.sessionCode||"Not assigned")}</strong><button class="module-tab" id="copySessionCode" type="button">${icon("copy")}<span>Copy</span></button></div></div>
      <div class="full" style="text-align:center"><div id="qrCode" style="display:grid;place-items:center;min-height:220px"></div><p style="font-size:12px;color:#64748B;word-break:break-all">${escapeHtml(qrUrl)}</p><p class="text-muted">QR tokens expire within ten minutes or at session end. A QR code does not prove physical presence.</p></div>
      <div class="full"><button class="primary-action" id="refreshQr">${icon("refresh-cw")}<span>Refresh QR</span></button></div>`,async()=>{});
    document.getElementById("saveModal").querySelector("span").textContent="Done";
    const drawQr=()=>{
      const target=document.getElementById("qrCode");
      if(target&&window.QRCode)new QRCode(target,{text:qrUrl,width:220,height:220});
    };
    if(window.QRCode)drawQr();
    else {
      document.getElementById("qrCode").innerHTML=`<div class="empty-state"><strong>QRCode library not loaded</strong><span>Use the secure check-in link below.</span></div>`;
      const script=document.createElement("script");script.src="https://cdn.jsdelivr.net/npm/qrcodejs@1.0.0/qrcode.min.js";script.onload=drawQr;script.onerror=()=>toast("The QR image library could not be loaded.","error");document.head.appendChild(script);
    }
    document.getElementById("refreshQr").addEventListener("click",()=>{
      closeQrModal();
      showQr(sessionId).catch(error=>toast(error.message||"Could not refresh QR.","error"));
    });
    document.getElementById("copySessionCode")?.addEventListener("click",async()=>{
      try{
        if(session.sessionCode)await navigator.clipboard.writeText(session.sessionCode);
        toast("Session code copied.");
      }catch(error){toast(error.message||"Could not copy the session code.","error")}
    });
  }

  async function attendanceView(){
    document.getElementById("mainContent").innerHTML=`<div class="page-heading"><div><h1>Attendance</h1><p>Take manual attendance or correct a status with a mandatory audit reason.</p></div><div class="d-flex gap-2"><button class="primary-action" id="manualAttendance">${icon("clipboard-plus")}<span>Manual entry</span></button><button class="primary-action" id="exportAttendance">${icon("download")}<span>Export CSV</span></button></div></div><div class="data-panel"><div class="table-toolbar"><div class="search-control">${icon("search")}<input id="attendanceSearch" aria-label="Search attendance by session or student" placeholder="Search session or student..."></div></div><div id="attendanceData" class="empty-state">Loading attendance...</div></div>`;
    document.getElementById("manualAttendance").addEventListener("click",manualAttendanceModal);
    document.getElementById("exportAttendance").addEventListener("click",async()=>{
      try{
        const rows=await loadAttendanceReportRows(db,auth.currentUser.uid);
        exportAttendance(rows);
      }catch(error){toast(error.message||"Could not export attendance.","error");}
    });
    try{
      const sessions=await getAssignedSessions();
      const rows=await getSessionsRecords("attendance",sessions,true);
      const target=document.getElementById("attendanceData");
      if(!rows.length){target.innerHTML=`${icon("clipboard-x")}<strong>No attendance records</strong>`;return}
      const students=await getStudentsForBatches();
      const studentMap=new Map(students.map(student=>[student.id,student]));
      const sessionMap=new Map(sessions.map(session=>[session.id,session]));
      target.className="table-responsive";target.innerHTML=`<table class="data-table"><thead><tr><th>Student</th><th>Roll number</th><th>Session</th><th>Session code</th><th>Date / time</th><th>Status</th><th>Actions</th></tr></thead><tbody>${rows.map(r=>{
        const student=studentMap.get(r.studentUid)||{};
        const session=sessionMap.get(r.sessionId)||{};
        const studentName=r.studentName&&r.studentName!=="Student"?r.studentName:(student.name||"Student profile unavailable");
        const roll=r.studentId||student.studentId||"—";
        const recorded=r.recordedAt?.toDate?r.recordedAt.toDate().toLocaleString("en-IN",{timeZone:"Asia/Kolkata"}):"—";
        return `<tr><td><strong>${escapeHtml(studentName)}</strong></td><td>${escapeHtml(roll)}</td><td>${escapeHtml(session.subject||session.title||"Lab Session")}</td><td><code>${escapeHtml(session.sessionCode||"—")}</code></td><td>${escapeHtml(recorded)}</td><td><span class="status-pill ${r.status==="present"?"status-present":"status-absent"}">${escapeHtml(r.status||"absent")}</span></td><td><button class="module-tab override" data-id="${escapeHtml(r.id)}">${icon("pencil")}<span>Override</span></button></td></tr>`;
      }).join("")}</tbody></table>`;
      target.querySelectorAll(".override").forEach(b=>b.addEventListener("click",()=>overrideAttendance(b.dataset.id)));
      document.getElementById("attendanceSearch").addEventListener("input",event=>{
        const term=event.target.value.trim().toLowerCase();
        target.querySelectorAll("tbody tr").forEach(row=>row.style.display=row.textContent.toLowerCase().includes(term)?"":"none");
      });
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
    Promise.all([getAssignedSessions(),getStudentsForBatches()]).then(async([sessionRows,students])=>{
      const sessionSelect=document.getElementById("manualSession");
      const studentSelect=document.getElementById("manualStudent");
      await reconcileExpiredSessions(sessionRows);
      const sessions=sessionRows.filter(r=>r.status==="active"&&timestampMillis(r.startAt)<=Date.now()&&timestampMillis(r.endAt)>Date.now());
      if(sessionSelect)sessionSelect.innerHTML=`<option value="">Select active session</option>${sessions.map(r=>`<option value="${escapeHtml(r.id)}">${escapeHtml(r.subject||"Lab Session")} — ${escapeHtml(r.sessionCode||r.id)}</option>`).join("")}`;
      if(sessionSelect&&studentSelect){
        sessionSelect.addEventListener("change",()=>{
          const session=sessions.find(r=>r.id===sessionSelect.value);
          const eligible=session?students.filter(s=>s.batchId===session.batchId):[];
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
        const previous=snap.data();
        const updatedStatus=document.getElementById("newStatus").value;
        if(updatedStatus===previous.status)throw new Error("Choose a status different from the current status.");
        const auditRef=doc(collection(db,"attendance_audit_logs"));
        tx.update(ref,{
          status:updatedStatus,updatedAt:serverTimestamp(),overriddenBy:auth.currentUser.uid,
          correctionReason:reason,lastAuditId:auditRef.id
        });
        tx.set(auditRef,{
          attendanceId:id,sessionId:previous.sessionId,studentUid:previous.studentUid,
          facultyUid:previous.facultyUid,previousStatus:previous.status,updatedStatus,
          reason,actorUid:auth.currentUser.uid,actorRole:"faculty",timestamp:serverTimestamp()
        });
      });
      toast("Attendance corrected and audited.");
      await attendanceView();
    });
  }

  async function initializeAllocationCounter(sessionId){
    const allocations=await getDocs(query(collection(db,"pc_allocations"),where("facultyUid","==",auth.currentUser.uid),where("sessionId","==",sessionId)));
    if(allocations.docs.some(item=>item.data().status==="occupied"))throw new Error("This legacy session has active allocations but no allocation counter. Complete it to release the existing records before allocating new PCs.");
    await runTransaction(db,async(tx)=>{
      const ref=doc(db,"lab_sessions",sessionId);
      const snap=await tx.get(ref);
      if(!snap.exists())throw new Error("Session not found.");
      const row=snap.data();
      if(row.facultyUid!==auth.currentUser.uid||row.status!=="active")throw new Error("Only your active sessions can receive PC allocations.");
      if(!Object.prototype.hasOwnProperty.call(row,"activeAllocationCount")){
        tx.update(ref,{activeAllocationCount:0,updatedAt:serverTimestamp()});
      }
    });
  }

  async function allocationModal(){
    try{
      const sessions=await getAssignedSessions();
      await reconcileExpiredSessions(sessions);
      const activeSessions=sessions.filter(row=>row.status==="active"&&timestampMillis(row.startAt)<=Date.now()&&timestampMillis(row.endAt)>Date.now());
      if(!activeSessions.length){toast("PCs can only be allocated during an active assigned session.","warning");return}
      const [pcs,students]=await Promise.all([getAssignedPcs(),getStudentsForBatches()]);
      openModal("Allocate PC",`<div class="full"><label for="sessionId">Active session</label><select id="sessionId" required><option value="">Select active session</option>${activeSessions.map(row=>`<option value="${escapeHtml(row.id)}">${escapeHtml(row.subject||"Lab Session")} — ${escapeHtml(row.sessionCode||row.id)}</option>`).join("")}</select></div><div><label for="pcId">Available PC</label><select id="pcId" required><option value="">Select a session first</option></select></div><div><label for="studentUid">Student</label><select id="studentUid" required><option value="">Select a session first</option></select></div>`,async()=>{
        const pcId=document.getElementById("pcId").value.trim();
        const studentUid=document.getElementById("studentUid").value.trim();
        const sessionId=document.getElementById("sessionId").value.trim();
        if(!pcId||!studentUid||!sessionId)throw new Error("PC, student and session are required.");
        if(pcId===studentUid)throw new Error("This PC and student identifier cannot be used together.");
        await initializeAllocationCounter(sessionId);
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
          const liveSession=sessionSnap.data();
          if(liveSession.status!=="active"||timestampMillis(liveSession.startAt)>Date.now()||timestampMillis(liveSession.endAt)<=Date.now())throw new Error("PC allocation is only allowed during an active session.");
          if(!Number.isInteger(liveSession.activeAllocationCount))throw new Error("Session allocation state is not initialized. Refresh and retry.");
          if(!pcSnap.exists())throw new Error("PC not found.");
          if(!studentSnap.exists())throw new Error("Student not found.");
          const pc=pcSnap.data(),student=studentSnap.data();
          if(pc.labId!==liveSession.labId)throw new Error("This PC is not in the session laboratory.");
          if(student.batchId!==liveSession.batchId||student.active===false)throw new Error("Student is not active in this session batch.");
          if(pc.status!=="available"||pc.currentSessionId||pc.currentStudentUid)throw new Error("This physical PC is already allocated or unavailable.");
          if(allocationSnap.exists()||studentPcSnap.exists())throw new Error("This PC or student already has allocation history for this session.");
          tx.set(allocationRef,{pcId,studentUid,sessionId,facultyUid:auth.currentUser.uid,status:"occupied",allocatedAt:serverTimestamp()});
          tx.set(studentPcRef,{pcId,studentUid,sessionId,facultyUid:auth.currentUser.uid,status:"occupied",allocatedAt:serverTimestamp()});
          tx.update(pcRef,{status:"occupied",currentSessionId:sessionId,currentStudentUid:studentUid,updatedAt:serverTimestamp()});
          tx.update(sessionRef,{activeAllocationCount:liveSession.activeAllocationCount+1,updatedAt:serverTimestamp()});
        });
        toast("PC allocated.");
        await pcView();
      });
      const sessionSelect=document.getElementById("sessionId");
      const pcSelect=document.getElementById("pcId");
      const studentSelect=document.getElementById("studentUid");
      sessionSelect.addEventListener("change",()=>{
        const selected=activeSessions.find(row=>row.id===sessionSelect.value);
        const availablePcs=selected?pcs.filter(pc=>pc.labId===selected.labId&&pc.status==="available"&&!pc.currentSessionId):[];
        const eligible=selected?students.filter(student=>student.batchId===selected.batchId):[];
        pcSelect.innerHTML=`<option value="">Select available PC</option>${availablePcs.map(pc=>`<option value="${escapeHtml(pc.id)}">${escapeHtml(pc.pcNumber||pc.name||"Unnumbered PC")}</option>`).join("")}`;
        studentSelect.innerHTML=`<option value="">Select student</option>${eligible.map(student=>`<option value="${escapeHtml(student.id)}">${escapeHtml(student.name||"Student")} — ${escapeHtml(student.studentId||student.id)}</option>`).join("")}`;
      });
    }catch(error){toast(error.message||"Could not load PC allocation selections.","error")}
  }

  async function pcView(){
    document.getElementById("mainContent").innerHTML=`<div class="page-heading"><div><h1>PC Allocation</h1><p>Manage session-wise student and laboratory PC assignments.</p></div><button class="primary-action" id="allocatePc">${icon("plus")}<span>Allocate PC</span></button></div><div class="panel"><div class="panel-header"><h2>Laboratory status</h2></div><div id="pcGrid" class="pc-grid"><div class="empty-state">Loading PCs...</div></div></div>`;
    document.getElementById("allocatePc").addEventListener("click",allocationModal);
    try{
      if(assignments.error)throw assignments.error;
      const [pcs,sessions]=await Promise.all([getAssignedPcs(),getAssignedSessions()]);
      await reconcileExpiredSessions(sessions);
      const allocations=await getSessionsRecords("pc_allocations",sessions);
      const students=await getStudentsForBatches();
      const studentMap=new Map(students.map(student=>[student.id,student]));
      const sessionMap=new Map(sessions.map(session=>[session.id,session]));
      const occupiedByPc=new Map();
      allocations.filter(row=>row.status==="occupied").forEach(row=>occupiedByPc.set(row.pcId,row));
      const target=document.getElementById("pcGrid");
      if(!pcs.length){target.innerHTML=`<div class="empty-state"><strong>No PCs configured for your assigned laboratories</strong><span>Ask an administrator to configure laboratory PCs.</span></div>`;return}
      target.innerHTML=pcs.map(row=>{
        const allocation=occupiedByPc.get(row.id);
        const student=allocation?studentMap.get(allocation.studentUid):null;
        const session=allocation?sessionMap.get(allocation.sessionId):null;
        const status=allocation||row.status==="occupied"?"occupied":row.status==="maintenance"?"maintenance":"available";
        const pcName=row.pcNumber||row.name||"Unnumbered PC";
        const statusDescription=status==="occupied"?(allocation?"Occupied":"Occupied outside your assigned sessions"):status;
        return`<div class="pc-card ${status}">${icon(status==="available"?"monitor-check":status==="maintenance"?"wrench":"monitor")}<strong>${escapeHtml(pcName)}</strong><div>${escapeHtml(statusDescription)}</div>${student?`<small>${escapeHtml(student.name||"Student")}<br>${escapeHtml(student.studentId||student.id)}</small>`:""}${session?`<small>${escapeHtml(session.subject||"Lab Session")} · ${escapeHtml(session.sessionCode||session.id)}</small>`:""}</div>`;
      }).join("");
    }catch(error){document.getElementById("pcGrid").innerHTML=`<div class="empty-state"><strong>Unable to load PC allocations</strong><span>${escapeHtml(error.message)}</span></div>`}
  }

  function marksView(){
    document.getElementById("mainContent").innerHTML=`<div class="page-heading"><div><h1>Observation Marks</h1><p>Enter the 20-mark assessment for each student and session.</p></div><button class="primary-action" id="exportMarks">${icon("download")}<span>Export CSV</span></button></div><div class="data-panel"><div class="table-toolbar"><div class="search-control">${icon("search")}<input id="marksSearch" aria-label="Search marks by student or session" placeholder="Search student or session..."></div></div><div id="marksData" class="empty-state">Loading saved marks...</div><div class="p-3"><button class="primary-action" id="addMarks">${icon("plus")}<span>Enter marks</span></button></div></div>`;
    document.getElementById("exportMarks").addEventListener("click",async()=>{
      try{
        const rows=await loadMarksReportRows(db,auth.currentUser.uid);
        exportMarks(rows);
      }catch(error){toast(error.message||"Could not export marks.","error");}
    });
    document.getElementById("addMarks").addEventListener("click",()=>openMarksModal());
    loadSavedMarks();
  }

  async function loadSavedMarks() {
    const target=document.getElementById("marksData");
    try{
      const sessions=await getAssignedSessions();
      const [marksRows,studentRows]=await Promise.all([
        getSessionsRecords("observation_marks",sessions),
        getStudentsForBatches()
      ]);
      if(!marksRows.length){target.innerHTML=`${icon("badge-x")}<strong>No marks saved</strong><span>Enter the first observation assessment.</span>`;return;}
      const students=new Map(studentRows.map(row=>[row.id,row]));
      const sessionMap=new Map(sessions.map(row=>[row.id,row]));
      target.className="table-responsive";
      target.innerHTML=`<table class="data-table"><thead><tr><th>Student</th><th>Roll number</th><th>Session</th><th>Code</th><th>Preparation</th><th>Execution</th><th>Code</th><th>Record</th><th>Viva</th><th>Total</th></tr></thead><tbody>${marksRows.map(r=>{
        const student=students.get(r.studentUid)||{};
        const session=sessionMap.get(r.sessionId)||{};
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
    if(assignments.error){toast(assignments.error.message,"error");return}
    openModal("Observation Marks",`<div><label>Session</label><select id="marksSession"><option value="">Loading sessions...</option></select></div><div><label>Student</label><select id="studentUid"><option value="">Select a session first</option></select></div><div><label>Lab preparation (4)</label><input id="prep" type="number" min="0" max="4" required></div><div><label>Execution (6)</label><input id="execution" type="number" min="0" max="6" required></div><div><label>Code / Experiment (5)</label><input id="code" type="number" min="0" max="5" required></div><div><label>Record (3)</label><input id="record" type="number" min="0" max="3" required></div><div><label>Viva (2)</label><input id="viva" type="number" min="0" max="2" required></div>`,async()=>{
      const fields={labPreparation:"prep",practicalExecution:"execution",code:"code",record:"record",viva:"viva"};
      for(const fieldId of Object.values(fields))if(!document.getElementById(fieldId).value.trim())throw new Error("Every marks field is required; enter zero explicitly where applicable.");
      const values=Object.fromEntries(Object.entries(fields).map(([key,fieldId])=>[key,Number(document.getElementById(fieldId).value)]));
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
          const historyRef=doc(collection(db,"observation_mark_history"));
          const updatedPayload={...payload,historyId:historyRef.id};
          tx.set(historyRef,{
            marksId:marksRef.id,previousMarks:marksSnap.data(),updatedMarks:updatedPayload,
            facultyUid:auth.currentUser.uid,timestamp:serverTimestamp()
          });
          tx.update(marksRef,updatedPayload);
        }else{
          tx.set(marksRef,{...payload,createdAt:serverTimestamp()});
        }
      });
      toast(`Marks saved. Total: ${total}/20`);
      marksView();
    });
    Promise.all([getAssignedSessions(),getStudentsForBatches()]).then(async([sessionRows,students])=>{
      const sessionSelect=document.getElementById("marksSession");
      const studentSelect=document.getElementById("studentUid");
      await reconcileExpiredSessions(sessionRows);
      const sessions=sessionRows.filter(r=>["active","completed"].includes(r.status));
      if(sessionSelect)sessionSelect.innerHTML=`<option value="">Select session</option>${sessions.map(r=>`<option value="${escapeHtml(r.id)}">${escapeHtml(r.subject||"Lab Session")} — ${escapeHtml(r.sessionCode||r.id)}</option>`).join("")}`;
      if(sessionSelect&&studentSelect){
        sessionSelect.addEventListener("change",()=>{
          const session=sessions.find(r=>r.id===sessionSelect.value);
          const eligible=session?students.filter(s=>s.batchId===session.batchId):[];
          studentSelect.innerHTML=`<option value="">Select student</option>${eligible.map(s=>`<option value="${escapeHtml(s.id)}">${escapeHtml(s.name||"Student")} — ${escapeHtml(s.studentId||s.id)}</option>`).join("")}`;
        });
      }
    }).catch(error=>toast(error.message||"Could not load marks selections.","error"));
  }

  function reportsView(){
    document.getElementById("mainContent").innerHTML=`<div class="page-heading"><div><h1>Authorized Reports</h1><p>Search and export only your assigned batch attendance and marks.</p></div></div><div class="data-panel mb-3"><div class="table-toolbar"><div class="search-control">${icon("search")}<input id="reportSearch" aria-label="Search report rows by student, batch, session, date, or status" placeholder="Search student, batch, session, date..."></div></div></div><div class="stats-grid"><div class="stat-card"><strong>Attendance</strong><span>CSV export</span><button class="primary-action mt-3" id="attExport">${icon("download")}<span>Export</span></button></div><div class="stat-card"><strong>Marks</strong><span>CSV export</span><button class="primary-action mt-3" id="markExport">${icon("download")}<span>Export</span></button></div></div>`;
    document.getElementById("attExport").addEventListener("click",async()=>{
      try{
        const rows=await loadAttendanceReportRows(db,auth.currentUser.uid);
        exportAttendance(filterReportRows(rows,document.getElementById("reportSearch").value));
      }catch(error){toast(error.message||"Could not export attendance.","error");}
    });
    document.getElementById("markExport").addEventListener("click",async()=>{
      try{
        const rows=await loadMarksReportRows(db,auth.currentUser.uid);
        exportMarks(filterReportRows(rows,document.getElementById("reportSearch").value));
      }catch(error){toast(error.message||"Could not export marks.","error");}
    });
  }

  function openModal(title,fields,onSave){
    const backdrop=document.createElement("div");
    backdrop.className="modal-backdrop-custom";
    backdrop.innerHTML=`<div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="facultyModalTitle" tabindex="-1"><h2 id="facultyModalTitle">${escapeHtml(title)}</h2><div class="form-grid">${fields}</div><div class="modal-actions"><button class="secondary-action" id="cancelModal">Cancel</button><button class="primary-action" id="saveModal"><span>Save</span></button></div></div>`;
    document.body.appendChild(backdrop);
    let stopFocusTrap;
    const closeModal=()=>{stopFocusTrap?.();backdrop.remove()};
    stopFocusTrap=trapDialogFocus(backdrop,closeModal);
    backdrop.querySelector("#cancelModal").addEventListener("click",closeModal);
    backdrop.addEventListener("click",event=>{if(event.target===backdrop)closeModal()});
    backdrop.querySelector("#saveModal").addEventListener("click",async()=>{
      const button=backdrop.querySelector("#saveModal");
      button.disabled=true;
      try{await onSave();closeModal()}catch(error){toast(error.message||"The action could not be completed.","error");button.disabled=false}
    });
    return closeModal;
  }
}
start();
