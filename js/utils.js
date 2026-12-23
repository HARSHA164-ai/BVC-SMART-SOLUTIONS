export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#039;"
  }[char]));
}

export function csvEscape(value) {
  const raw = String(value ?? "");
  const text = /^[\u0000-\u0020]*[=+\-@]/.test(raw) ? `'${raw}` : raw;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function filterReportRows(rows, term) {
  const search = String(term ?? "").trim().toLowerCase();
  if (!search) return rows;
  return rows.filter((row) => Object.values(row).some((value) =>
    String(value ?? "").toLowerCase().includes(search)
  ));
}

export function createQrToken() {
  const bytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function hashQrToken(token) {
  if (!globalThis.crypto?.subtle) throw new Error("Secure QR hashing is unavailable in this browser.");
  const bytes = new TextEncoder().encode(token);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function trapDialogFocus(backdrop, onEscape) {
  const dialog = backdrop.querySelector('[role="dialog"]');
  if (!dialog) throw new Error("Accessible dialog markup is missing.");
  const previousFocus = document.activeElement;
  const focusableSelector = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  const focusable = () => [...dialog.querySelectorAll(focusableSelector)].filter((element) => !element.hidden);
  const onKeyDown = (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      onEscape();
      return;
    }
    if (event.key !== "Tab") return;
    const items = focusable();
    if (!items.length) {
      event.preventDefault();
      dialog.focus();
      return;
    }
    if (event.shiftKey && document.activeElement === items[0]) {
      event.preventDefault();
      items[items.length - 1].focus();
    } else if (!event.shiftKey && document.activeElement === items[items.length - 1]) {
      event.preventDefault();
      items[0].focus();
    }
  };
  document.addEventListener("keydown", onKeyDown);
  (focusable()[0] || dialog).focus();
  return () => {
    document.removeEventListener("keydown", onKeyDown);
    if (previousFocus instanceof HTMLElement && document.contains(previousFocus)) previousFocus.focus();
  };
}

export function downloadCsv(filename, headers, rows) {
  const content = buildCsvContent(headers, rows);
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

export function buildCsvContent(headers, rows) {
  return [headers, ...rows].map((row) => row.map(csvEscape).join(",")).join("\r\n");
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

export function confirmAction(message, options = {}) {
  const title = String(options.title || "Confirm action");
  const confirmLabel = String(options.confirmLabel || "Confirm");
  const cancelLabel = String(options.cancelLabel || "Cancel");
  const destructive = options.destructive !== false;
  return new Promise((resolve) => {
    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop-custom";
    backdrop.innerHTML = `<div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="confirmTitle"><div class="d-flex align-items-center gap-3 mb-3"><span class="stat-icon" style="color:${destructive ? "var(--danger)" : "var(--primary)"}">${icon("triangle-alert")}</span><h2 id="confirmTitle" class="mb-0">${escapeHtml(title)}</h2></div><p>${escapeHtml(message)}</p><div class="modal-actions"><button class="secondary-action" id="confirmCancel">${escapeHtml(cancelLabel)}</button><button class="primary-action" id="confirmAccept" style="${destructive ? "background:var(--danger);border-color:var(--danger)" : ""}"><span>${escapeHtml(confirmLabel)}</span></button></div></div>`;
    document.body.appendChild(backdrop);
    let stopFocusTrap;
    const close = (value) => {
      stopFocusTrap?.();
      backdrop.remove();
      resolve(value);
    };
    stopFocusTrap = trapDialogFocus(backdrop, () => close(false));
    backdrop.querySelector("#confirmCancel").addEventListener("click", () => close(false));
    backdrop.querySelector("#confirmAccept").addEventListener("click", () => close(true));
    backdrop.addEventListener("click", (event) => { if (event.target === backdrop) close(false); });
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
