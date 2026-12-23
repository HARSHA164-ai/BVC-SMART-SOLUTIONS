export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#039;"
  }[char]));
}

export function csvEscape(value) {
  const text = String(value ?? "");
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function downloadCsv(filename, headers, rows) {
  const content = [headers, ...rows].map((row) => row.map(csvEscape).join(",")).join("\r\n");
  const blob = new Blob(["\uFEFF" + content], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.hidden = true;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function toast(message, type = "success") {
  const container = document.getElementById("toastContainer");
  if (!container) return;
  const item = document.createElement("div");
  item.className = `toast show text-bg-${type === "error" ? "danger" : type === "warning" ? "warning" : "success"}`;
  item.innerHTML = `<div class="toast-body">${escapeHtml(message)}</div>`;
  container.appendChild(item);
  setTimeout(() => item.remove(), 4200);
}

export function confirmAction(message) {
  return new Promise((resolve) => {
    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop-custom";
    backdrop.innerHTML = `<div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="confirmTitle"><div class="d-flex align-items-center gap-3 mb-3"><span class="stat-icon" style="color:var(--danger)">${icon("triangle-alert")}</span><h2 id="confirmTitle" class="mb-0">Confirm action</h2></div><p>${escapeHtml(message)}</p><div class="modal-actions"><button class="secondary-action" id="confirmCancel">Cancel</button><button class="primary-action" id="confirmAccept" style="background:var(--danger);border-color:var(--danger)"><span>End Session</span></button></div></div>`;
    document.body.appendChild(backdrop);
    const close = (value) => {
      backdrop.remove();
      resolve(value);
    };
    backdrop.querySelector("#confirmCancel").addEventListener("click", () => close(false));
    backdrop.querySelector("#confirmAccept").addEventListener("click", () => close(true));
    backdrop.addEventListener("click", (event) => { if (event.target === backdrop) close(false); });
    backdrop.querySelector("#confirmAccept").focus();
  });
}

export function formatDate(value) {
  if (!value) return "—";
  const date = value?.toDate ? value.toDate() : new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString();
}

export function icon(name, size = 18) {
  return `<i data-lucide="${name}" style="width:${size}px;height:${size}px"></i>`;
}
