import { requireRole } from "./guards.js";
import { renderShell, statCard } from "./dashboard.js";
import { escapeHtml, icon, toast, confirmAction, formatDate } from "./utils.js";
import { exportAttendance, exportMarks, loadAttendanceReportRows, loadMarksReportRows } from "./reports.js";
import { collection, getCountFromServer, getDocs, addDoc, updateDoc, doc, serverTimestamp, query, orderBy, limit } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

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
    const [students,faculty,batches,labs,pcs,sessionSnap,attendanceSnap,marksSnap] = await Promise.all([
      count(db,"students"),count(db,"faculty"),count(db,"batches"),count(db,"labs"),count(db,"lab_pcs"),
      getDocs(collection(db,"lab_sessions")).catch(error=>{console.error("Unable to load sessions.",error);return null;}),
      getDocs(collection(db,"attendance")).catch(error=>{console.error("Unable to load attendance.",error);return null;}),
      getDocs(collection(db,"observation_marks")).catch(error=>{console.error("Unable to load marks.",error);return null;})
    ]);
    const sessions=sessionSnap?.docs.map(d=>({id:d.id,...d.data()}))||[];
    const attendance=attendanceSnap?.docs.map(d=>d.data())||[];
    const marks=marksSnap?.docs.map(d=>d.data())||[];
    const active=sessions.filter(r=>r.status==="active").length;
    const today=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
    const todayAttendance=attendance.filter(r=>{
      const date=r.recordedAt?.toDate?r.recordedAt.toDate():r.recordedAt?new Date(r.recordedAt):null;
      if(!date||Number.isNaN(date.getTime()))return false;
      return new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(date)===today;
    }).length;
    document.getElementById("mainContent").innerHTML = `
      <div class="page-heading"><div><h1>Good morning, ${escapeHtml(profile.displayName || "Admin")}</h1><p>Here is what is happening across the laboratories today.</p></div><button class="primary-action" id="quickAdd">${icon("plus")}<span>Quick add</span></button></div>
      <div class="stats-grid">
        ${statCard("Total Students",students,"graduation-cap","Live")}
        ${statCard("Total Faculty",faculty,"users","Live")}
        ${statCard("Total Batches",batches,"layers","Live")}
        ${statCard("Laboratories",labs,"flask-conical","Live")}
        ${statCard("Lab PCs",pcs,"monitor","Live")}
        ${statCard("Active Sessions",active,"radio","Live")}
        ${statCard("Today's Attendance",String(todayAttendance),"clipboard-check","Live")}
        ${statCard("Observation Marks",String(marks.length),"badge-check","Live")}
      </div>
      <div class="dashboard-grid">
        <section class="panel"><div class="panel-header"><h2>Attendance overview</h2><button>View report</button></div><div class="empty-state"><strong>Awaiting attendance data</strong><span>Real values will appear after sessions are recorded.</span></div></section>
        <section class="panel"><div class="panel-header"><h2>Recent activity</h2><button>View all</button></div><div class="empty-state"><strong>No recent activity</strong><span>Live actions will appear here.</span></div></section>
      </div>`;
    document.getElementById("quickAdd").addEventListener("click", () => openQuickAdd());
    if (window.lucide) lucide.createIcons();
  }

  async function collectionView(collectionName, singular) {
    const main = document.getElementById("mainContent");
    main.innerHTML = `<div class="page-heading"><div><h1>${singular} Management</h1><p>Create and manage ${singular.toLowerCase()} records.</p></div><button class="primary-action" id="addRecord">${icon("plus")}<span>Add ${singular}</span></button></div><div class="data-panel"><div class="table-toolbar"><div class="search-control">${icon("search")}<input id="tableSearch" placeholder="Search ${singular.toLowerCase()}s..."></div></div><div id="tableData" class="empty-state">Loading records...</div></div>`;
    document.getElementById("addRecord").addEventListener("click", () => openRecordModal(collectionName,singular));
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
      target.innerHTML = `<table class="data-table"><thead><tr><th>Name / ID</th><th>Details</th><th>Status</th><th>Actions</th></tr></thead><tbody>${rows.map((row) => `<tr><td><strong>${escapeHtml(row.name || row.displayName || row.pcNumber || row.subject || row.id)}</strong></td><td>${escapeHtml(row.email || row.sessionCode || row.code || row.location || row.status || "—")}</td><td><span class="status-pill ${row.active === false || row.status==="completed" || row.status==="cancelled" ? "status-inactive" : "status-active"}">${escapeHtml(row.status || (row.active === false ? "Inactive" : "Active"))}</span></td><td><button class="module-tab edit-row" data-id="${row.id}" data-name="${escapeHtml(row.name || row.displayName || row.subject || "")}">${icon("pencil")}<span>Edit</span></button></td></tr>`).join("")}</tbody></table>`;
      target.querySelectorAll(".edit-row").forEach((button, index) => button.addEventListener("click", () => openRecordModal(collectionName,singular,rows[index].id,rows[index])));
      document.getElementById("tableSearch").addEventListener("input",(event) => {
        const term=event.target.value.toLowerCase();
        target.querySelectorAll("tbody tr").forEach((tr) => tr.style.display=tr.textContent.toLowerCase().includes(term)?"":"none");
      });
    } catch (error) { target.className="empty-state";target.innerHTML=`<strong>Unable to load records</strong><span>${escapeHtml(error.message)}</span>`; }
  }

  function openRecordModal(collectionName,singular,id=null,prefill={}) {
    const fields = singular === "Student" || singular === "Faculty"
      ? `<div><label>Name</label><input id="recordName" required maxlength="100"></div><div><label>Email</label><input id="recordEmail" type="email" required maxlength="254"></div><div><label>Roll / Staff ID</label><input id="recordCode" required maxlength="80"></div><div class="full"><label>Batch / Department</label><input id="recordBatch" required maxlength="100"></div>`
      : `<div><label>Name / Number</label><input id="recordName" required maxlength="100"></div><div><label>Code</label><input id="recordCode" required maxlength="80"></div><div class="full"><label>Details</label><textarea id="recordDetails" maxlength="1000"></textarea></div>`;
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
        code:readField("recordCode","Code",true),
        active:id ? prefill.active !== false : true,
        updatedAt:serverTimestamp()
      };
      const email=readField("recordEmail","Email",singular==="Student" || singular==="Faculty");
      const batchId=readField("recordBatch","Batch or department",singular==="Student" || singular==="Faculty");
      const details=readField("recordDetails","Details");
      if (email !== undefined) payload.email=email;
      if (batchId !== undefined) payload.batchId=batchId;
      if (details !== undefined) payload.details=details;

      if (id) await updateDoc(doc(db,collectionName,id),payload);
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
      recordName:prefill.name,
      recordCode:prefill.code,
      recordEmail:prefill.email,
      recordBatch:prefill.batchId,
      recordDetails:prefill.details
    })) {
      const field=document.getElementById(fieldId);
      if (field && value !== undefined && value !== null) field.value=value;
    }
  }

  async function userManagement() {
    document.getElementById("mainContent").innerHTML = `
      <div class="page-heading"><div><h1>User Management</h1><p>View and securely manage registered application users.</p></div></div>
      <div class="stats-grid" id="userStats"><div class="stat-card"><strong>—</strong><span>Loading users</span></div></div>
      <div class="data-panel user-management-panel">
      <div class="table-toolbar user-management-toolbar">
          <div class="search-control">${icon("search")}<input id="userSearch" placeholder="Search name or email..."></div>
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
        profile: d.data().role==="faculty"?facultyMap.get(d.id):studentMap.get(d.id)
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
        statCard("Total Users",counts.total,"users","Live")+
        statCard("Students",counts.student,"graduation-cap","Live")+
        statCard("Faculty",counts.faculty,"presentation","Live")+
        statCard("Admins",counts.admin,"shield-check","Live")+
        statCard("Active",counts.active,"circle-check","Live")+
        statCard("Inactive",counts.inactive,"circle-slash","Live");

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
    target.querySelectorAll(".edit-user").forEach(b=>b.addEventListener("click",()=>editUser(rows.find(r=>r.id===b.dataset.id))));
    target.querySelectorAll(".role-user").forEach(b=>b.addEventListener("click",()=>changeUserRole(rows.find(r=>r.id===b.dataset.id))));
    target.querySelectorAll(".status-user").forEach(b=>b.addEventListener("click",()=>toggleUserStatus(rows.find(r=>r.id===b.dataset.id))));
    target.querySelectorAll(".delete-user").forEach(b=>b.addEventListener("click",()=>deleteUserLifecycle(rows.find(r=>r.id===b.dataset.id))));
    if(window.lucide)lucide.createIcons();
  }

  function viewUser(row) {
    const p=row.profile||{};
    openModal("View User",`<div><label>User name</label><input value="${escapeHtml(row.displayName||p.name||"—")}" readonly></div><div><label>Email</label><input value="${escapeHtml(row.email||p.email||"—")}" readonly></div><div><label>Role</label><input value="${escapeHtml(row.role||"—")}" readonly></div><div><label>Status</label><input value="${row.active===false?"Inactive":"Active"}" readonly></div><div><label>Student / Faculty ID</label><input value="${escapeHtml(p.studentId||p.facultyId||p.staffId||"—")}" readonly></div><div><label>Department</label><input value="${escapeHtml(p.department||row.department||"—")}" readonly></div><div class="full"><label>Batch</label><input value="${escapeHtml(p.batchId||row.batchId||"—")}" readonly></div><div class="full"><label>Registration date</label><input value="${escapeHtml(formatDate(row.createdAt))}" readonly></div>`,async()=>{});
  }

  function editUser(row) {
    const p=row.profile||{};
    openModal("Edit User",`<div><label>Full name</label><input id="editName" value="${escapeHtml(row.displayName||p.name||"")}" maxlength="100"></div><div><label>Department</label><input id="editDepartment" value="${escapeHtml(p.department||row.department||"")}" maxlength="100"></div><div><label>Student / Faculty ID</label><input id="editCode" value="${escapeHtml(p.studentId||p.facultyId||p.staffId||"")}" maxlength="80"></div><div><label>Batch</label><input id="editBatch" value="${escapeHtml(p.batchId||row.batchId||"")}" maxlength="80"></div><div class="full"><label>Phone number</label><input id="editPhone" value="${escapeHtml(p.phone||row.phone||"")}" maxlength="30"></div><div class="full"><span class="alert alert-warning d-block">Email changes require Firebase Authentication reauthentication or an Administrator SDK. The email in this form is read-only.</span><input value="${escapeHtml(row.email||p.email||"")}" readonly aria-label="Email address"></div>`,async()=>{
      const name=document.getElementById("editName").value.trim(),department=document.getElementById("editDepartment").value.trim(),code=document.getElementById("editCode").value.trim(),batch=document.getElementById("editBatch").value.trim(),phone=document.getElementById("editPhone").value.trim();
      if(!name)throw new Error("Full name is required.");
      await updateDoc(doc(db,"users",row.id),{displayName:name,department:department||null,batchId:batch||null,phone:phone||null,updatedAt:serverTimestamp()});
      const profileCollection=row.role==="faculty"?"faculty":row.role==="student"?"students":null;
      if(profileCollection){
        const profilePayload={name,department:department||"",batchId:batch||"",phone:phone||"",updatedAt:serverTimestamp()};
        if(row.role==="faculty")profilePayload.facultyId=code||p.facultyId||p.staffId||"";else profilePayload.studentId=code||p.studentId||"";
        await updateDoc(doc(db,profileCollection,row.id),profilePayload);
      }
      toast("User updated successfully.");
      await userManagement();
    });
  }

  function changeUserRole(row) {
    if(row.id===auth.currentUser.uid){toast("You cannot change your own role.","error");return;}
    openModal("Change Role",`<div class="full"><label>Current role</label><input value="${escapeHtml(row.role||"—")}" readonly></div><div class="full"><label>New role</label><select id="newRole"><option value="student" ${row.role==="student"?"selected":""}>Student</option><option value="faculty" ${row.role==="faculty"?"selected":""}>Faculty</option><option value="admin" ${row.role==="admin"?"selected":""}>Admin</option></select></div>`,async()=>{
      const role=document.getElementById("newRole").value;
      if(!["student","faculty","admin"].includes(role))throw new Error("Invalid role.");
      if(row.role==="admin" && role!=="admin"){
        const userSnap=await getDocs(collection(db,"users"));
        const activeAdmins=userSnap.docs.filter(d=>d.data().role==="admin"&&d.data().active!==false);
        if(activeAdmins.length<=1)throw new Error("Cannot remove the application's last active administrator.");
      }
      await updateDoc(doc(db,"users",row.id),{role,updatedAt:serverTimestamp()});
      toast(`Role changed to ${role}.`);
      await userManagement();
    });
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
      await updateDoc(doc(db,"users",row.id),{active:!active,updatedAt:serverTimestamp()});
      const profileCollection=row.role==="faculty"?"faculty":row.role==="student"?"students":null;
      if(profileCollection)await updateDoc(doc(db,profileCollection,row.id),{active:!active,updatedAt:serverTimestamp()});
      toast(active?"User deactivated successfully.":"User activated successfully.");
      await userManagement();
    });
  }

  async function deleteUserLifecycle(row) {
    if(row.id===auth.currentUser.uid){toast("You cannot delete or deactivate your own account.","error");return;}
    const confirmed=await confirmAction(
      `Delete/deactivate ${row.displayName||row.email||row.id}? This performs a Firestore soft deletion: the profile and related profile records will be deactivated. Firebase Authentication is not deleted by this browser action.`
    );
    if(!confirmed)return;
    try{
      await updateDoc(doc(db,"users",row.id),{active:false,deletedAt:serverTimestamp(),deletedBy:auth.currentUser.uid,updatedAt:serverTimestamp()});
      const profileCollection=row.role==="faculty"?"faculty":row.role==="student"?"students":null;
      if(profileCollection)await updateDoc(doc(db,profileCollection,row.id),{active:false,deletedAt:serverTimestamp(),deletedBy:auth.currentUser.uid,updatedAt:serverTimestamp()});
      toast("User deactivated securely. A trusted administrator must delete the Firebase Auth account separately.");
      await userManagement();
    }catch(error){toast(error.message||"The user lifecycle operation failed.","error");}
  }

  function openQuickAdd() {
    openModal("Quick Add","<div class=\"full\"><label>Record type</label><select id=\"quickType\"><option value=\"students\">Student</option><option value=\"faculty\">Faculty</option><option value=\"batches\">Batch</option><option value=\"labs\">Laboratory</option><option value=\"lab_pcs\">PC</option></select></div>",async()=>{
      const mapping={students:"Student",faculty:"Faculty",batches:"Batch",labs:"Laboratory",lab_pcs:"PC"};
      const type=document.getElementById("quickType").value;
      await collectionView(type,mapping[type]);
    });
  }

  async function reports() {
    document.getElementById("mainContent").innerHTML=`<div class="page-heading"><div><h1>Reports</h1><p>Generate filtered attendance and marks exports.</p></div></div><div class="stats-grid"><div class="stat-card"><strong>CSV</strong><span>Attendance report</span><button class="primary-action mt-3" id="attendanceExport">${icon("download")}<span>Export</span></button></div><div class="stat-card"><strong>CSV</strong><span>Marks report</span><button class="primary-action mt-3" id="marksExport">${icon("download")}<span>Export</span></button></div></div>`;
    document.getElementById("attendanceExport").addEventListener("click",async()=>{
      try{
        const rows=await loadAttendanceReportRows(db);
        exportAttendance(rows);
      }catch(error){toast(error.message||"Could not export attendance.","error");}
    });
    document.getElementById("marksExport").addEventListener("click",async()=>{
      try{
        const rows=await loadMarksReportRows(db);
        exportMarks(rows);
      }catch(error){toast(error.message||"Could not export marks.","error");}
    });
  }
  function analytics() {
    document.getElementById("mainContent").innerHTML=`<div class="page-heading"><div><h1>Analytics</h1><p>Institution-wide trends and performance.</p></div></div><div class="dashboard-grid"><section class="panel"><div class="panel-header"><h2>Batch-wise attendance</h2></div><div class="empty-state"><strong>Awaiting live attendance data</strong></div></section><section class="panel"><div class="panel-header"><h2>PC utilization</h2></div><div class="empty-state"><strong>Awaiting live allocation data</strong></div></section></div>`;
  }

  function openModal(title,fields,onSave) {
    const backdrop=document.createElement("div");backdrop.className="modal-backdrop-custom";
    backdrop.innerHTML=`<div class="modal-card"><h2>${escapeHtml(title)}</h2><div class="form-grid">${fields}</div><div class="modal-actions"><button class="secondary-action" id="cancelModal">Cancel</button><button class="primary-action" id="saveModal"><span>Save</span></button></div></div>`;
    document.body.appendChild(backdrop);
    backdrop.querySelector("#cancelModal").addEventListener("click",()=>backdrop.remove());
    backdrop.addEventListener("click",(event)=>{if(event.target===backdrop)backdrop.remove()});
    backdrop.querySelector("#saveModal").addEventListener("click",async()=>{
      const button=backdrop.querySelector("#saveModal");button.disabled=true;
      try{await onSave();backdrop.remove()}catch(error){toast(error.message,"error");button.disabled=false}
    });
  }
}

start();
