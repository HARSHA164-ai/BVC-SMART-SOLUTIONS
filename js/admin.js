import { requireRole } from "./guards.js";
import { renderShell, statCard } from "./dashboard.js";
import { escapeHtml, icon, toast, confirmAction, formatDate } from "./utils.js";
import { exportAttendance, exportMarks } from "./reports.js";
import { collection, getCountFromServer, getDocs, addDoc, updateDoc, doc, serverTimestamp, query, orderBy, limit } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

async function count(db, name) {
  try { return (await getCountFromServer(collection(db, name))).data().count; } catch { return 0; }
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
    { id:"reports", label:"Reports", icon:"file-down", render: reports },
    { id:"analytics", label:"Analytics", icon:"chart-no-axes-combined", render: analytics }
  ];
  renderShell("admin", profile, sections, "");
  overview();

  async function overview() {
    const [students,faculty,batches,labs,pcs,sessions,active] = await Promise.all([
      count(db,"students"),count(db,"faculty"),count(db,"batches"),count(db,"labs"),count(db,"lab_pcs"),count(db,"lab_sessions"),
      count(db,"lab_sessions")
    ]);
    document.getElementById("mainContent").innerHTML = `
      <div class="page-heading"><div><h1>Good morning, ${escapeHtml(profile.displayName || "Admin")}</h1><p>Here is what is happening across the laboratories today.</p></div><button class="primary-action" id="quickAdd">${icon("plus")}<span>Quick add</span></button></div>
      <div class="stats-grid">
        ${statCard("Total Students",students,"graduation-cap","Live")}
        ${statCard("Total Faculty",faculty,"users","Live")}
        ${statCard("Total Batches",batches,"layers","Live")}
        ${statCard("Laboratories",labs,"flask-conical","Live")}
        ${statCard("Lab PCs",pcs,"monitor","Live")}
        ${statCard("Active Sessions",active,"radio","Live")}
        ${statCard("Today's Attendance","0","clipboard-check","Live")}
        ${statCard("Pending Reports","0","file-clock","Live")}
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
      target.innerHTML = `<table class="data-table"><thead><tr><th>Name / ID</th><th>Details</th><th>Status</th><th>Actions</th></tr></thead><tbody>${rows.map((row) => `<tr><td><strong>${escapeHtml(row.name || row.displayName || row.pcNumber || row.id)}</strong></td><td>${escapeHtml(row.email || row.code || row.location || row.status || "—")}</td><td><span class="status-pill ${row.active === false ? "status-inactive" : "status-active"}">${row.active === false ? "Inactive" : "Active"}</span></td><td><button class="module-tab edit-row" data-id="${row.id}" data-name="${escapeHtml(row.name || row.displayName || "")}">Edit</button></td></tr>`).join("")}</tbody></table>`;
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

  function openQuickAdd() {
    openModal("Quick Add","<div class=\"full\"><label>Record type</label><select id=\"quickType\"><option value=\"students\">Student</option><option value=\"faculty\">Faculty</option><option value=\"batches\">Batch</option><option value=\"labs\">Laboratory</option><option value=\"lab_pcs\">PC</option></select></div>",async()=>{
      const mapping={students:"Student",faculty:"Faculty",batches:"Batch",labs:"Laboratory",lab_pcs:"PC"};
      const type=document.getElementById("quickType").value;
      await collectionView(type,mapping[type]);
    });
  }

  async function reports() {
    document.getElementById("mainContent").innerHTML=`<div class="page-heading"><div><h1>Reports</h1><p>Generate filtered attendance and marks exports.</p></div></div><div class="stats-grid"><div class="stat-card"><strong>CSV</strong><span>Attendance report</span><button class="primary-action mt-3" id="attendanceExport">${icon("download")}<span>Export</span></button></div><div class="stat-card"><strong>CSV</strong><span>Marks report</span><button class="primary-action mt-3" id="marksExport">${icon("download")}<span>Export</span></button></div></div>`;
    document.getElementById("attendanceExport").addEventListener("click",()=>exportAttendance([]));
    document.getElementById("marksExport").addEventListener("click",()=>exportMarks([]));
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
