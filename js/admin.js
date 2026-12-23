import { requireRole } from "./guards.js";
import { renderShell, statCard } from "./dashboard.js";
import { escapeHtml, icon, toast, confirmAction, filterReportRows, formatDate, trapDialogFocus } from "./utils.js";
import { exportAttendance, exportMarks, loadAttendanceReportRows, loadMarksReportRows } from "./reports.js";
import { collection, getCountFromServer, getDocs, addDoc, updateDoc, doc, serverTimestamp, query, orderBy, limit, writeBatch, Timestamp, where } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

async function count(db, name) {
  try { return (await getCountFromServer(collection(db, name))).data().count; } catch (error) { console.error(`Unable to count ${name}.`, error); return null; }
}

async function start() {
  let session;
  try { session = await requireRole("admin"); } catch { return; }
  const { profile, db, auth } = session;
  const sections = [
    { id:"overview", label:"Dashboard", icon:"layout-dashboard", render: overview },
    { id:"students", label:"Students", icon:"graduation-cap", render: () => collectionView("students","Student") },
    { id:"faculty", label:"Faculty", icon:"users", render: () => collectionView("faculty","Faculty") },
    { id:"batches", label:"Batches", icon:"layers", render: () => collectionView("batches","Batch") },
    { id:"labs", label:"Laboratories", icon:"flask-conical", render: () => collectionView("labs","Laboratory") },
    { id:"pcs", label:"PC Management", icon:"monitor", render: () => collectionView("lab_pcs","PC") },
    { id:"sessions", label:"Lab Sessions", icon:"calendar-clock", render: () => collectionView("lab_sessions","Lab Session") },
    { id:"users", label:"User Management", icon:"user-cog", render: userManagement },
    { id:"reports", label:"Reports", icon:"file-down", render: reports },
    { id:"analytics", label:"Analytics", icon:"chart-no-axes-combined", render: analytics }
  ];
  renderShell("admin", profile, sections, "");
  overview();

  async function overview() {
    const today=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
    const dayStart=Timestamp.fromDate(new Date(`${today}T00:00:00+05:30`));
    const nextDay=new Date(`${today}T00:00:00+05:30`);
    nextDay.setDate(nextDay.getDate()+1);
    const dayEnd=Timestamp.fromDate(nextDay);
    let active="Unavailable", attendanceRows=null, recentRecords=[];
    const [students,faculty,batches,labs,pcs,marks] = await Promise.all([
      count(db,"students"),count(db,"faculty"),count(db,"batches"),count(db,"labs"),count(db,"lab_pcs"),
      count(db,"observation_marks")
    ]);
    try{
      const snap=await getDocs(query(collection(db,"lab_sessions"),where("status","==","active")));
      const now=Date.now();
      active=snap.docs.filter((item)=>{
        const row=item.data();
        return (row.startAt?.toMillis?.()||0)<=now&&(row.endAt?.toMillis?.()||0)>now;
      }).length;
    }catch(error){console.error("Unable to load current sessions.",error)}
    try{
      const snap=await getDocs(query(collection(db,"attendance"),where("recordedAt",">=",dayStart),where("recordedAt","<",dayEnd)));
      attendanceRows=snap.docs.map((item)=>({id:item.id,...item.data()}));
    }catch(error){console.error("Unable to load today's attendance.",error)}
    const recentQueries=[
      ["lab_sessions","createdAt","Session"],
      ["attendance","recordedAt","Attendance"],
      ["observation_marks","updatedAt","Marks"]
    ];
    const recentResults=await Promise.all(recentQueries.map(async([name,field,label])=>{
      try{
        const snap=await getDocs(query(collection(db,name),orderBy(field,"desc"),limit(5)));
        return snap.docs.map((item)=>({type:label,id:item.id,...item.data()}));
      }catch(error){console.error(`Unable to load recent ${name}.`,error);return null}
    }));
    const recentActivityAvailable=recentResults.every((result)=>result!==null);
    recentRecords=recentResults.flatMap((result)=>result||[]).sort((a,b)=>{
      const date=(value)=>value?.toMillis?.()||0;
      return date(b.createdAt||b.recordedAt||b.updatedAt)-date(a.createdAt||a.recordedAt||a.updatedAt);
    }).slice(0,5);
    const attendanceCounts={present:0,absent:0,late:0,excused:0};
    attendanceRows?.forEach((row)=>{if(Object.prototype.hasOwnProperty.call(attendanceCounts,row.status))attendanceCounts[row.status]++});
    const recentActivity=!recentActivityAvailable?`<div class="empty-state"><strong>Recent activity unavailable</strong><span>Check Firestore access and refresh to retry.</span></div>`:recentRecords.length?`<ul class="activity-list">${recentRecords.map((row)=>{
      const title=row.type==="Session"?row.subject||row.sessionCode||"Lab session":row.type==="Attendance"?`${row.studentName||row.studentId||"Student"} — ${row.status||"recorded"}`:`Marks updated for ${row.studentUid||"student"}`;
      const date=row.createdAt||row.recordedAt||row.updatedAt;
      return `<li><span class="activity-dot"></span><div><strong>${escapeHtml(title)}</strong><small>${escapeHtml(row.type)} · ${escapeHtml(formatDate(date))}</small></div></li>`;
    }).join("")}</ul>`:`<div class="empty-state"><strong>No recent activity</strong><span>Recent Firestore updates will appear here.</span></div>`;
    document.getElementById("mainContent").innerHTML = `
      <div class="page-heading"><div><h1>Welcome, ${escapeHtml(profile.displayName || "Admin")}</h1><p>Firestore snapshot for ${escapeHtml(today)} (Asia/Kolkata).</p></div><button class="primary-action" id="quickAdd">${icon("plus")}<span>Quick add</span></button></div>
      <div class="stats-grid">
        ${statCard("Total Students",students??"Unavailable","graduation-cap","Snapshot")}
        ${statCard("Total Faculty",faculty??"Unavailable","users","Snapshot")}
        ${statCard("Total Batches",batches??"Unavailable","layers","Snapshot")}
        ${statCard("Laboratories",labs??"Unavailable","flask-conical","Snapshot")}
        ${statCard("Lab PCs",pcs??"Unavailable","monitor","Snapshot")}
        ${statCard("Active Sessions",active,"radio","Now")}
        ${statCard("Today's Attendance",attendanceRows===null?"Unavailable":String(attendanceRows.length),"clipboard-check","Today")}
        ${statCard("Observation Marks",marks??"Unavailable","badge-check","Snapshot")}
      </div>
      <div class="dashboard-grid">
        <section class="panel"><div class="panel-header"><h2>Today's attendance</h2><button id="dashboardReport">View report</button></div>${attendanceRows===null?`<div class="empty-state"><strong>Attendance unavailable</strong><span>Check Firestore access and try again.</span></div>`:attendanceRows.length?`<div class="stats-grid compact-stats">${Object.entries(attendanceCounts).map(([status,value])=>statCard(status,value,"clipboard-check","Today")).join("")}</div>`:`<div class="empty-state"><strong>No attendance recorded today</strong><span>Real check-ins will appear after a session is active.</span></div>`}</section>
        <section class="panel"><div class="panel-header"><h2>Recent activity</h2><button id="dashboardSessions">View sessions</button></div>${recentActivity}</section>
      </div>`;
    document.getElementById("quickAdd").addEventListener("click", () => openQuickAdd());
    document.getElementById("dashboardReport").addEventListener("click",reports);
    document.getElementById("dashboardSessions").addEventListener("click",()=>collectionView("lab_sessions","Lab Session"));
    if (window.lucide) lucide.createIcons();
  }

  async function collectionView(collectionName, singular) {
    const main = document.getElementById("mainContent");
    const linkedUserProfiles=["students","faculty"].includes(collectionName);
    const actionId=linkedUserProfiles?"manageUsers":"addRecord";
    const actionLabel=linkedUserProfiles?"Manage Users":`Add ${singular}`;
    const actionIcon=linkedUserProfiles?"users":"plus";
    const description=linkedUserProfiles
      ?"Manage linked profiles and assignments in User Management. Firebase Auth accounts must be provisioned by a trusted administrator."
      :`Create and manage ${singular.toLowerCase()} records.`;
    main.innerHTML = `<div class="page-heading"><div><h1>${singular} Management</h1><p>${description}</p></div><button class="primary-action" id="${actionId}">${icon(actionIcon)}<span>${actionLabel}</span></button></div><div class="data-panel"><div class="table-toolbar"><div class="search-control">${icon("search")}<input id="tableSearch" aria-label="Search ${singular.toLowerCase()} records" placeholder="Search ${singular.toLowerCase()}s..."></div></div><div id="tableData" class="empty-state">Loading records...</div></div>`;
    if(linkedUserProfiles){
      document.getElementById("manageUsers").addEventListener("click",()=>document.querySelector('.nav-link-app[data-section="users"]')?.click());
    }else{
      document.getElementById("addRecord").addEventListener("click", () => openRecordModal(collectionName,singular));
    }
    await loadTable(collectionName,singular);
  }

  async function loadTable(collectionName,singular) {
    const target = document.getElementById("tableData");
    try {
      const snap = await getDocs(collection(db,collectionName));
      if (snap.empty) {
        target.className = "empty-state";
        target.innerHTML = `${icon("database")}<strong>No ${singular.toLowerCase()} records</strong><span>Add the first record to get started.</span>`;
        return;
      }
      const rows = snap.docs.map((item) => ({ id:item.id, ...item.data() }));
      target.className = "table-responsive";
      target.innerHTML = `<table class="data-table"><thead><tr><th>Name / ID</th><th>Details</th><th>Status</th><th>Actions</th></tr></thead><tbody>${rows.map((row) => `<tr><td><strong>${escapeHtml(row.name || row.displayName || row.pcNumber || row.subject || row.id)}</strong>${collectionName==="batches"?`<br><small>ID: ${escapeHtml(row.id)}</small>`:""}</td><td>${escapeHtml(row.email || row.sessionCode || row.code || row.location || row.status || "—")}</td><td><span class="status-pill ${row.active === false || row.status==="completed" || row.status==="cancelled" ? "status-inactive" : "status-active"}">${escapeHtml(row.status || (row.active === false ? "Inactive" : "Active"))}</span></td><td>${collectionName==="lab_sessions"?`<span class="text-muted">Managed by Faculty</span>`:["students","faculty"].includes(collectionName)?`<button class="module-tab manage-linked-user">${icon("users")}<span>Manage</span></button>`:`<button class="module-tab edit-row" data-id="${row.id}">${icon("pencil")}<span>Edit</span></button>${collectionName==="batches"?`<button class="module-tab copy-batch-id" data-id="${escapeHtml(row.id)}" aria-label="Copy batch ID">${icon("copy")}<span>Copy ID</span></button>`:""}`}</td></tr>`).join("")}</tbody></table>`;
      target.querySelectorAll(".edit-row").forEach((button, index) => button.addEventListener("click", () => openRecordModal(collectionName,singular,rows[index].id,rows[index])));
      target.querySelectorAll(".manage-linked-user").forEach((button) => button.addEventListener("click",()=>document.querySelector('.nav-link-app[data-section="users"]')?.click()));
      target.querySelectorAll(".copy-batch-id").forEach((button) => button.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(button.dataset.id);
          toast(`Batch ID copied: ${button.dataset.id}`);
        } catch (error) {
          toast(`Could not copy this batch ID: ${error.message}`, "error");
        }
      }));
      document.getElementById("tableSearch").addEventListener("input",(event) => {
        const term=event.target.value.toLowerCase();
        target.querySelectorAll("tbody tr").forEach((tr) => tr.style.display=tr.textContent.toLowerCase().includes(term)?"":"none");
      });
    } catch (error) { target.className="empty-state";target.innerHTML=`<strong>Unable to load records</strong><span>${escapeHtml(error.message)}</span>`; }
  }

  async function openRecordModal(collectionName,singular,id=null,prefill={}) {
    let fields = singular === "Student" || singular === "Faculty"
      ? `<div><label>Name</label><input id="recordName" required maxlength="100"></div><div><label>Email</label><input id="recordEmail" type="email" required maxlength="254"></div><div><label>Roll / Staff ID</label><input id="recordCode" required maxlength="80"></div><div class="full"><label>Batch / Department</label><input id="recordBatch" required maxlength="100"></div>`
      : `<div><label>Name / Number</label><input id="recordName" required maxlength="100"></div><div><label>Code</label><input id="recordCode" required maxlength="80"></div><div class="full"><label>Details</label><textarea id="recordDetails" maxlength="1000"></textarea></div>`;
    if (collectionName === "lab_pcs") {
      const labs = await getDocs(collection(db, "labs"));
      fields = `<div><label>Readable PC number</label><input id="recordName" required maxlength="40"></div><div><label>Laboratory</label><select id="pcLab" required><option value="">Select laboratory</option>${labs.docs.map((lab) => `<option value="${escapeHtml(lab.id)}">${escapeHtml(lab.data().name||lab.data().labNumber||lab.id)}</option>`).join("")}</select></div><div><label>PC status</label><select id="pcStatus" ${prefill.status==="occupied"?"disabled":""}><option value="available">Available</option><option value="maintenance">Maintenance</option>${prefill.status==="occupied"?'<option value="occupied" selected>Occupied</option>':""}</select></div><div><label>Details</label><input id="recordDetails" maxlength="1000"></div>`;
    }
    openModal(`Add ${singular}`,fields,async () => {
      const readField = (fieldId,label,required=false) => {
        const field=document.getElementById(fieldId);
        if (!field) {
          if (required) throw new Error(`${label} is required.`);
          return undefined;
        }
        const value=field.value.trim();
        if (required && !value) throw new Error(`${label} is required.`);
        if (field.type==="email" && value && !field.validity.valid) throw new Error("Enter a valid email address.");
        return value;
      };
      const payload={
        name:readField("recordName","Name",true),
        code:collectionName==="lab_pcs"?"":readField("recordCode","Code",true),
        active:id ? prefill.active !== false : true,
        updatedAt:serverTimestamp()
      };
      const email=readField("recordEmail","Email",singular==="Student" || singular==="Faculty");
      const batchId=readField("recordBatch","Batch or department",singular==="Student" || singular==="Faculty");
      const details=readField("recordDetails","Details");
      if (email !== undefined) payload.email=email;
      if (batchId !== undefined) payload.batchId=batchId;
      if (details !== undefined) payload.details=details;

      if (collectionName === "lab_pcs") {
        const labId=readField("pcLab","Laboratory",true);
        const status=document.getElementById("pcStatus").value;
        if(id&&prefill.status==="occupied"&&labId!==prefill.labId)throw new Error("An occupied PC cannot be moved to another laboratory.");
        const pcPayload={
          pcNumber:payload.name,
          labId,
          status:id&&prefill.status==="occupied"?"occupied":status,
          details:details||"",
          updatedAt:serverTimestamp(),
          ...(id?{}:{currentSessionId:null,currentStudentUid:null,createdAt:serverTimestamp()})
        };
        if(id)await updateDoc(doc(db,"lab_pcs",id),pcPayload);
        else await addDoc(collection(db,"lab_pcs"),pcPayload);
      } else if(collectionName === "batches") {
        const active=payload.active;
        const batchData={...payload,active,updatedAt:serverTimestamp()};
        const registrationData={name:payload.name,code:payload.code,active};
        const batch=writeBatch(db);
        let batchId=id;
        if(id)batch.update(doc(db,"batches",id),batchData);
        else{
          const batchRef=doc(collection(db,"batches"));
          batchId=batchRef.id;
          batch.set(batchRef,{...batchData,createdAt:serverTimestamp()});
        }
        batch.set(doc(db,"registration_batches",batchId),registrationData);
        await batch.commit();
        if(!id)toast(`Batch created. Generated ID: ${batchId}`);
      } else if (id) await updateDoc(doc(db,collectionName,id),payload);
      else {
        if (singular === "Student" || singular === "Faculty") {
          throw new Error("Create the Firebase Authentication account first, then add its profile using the account UID.");
        }
        payload.createdAt=serverTimestamp();
        await addDoc(collection(db,collectionName),payload);
      }
      toast(`${singular} ${id ? "updated" : "created"} successfully.`);
      await collectionView(collectionName,singular);
    });
    for (const [fieldId,value] of Object.entries({
      recordName:collectionName==="lab_pcs"?prefill.pcNumber:prefill.name,
      recordCode:prefill.code,
      recordEmail:prefill.email,
      recordBatch:prefill.batchId,
      recordDetails:prefill.details
    })) {
      const field=document.getElementById(fieldId);
      if (field && value !== undefined && value !== null) field.value=value;
    }
    if(collectionName==="lab_pcs"){
      const labSelect=document.getElementById("pcLab");
      const statusSelect=document.getElementById("pcStatus");
      if(labSelect&&prefill.labId)labSelect.value=prefill.labId;
      if(statusSelect)statusSelect.value=prefill.status==="occupied"?"occupied":prefill.status||"available";
    }
  }

  async function userManagement() {
    document.getElementById("mainContent").innerHTML = `
      <div class="page-heading"><div><h1>User Management</h1><p>View and securely manage registered application users.</p></div></div>
      <div class="stats-grid" id="userStats"><div class="stat-card"><strong>—</strong><span>Loading users</span></div></div>
      <div class="data-panel user-management-panel">
      <div class="table-toolbar user-management-toolbar">
          <div class="search-control">${icon("search")}<input id="userSearch" aria-label="Search users by name or email" placeholder="Search name or email..."></div>
        <div class="user-filter-controls">
            <select id="roleFilter" class="form-select form-select-sm" aria-label="Filter by role"><option value="">All roles</option><option value="student">Student</option><option value="faculty">Faculty</option><option value="admin">Admin</option></select>
            <select id="statusFilter" class="form-select form-select-sm" aria-label="Filter by status"><option value="">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select>
          <select id="departmentFilter" class="form-select form-select-sm" aria-label="Filter by department"><option value="">All departments</option></select>
            <select id="batchFilter" class="form-select form-select-sm" aria-label="Filter by batch"><option value="">All batches</option></select>
          </div>
        </div>
        <div id="userTable" class="empty-state">Loading users...</div>
      </div>`;
    await loadUsers();
  }

  async function loadUsers() {
    const target=document.getElementById("userTable");
    try{
      const [userSnap,studentSnap,facultySnap]=await Promise.all([
        getDocs(collection(db,"users")),
        getDocs(collection(db,"students")),
        getDocs(collection(db,"faculty"))
      ]);
      const studentMap=new Map(studentSnap.docs.map(d=>[d.id,{id:d.id,...d.data()}]));
      const facultyMap=new Map(facultySnap.docs.map(d=>[d.id,{id:d.id,...d.data()}]));
      const rows=userSnap.docs.map(d=>({
        id:d.id,...d.data(),
        profile: d.data().role==="faculty"
          ?facultyMap.get(d.id)
          :d.data().role==="student"?studentMap.get(d.id):undefined
      }));
      const counts={
        total:rows.length,
        student:rows.filter(r=>r.role==="student").length,
        faculty:rows.filter(r=>r.role==="faculty").length,
        admin:rows.filter(r=>r.role==="admin").length,
        active:rows.filter(r=>r.active!==false).length,
        inactive:rows.filter(r=>r.active===false).length
      };
      document.getElementById("userStats").innerHTML=
        statCard("Total Users",counts.total,"users","Snapshot")+
        statCard("Students",counts.student,"graduation-cap","Snapshot")+
        statCard("Faculty",counts.faculty,"presentation","Snapshot")+
        statCard("Admins",counts.admin,"shield-check","Snapshot")+
        statCard("Active",counts.active,"circle-check","Snapshot")+
        statCard("Inactive",counts.inactive,"circle-slash","Snapshot");

      const departments=[...new Set(rows.map(r=>r.profile?.department||r.department).filter(Boolean))].sort();
      document.getElementById("departmentFilter").insertAdjacentHTML("beforeend",departments.map(d=>`<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`).join(""));
      const batches=[...new Set(rows.map(r=>r.profile?.batchId||r.batchId).filter(Boolean))].sort();
      document.getElementById("batchFilter").insertAdjacentHTML("beforeend",batches.map(b=>`<option value="${escapeHtml(b)}">${escapeHtml(b)}</option>`).join(""));
      renderUserRows(rows);
      if(window.lucide)lucide.createIcons();
    }catch(error){
      target.className="empty-state";
      target.innerHTML=`${icon("triangle-alert")}<strong>Unable to load users</strong><span>${escapeHtml(error.message)}</span>`;
      if(window.lucide)lucide.createIcons();
    }
  }

  function renderUserRows(rows) {
    const target=document.getElementById("userTable");
    if(!rows.length){target.className="empty-state";target.innerHTML=`${icon("users")}<strong>No users found</strong><span>Try changing the search or filters.</span>`;if(window.lucide)lucide.createIcons();return}
    const userAttributes=(r,p)=>`data-user-record data-name="${escapeHtml(r.displayName||p.name||"").toLowerCase()}" data-email="${escapeHtml(r.email||p.email||"").toLowerCase()}" data-role="${escapeHtml(r.role||"")}" data-status="${r.active===false?"inactive":"active"}" data-department="${escapeHtml(p.department||r.department||"")}" data-batch="${escapeHtml(p.batchId||r.batchId||"")}"`;
    const actions=(r)=>`<div class="table-actions user-actions"><button class="module-tab view-user" data-id="${r.id}" title="View user" aria-label="View user">${icon("eye")}<span>View</span></button><button class="module-tab edit-user" data-id="${r.id}" title="Edit user" aria-label="Edit user">${icon("pencil")}<span>Edit</span></button><button class="module-tab role-user" data-id="${r.id}" title="Change role" aria-label="Change role">${icon("user-cog")}<span>Role</span></button><button class="module-tab status-user" data-id="${r.id}" title="${r.active===false?"Activate":"Deactivate"}" aria-label="${r.active===false?"Activate":"Deactivate"} user">${icon(r.active===false?"circle-check":"circle-slash")}<span>${r.active===false?"Activate":"Deactivate"}</span></button><button class="module-tab danger-row delete-user" data-id="${r.id}" title="Delete or deactivate user" aria-label="Delete or deactivate user">${icon("trash-2")}<span>Delete</span></button></div>`;
    const tableRows=rows.map(r=>{
      const p=r.profile||{};
      const attrs=userAttributes(r,p);
      return `<tr ${attrs}>
        <td><strong>${escapeHtml(r.displayName||p.name||"—")}</strong></td><td>${escapeHtml(r.email||p.email||"—")}</td><td>${escapeHtml(p.studentId||p.facultyId||p.staffId||"—")}</td>
        <td><span class="status-pill status-scheduled">${escapeHtml(r.role||"—")}</span></td><td>${escapeHtml(p.department||r.department||"—")}</td><td>${escapeHtml(p.batchId||r.batchId||"—")}</td>
        <td><span class="status-pill ${r.active===false?"status-inactive":"status-active"}">${r.active===false?"Inactive":"Active"}</span></td><td>${formatDate(r.createdAt)}</td><td>${actions(r)}</td></tr>`;
    }).join("");
    const cards=rows.map(r=>{
      const p=r.profile||{};
      const attrs=userAttributes(r,p);
      const name=r.displayName||p.name||"Unnamed user";
      const email=r.email||p.email||"—";
      const code=p.studentId||p.facultyId||p.staffId||"—";
      return `<article class="user-mobile-card" ${attrs}><div class="user-card-heading"><div><h2>${escapeHtml(name)}</h2><p>${escapeHtml(email)}</p></div><span class="status-pill ${r.active===false?"status-inactive":"status-active"}">${r.active===false?"Inactive":"Active"}</span></div><dl class="user-card-details"><div><dt>ID</dt><dd>${escapeHtml(code)}</dd></div><div><dt>Role</dt><dd><span class="status-pill status-scheduled">${escapeHtml(r.role||"—")}</span></dd></div><div><dt>Department</dt><dd>${escapeHtml(p.department||r.department||"—")}</dd></div><div><dt>Batch</dt><dd>${escapeHtml(p.batchId||r.batchId||"—")}</dd></div><div><dt>Registered</dt><dd>${escapeHtml(formatDate(r.createdAt))}</dd></div></dl>${actions(r)}</article>`;
    }).join("");
    target.className="user-results";
    target.innerHTML=`<div class="table-responsive user-table-wrap"><table class="data-table"><thead><tr><th>User name</th><th>Email</th><th>Student / Faculty ID</th><th>Role</th><th>Department</th><th>Batch</th><th>Status</th><th>Registered</th><th>Actions</th></tr></thead><tbody>${tableRows}</tbody></table></div><div class="user-mobile-list">${cards}</div>`;
    const applyFilters=()=>{
      const term=document.getElementById("userSearch").value.trim().toLowerCase();
      const role=document.getElementById("roleFilter").value;
      const status=document.getElementById("statusFilter").value;
      const department=document.getElementById("departmentFilter").value;
      const batch=document.getElementById("batchFilter").value;
      target.querySelectorAll("[data-user-record]").forEach(record=>{
        record.hidden=!!((term&&!(record.dataset.name.includes(term)||record.dataset.email.includes(term)))||(role&&record.dataset.role!==role)||(status&&record.dataset.status!==status)||(department&&record.dataset.department!==department)||(batch&&record.dataset.batch!==batch));
      });
    };
    document.getElementById("userSearch").oninput=applyFilters;
    document.getElementById("roleFilter").onchange=applyFilters;
    document.getElementById("statusFilter").onchange=applyFilters;
    document.getElementById("departmentFilter").onchange=applyFilters;
    document.getElementById("batchFilter").onchange=applyFilters;
    target.querySelectorAll(".view-user").forEach(b=>b.addEventListener("click",()=>viewUser(rows.find(r=>r.id===b.dataset.id))));
    target.querySelectorAll(".edit-user").forEach(b=>b.addEventListener("click",()=>editUser(rows.find(r=>r.id===b.dataset.id)).catch(error=>toast(error.message||"Could not open user editor.","error"))));
    target.querySelectorAll(".role-user").forEach(b=>b.addEventListener("click",()=>changeUserRole(rows.find(r=>r.id===b.dataset.id))));
    target.querySelectorAll(".status-user").forEach(b=>b.addEventListener("click",()=>toggleUserStatus(rows.find(r=>r.id===b.dataset.id))));
    target.querySelectorAll(".delete-user").forEach(b=>b.addEventListener("click",()=>deleteUserLifecycle(rows.find(r=>r.id===b.dataset.id))));
    if(window.lucide)lucide.createIcons();
  }

  function viewUser(row) {
    const p=row.profile||{};
    openModal("View User",`<div><label>User name</label><input value="${escapeHtml(row.displayName||p.name||"—")}" readonly></div><div><label>Email</label><input value="${escapeHtml(row.email||p.email||"—")}" readonly></div><div><label>Role</label><input value="${escapeHtml(row.role||"—")}" readonly></div><div><label>Status</label><input value="${row.active===false?"Inactive":"Active"}" readonly></div><div><label>Student / Faculty ID</label><input value="${escapeHtml(p.studentId||p.facultyId||p.staffId||"—")}" readonly></div><div><label>Department</label><input value="${escapeHtml(p.department||row.department||"—")}" readonly></div><div class="full"><label>Batch</label><input value="${escapeHtml(p.batchId||row.batchId||"—")}" readonly></div><div class="full"><label>Registration date</label><input value="${escapeHtml(formatDate(row.createdAt))}" readonly></div>`,async()=>{});
  }

  async function editUser(row) {
    const p=row.profile||{};
    let assignments="";
    let studentBatches=[];
    if(row.role==="faculty"){
      const [batchSnap,labSnap]=await Promise.all([getDocs(collection(db,"batches")),getDocs(collection(db,"labs"))]);
      const assignedBatches=p.assignedBatchIds||p.assignedBatches||[];
      const assignedLabs=p.assignedLabIds||p.assignedLabs||[];
      assignments=`<div class="full"><label for="assignedBatchIds">Assigned batches</label><select id="assignedBatchIds" multiple size="4" aria-describedby="assignmentHelp">${batchSnap.docs.map(d=>`<option value="${escapeHtml(d.id)}" ${assignedBatches.includes(d.id)?"selected":""}>${escapeHtml(d.data().name||d.id)}</option>`).join("")}</select></div><div class="full"><label for="assignedLabIds">Assigned laboratories</label><select id="assignedLabIds" multiple size="4" aria-describedby="assignmentHelp">${labSnap.docs.map(d=>`<option value="${escapeHtml(d.id)}" ${assignedLabs.includes(d.id)?"selected":""}>${escapeHtml(d.data().name||d.data().labNumber||d.id)}</option>`).join("")}</select><small id="assignmentHelp">Hold Ctrl (Windows) or Command (Mac) to select multiple items.</small></div>`;
    }
    if(row.role==="student"){
      const batchSnap=await getDocs(collection(db,"batches"));
      studentBatches=batchSnap.docs.map(d=>({id:d.id,name:d.data().name||d.id}));
    }
    const batchField=row.role==="student"
      ?`<div><label for="editBatch">Batch</label><select id="editBatch" required><option value="">Select batch</option>${studentBatches.map(batch=>`<option value="${escapeHtml(batch.id)}" ${batch.id===(p.batchId||row.batchId)?"selected":""}>${escapeHtml(batch.name)}</option>`).join("")}</select></div>`
      :`<div><label for="editBatch">Batch</label><input id="editBatch" value="${escapeHtml(p.batchId||row.batchId||"")}" maxlength="80"></div>`;
    openModal("Edit User",`<div><label>Full name</label><input id="editName" value="${escapeHtml(row.displayName||p.name||"")}" maxlength="100"></div><div><label>Department</label><input id="editDepartment" value="${escapeHtml(p.department||row.department||"")}" maxlength="100"></div><div><label>Student / Faculty ID</label><input id="editCode" value="${escapeHtml(p.studentId||p.facultyId||p.staffId||"")}" maxlength="80"></div>${batchField}${assignments}<div class="full"><label>Phone number</label><input id="editPhone" value="${escapeHtml(p.phone||row.phone||"")}" maxlength="30"></div><div class="full"><span class="alert alert-warning d-block">Email changes require Firebase Authentication reauthentication or an Administrator SDK. The email in this form is read-only.</span><input value="${escapeHtml(row.email||p.email||"")}" readonly aria-label="Email address"></div>`,async()=>{
      const name=document.getElementById("editName").value.trim(),department=document.getElementById("editDepartment").value.trim(),rawCode=document.getElementById("editCode").value.trim(),batch=document.getElementById("editBatch").value.trim(),phone=document.getElementById("editPhone").value.trim();
      if(!name)throw new Error("Full name is required.");
      const code=row.role==="student"?rawCode.toUpperCase():rawCode;
      if(row.role==="student"&&!/^[A-Z0-9-]{3,32}$/.test(code))throw new Error("Student ID must contain 3–32 letters, numbers, or hyphens.");
      if(row.role==="student"&&!studentBatches.some(item=>item.id===batch))throw new Error("Choose an existing batch.");
      const userBatch=writeBatch(db);
      userBatch.update(doc(db,"users",row.id),{displayName:name,department:department||null,batchId:batch||null,phone:phone||null,updatedAt:serverTimestamp()});
      const profileCollection=row.role==="faculty"?"faculty":row.role==="student"?"students":null;
      if(profileCollection){
        const profilePayload={name,department:department||"",batchId:batch||"",phone:phone||"",updatedAt:serverTimestamp()};
        if(row.role==="faculty")profilePayload.facultyId=code||p.facultyId||p.staffId||"";else profilePayload.studentId=code||p.studentId||"";
        if(row.role==="faculty"){
          profilePayload.assignedBatchIds=[...document.getElementById("assignedBatchIds").selectedOptions].map(option=>option.value);
          profilePayload.assignedLabIds=[...document.getElementById("assignedLabIds").selectedOptions].map(option=>option.value);
        }
        userBatch.set(doc(db,profileCollection,row.id),{...profilePayload,active:row.active!==false,createdAt:p.createdAt||serverTimestamp()},{merge:true});
        if(row.role==="student"&&code!==p.studentId){
          userBatch.set(doc(db,"student_registration_ids",code),{
            uid:row.id,studentId:code,createdAt:serverTimestamp()
          });
        }
      }
      await userBatch.commit();
      toast("User updated successfully.");
      await userManagement();
    });
  }

  async function changeUserRole(row) {
    if(row.id===auth.currentUser.uid){toast("You cannot change your own role.","error");return;}
    const p=row.profile||{};
    const batchSnap=await getDocs(collection(db,"batches"));
    const labSnap=await getDocs(collection(db,"labs"));
    const batches=batchSnap.docs.map(d=>({id:d.id,name:d.data().name||d.id}));
    const labs=labSnap.docs.map(d=>({id:d.id,name:d.data().name||d.data().labNumber||d.id}));
    const studentBatchField=`<div class="full"><label for="roleStudentBatch">Student batch</label><select id="roleStudentBatch" required><option value="">Select batch</option>${batches.map(batch=>`<option value="${escapeHtml(batch.id)}" ${(p.batchId||row.batchId||"")===batch.id?"selected":""}>${escapeHtml(batch.name)}</option>`).join("")}</select></div>`;
    const facultyAssignmentField=`<div><label for="roleFacultyBatches">Assigned batches</label><select id="roleFacultyBatches" multiple size="4">${batches.map(batch=>`<option value="${escapeHtml(batch.id)}" ${(p.assignedBatchIds||p.assignedBatches||[]).includes(batch.id)?"selected":""}>${escapeHtml(batch.name)}</option>`).join("")}</select></div><div><label for="roleFacultyLabs">Assigned laboratories</label><select id="roleFacultyLabs" multiple size="4">${labs.map(lab=>`<option value="${escapeHtml(lab.id)}" ${(p.assignedLabIds||p.assignedLabs||[]).includes(lab.id)?"selected":""}>${escapeHtml(lab.name)}</option>`).join("")}</select></div>`;
    openModal("Change Role",`<div class="full"><label>Current role</label><input value="${escapeHtml(row.role||"—")}" readonly></div><div class="full"><label>New role</label><select id="newRole"><option value="student" ${row.role==="student"?"selected":""}>Student</option><option value="faculty" ${row.role==="faculty"?"selected":""}>Faculty</option><option value="admin" ${row.role==="admin"?"selected":""}>Admin</option></select></div><div id="roleProfileFields">${row.role==="student"?studentBatchField:""}</div>`,async()=>{
      const role=document.getElementById("newRole").value;
      if(!["student","faculty","admin"].includes(role))throw new Error("Invalid role.");
      if(row.role==="admin" && role!=="admin"){
        const userSnap=await getDocs(collection(db,"users"));
        const activeAdmins=userSnap.docs.filter(d=>d.data().role==="admin"&&d.data().active!==false);
        if(activeAdmins.length<=1)throw new Error("Cannot remove the application's last active administrator.");
      }
      const profileWrite=writeBatch(db);
      profileWrite.update(doc(db,"users",row.id),{role,updatedAt:serverTimestamp()});
      if(role==="student"){
        const batchId=document.getElementById("roleStudentBatch").value.trim();
        if(!batchId||!batches.some(batch=>batch.id===batchId))throw new Error("Choose an existing Student batch.");
        profileWrite.set(doc(db,"students",row.id),{
          name:row.displayName||p.name||"",
          email:row.email||p.email||"",
          studentId:p.studentId||"",
          department:p.department||row.department||"",
          year:p.year||"1",
          semester:p.semester||"Semester 1",
          batchId,
          active:row.active!==false,
          createdAt:p.createdAt||row.createdAt||serverTimestamp(),
          updatedAt:serverTimestamp()
        },{merge:true});
      }
      if(role==="faculty"){
        const assignedBatchIds=[...document.getElementById("roleFacultyBatches").selectedOptions].map(option=>option.value);
        const assignedLabIds=[...document.getElementById("roleFacultyLabs").selectedOptions].map(option=>option.value);
        profileWrite.set(doc(db,"faculty",row.id),{
          name:row.displayName||p.name||"",
          email:row.email||p.email||"",
          facultyId:p.facultyId||p.staffId||"",
          department:p.department||row.department||"",
          assignedBatchIds,
          assignedLabIds,
          active:row.active!==false,
          createdAt:p.createdAt||row.createdAt||serverTimestamp(),
          updatedAt:serverTimestamp()
        },{merge:true});
      }
      await profileWrite.commit();
      toast(`Role changed to ${role}.`);
      await userManagement();
    });
    const roleSelect=document.getElementById("newRole");
    const roleFields=document.getElementById("roleProfileFields");
    const renderRoleFields=()=>{
      const role=roleSelect.value;
      roleFields.innerHTML=role==="student"
        ?`${studentBatchField}`
        :role==="faculty"
          ?`${facultyAssignmentField}`
          :"";
      if(window.lucide)lucide.createIcons();
    };
    renderRoleFields();
    roleSelect.addEventListener("change",renderRoleFields);
  }

  async function toggleUserStatus(row) {
    if(row.id===auth.currentUser.uid){toast("You cannot deactivate your own administrator account.","error");return;}
    const active=row.active!==false;
    if(active && row.role==="admin"){
      const userSnap=await getDocs(collection(db,"users"));
      const activeAdmins=userSnap.docs.filter(d=>d.data().role==="admin"&&d.data().active!==false);
      if(activeAdmins.length<=1){toast("Cannot deactivate the application's last active administrator.","error");return;}
    }
    openModal(active?"Deactivate User":"Activate User",`<div class="full"><label>User</label><input value="${escapeHtml(row.displayName||row.email||row.id)}" readonly></div><div class="full"><p>${active?"This account will lose application access immediately.":"This account will regain application access when reactivated."}</p></div>`,async()=>{
      const updates=writeBatch(db);
      updates.update(doc(db,"users",row.id),{active:!active,updatedAt:serverTimestamp()});
      const profileCollection=row.role==="faculty"?"faculty":row.role==="student"?"students":null;
      if(profileCollection&&row.profile)updates.update(doc(db,profileCollection,row.id),{active:!active,updatedAt:serverTimestamp()});
      await updates.commit();
      toast(active?"User deactivated successfully.":"User activated successfully.");
      await userManagement();
    });
  }

  async function deleteUserLifecycle(row) {
    if(row.id===auth.currentUser.uid){toast("You cannot delete or deactivate your own account.","error");return;}
    const confirmed=await confirmAction(
      `Delete/deactivate ${row.displayName||row.email||row.id}? This performs a Firestore soft deletion: the profile and related profile records will be deactivated. Firebase Authentication is not deleted by this browser action.`,
      {title:"Deactivate user",confirmLabel:"Deactivate",cancelLabel:"Cancel",destructive:true}
    );
    if(!confirmed)return;
    try{
      const updates=writeBatch(db);
      updates.update(doc(db,"users",row.id),{active:false,deletedAt:serverTimestamp(),deletedBy:auth.currentUser.uid,updatedAt:serverTimestamp()});
      const profileCollection=row.role==="faculty"?"faculty":row.role==="student"?"students":null;
      if(profileCollection&&row.profile)updates.update(doc(db,profileCollection,row.id),{active:false,deletedAt:serverTimestamp(),deletedBy:auth.currentUser.uid,updatedAt:serverTimestamp()});
      await updates.commit();
      toast("User deactivated securely. A trusted administrator must delete the Firebase Auth account separately.");
      await userManagement();
    }catch(error){toast(error.message||"The user lifecycle operation failed.","error");}
  }

  function openQuickAdd() {
    openModal("Quick Add","<div class=\"full\"><label>Record type</label><select id=\"quickType\"><option value=\"batches\">Batch</option><option value=\"labs\">Laboratory</option><option value=\"lab_pcs\">PC</option></select></div>",async()=>{
      const mapping={batches:"Batch",labs:"Laboratory",lab_pcs:"PC"};
      const type=document.getElementById("quickType").value;
      await collectionView(type,mapping[type]);
    });
  }

  async function reports() {
    document.getElementById("mainContent").innerHTML=`<div class="page-heading"><div><h1>Reports</h1><p>Search authorized Firestore records before exporting.</p></div></div><div class="data-panel mb-3"><div class="table-toolbar"><div class="search-control">${icon("search")}<input id="reportSearch" aria-label="Search report rows by student, batch, session, date, or status" placeholder="Search student, batch, session, date..."></div></div></div><div class="stats-grid"><div class="stat-card"><strong>CSV</strong><span>Attendance report</span><button class="primary-action mt-3" id="attendanceExport">${icon("download")}<span>Export</span></button></div><div class="stat-card"><strong>CSV</strong><span>Marks report</span><button class="primary-action mt-3" id="marksExport">${icon("download")}<span>Export</span></button></div></div>`;
    document.getElementById("attendanceExport").addEventListener("click",async()=>{
      try{
        const rows=await loadAttendanceReportRows(db);
        exportAttendance(filterReportRows(rows,document.getElementById("reportSearch").value));
      }catch(error){toast(error.message||"Could not export attendance.","error");}
    });
    document.getElementById("marksExport").addEventListener("click",async()=>{
      try{
        const rows=await loadMarksReportRows(db);
        exportMarks(filterReportRows(rows,document.getElementById("reportSearch").value));
      }catch(error){toast(error.message||"Could not export marks.","error");}
    });
  }
  async function analytics() {
    const main=document.getElementById("mainContent");
    main.innerHTML=`<div class="page-heading"><div><h1>Analytics</h1><p>Aggregates from the current authorized Firestore records.</p></div></div><div id="analyticsData" class="empty-state">Loading analytics...</div>`;
    try{
      const [batchSnap,attendanceSnap,pcSnap,marksSnap]=await Promise.all([
        getDocs(collection(db,"batches")),
        getDocs(collection(db,"attendance")),
        getDocs(collection(db,"lab_pcs")),
        getDocs(collection(db,"observation_marks"))
      ]);
      const batchNames=new Map(batchSnap.docs.map((item)=>[item.id,item.data().name||item.id]));
      const attendanceByBatch=new Map();
      attendanceSnap.docs.forEach((item)=>{
        const row=item.data(),batchId=row.batchId||"Unassigned";
        const counts=attendanceByBatch.get(batchId)||{total:0,present:0,absent:0,late:0,excused:0};
        counts.total++;
        if(Object.prototype.hasOwnProperty.call(counts,row.status))counts[row.status]++;
        attendanceByBatch.set(batchId,counts);
      });
      const pcByLab=new Map();
      pcSnap.docs.forEach((item)=>{
        const row=item.data(),labId=row.labId||"Unassigned";
        const counts=pcByLab.get(labId)||{total:0,available:0,occupied:0,maintenance:0};
        counts.total++;
        if(Object.prototype.hasOwnProperty.call(counts,row.status))counts[row.status]++;
        pcByLab.set(labId,counts);
      });
      const marks=marksSnap.docs.map((item)=>item.data()).filter((row)=>Number.isFinite(row.total));
      const average=marks.length?marks.reduce((sum,row)=>sum+row.total,0)/marks.length:null;
      const attendanceRows=[...attendanceByBatch.entries()].map(([batchId,row])=>`<tr><td>${escapeHtml(batchNames.get(batchId)||batchId)}</td><td>${row.total}</td><td>${row.present}</td><td>${row.absent}</td><td>${row.late}</td><td>${row.excused}</td></tr>`).join("");
      const pcRows=[...pcByLab.entries()].map(([labId,row])=>`<tr><td>${escapeHtml(labId)}</td><td>${row.total}</td><td>${row.available}</td><td>${row.occupied}</td><td>${row.maintenance}</td></tr>`).join("");
      document.getElementById("analyticsData").className="";
      document.getElementById("analyticsData").innerHTML=`<div class="stats-grid">${statCard("Attendance records",attendanceSnap.size,"clipboard-check","All records")}${statCard("Assessed students",marks.length,"badge-check","All records")}${statCard("Average marks",average===null?"—":`${average.toFixed(1)}/20`,"chart-no-axes-combined","Recorded marks")}</div><div class="dashboard-grid"><section class="panel"><div class="panel-header"><h2>Batch-wise attendance</h2></div>${attendanceRows?`<div class="table-responsive"><table class="data-table"><thead><tr><th>Batch</th><th>Total</th><th>Present</th><th>Absent</th><th>Late</th><th>Excused</th></tr></thead><tbody>${attendanceRows}</tbody></table></div>`:`<div class="empty-state"><strong>No attendance records yet</strong></div>`}</section><section class="panel"><div class="panel-header"><h2>PC utilization by lab</h2></div>${pcRows?`<div class="table-responsive"><table class="data-table"><thead><tr><th>Lab ID</th><th>Total</th><th>Available</th><th>Occupied</th><th>Maintenance</th></tr></thead><tbody>${pcRows}</tbody></table></div>`:`<div class="empty-state"><strong>No PC records yet</strong></div>`}</section></div>`;
    }catch(error){
      const target=document.getElementById("analyticsData");
      target.className="empty-state";
      target.innerHTML=`${icon("triangle-alert")}<strong>Analytics could not be loaded</strong><span>${escapeHtml(error.message||"Check Firestore permissions and retry.")}</span>`;
    }
  }

  function openModal(title,fields,onSave) {
    const backdrop=document.createElement("div");backdrop.className="modal-backdrop-custom";
    backdrop.innerHTML=`<div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="adminModalTitle" tabindex="-1"><h2 id="adminModalTitle">${escapeHtml(title)}</h2><div class="form-grid">${fields}</div><div class="modal-actions"><button class="secondary-action" id="cancelModal">Cancel</button><button class="primary-action" id="saveModal"><span>Save</span></button></div></div>`;
    document.body.appendChild(backdrop);
    let stopFocusTrap;
    const closeModal=()=>{stopFocusTrap?.();backdrop.remove()};
    stopFocusTrap=trapDialogFocus(backdrop,closeModal);
    backdrop.querySelector("#cancelModal").addEventListener("click",closeModal);
    backdrop.addEventListener("click",(event)=>{if(event.target===backdrop)closeModal()});
    backdrop.querySelector("#saveModal").addEventListener("click",async()=>{
      const button=backdrop.querySelector("#saveModal");button.disabled=true;
      try{await onSave();closeModal()}catch(error){toast(error.message,"error");button.disabled=false}
    });
  }
}

start();
