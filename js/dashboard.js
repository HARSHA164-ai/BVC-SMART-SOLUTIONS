import { logout } from "./auth.js";
import { escapeHtml, icon } from "./utils.js";

export function renderShell(role, profile, sections, content) {
  const labels = { admin:"Administrator", faculty:"Faculty", student:"Student" };
  const navItems = sections.map((section) => ({
    id: section.id, label: section.label, icon: section.icon
  }));
  document.getElementById("appShell").innerHTML = `
    <div class="app-layout">
      <aside class="sidebar" id="sidebar">
        <div class="sidebar-brand">
          <div class="brand-mark">${icon("graduation-cap")}</div>
          <div><strong>BVC SMART</strong><strong>SOLUTION</strong><span>${labels[role]} Portal</span></div>
        </div>
        <ul class="nav-list">
          ${navItems.map((item, index) => `<li><button class="nav-link-app ${index === 0 ? "active" : ""}" data-section="${item.id}" ${index === 0 ? 'aria-current="page"' : ""}>${icon(item.icon)}<span>${escapeHtml(item.label)}</span></button></li>`).join("")}
        </ul>
        <div class="sidebar-footer"><button id="logoutButton" class="logout-button">${icon("log-out")}<span>Sign out</span></button></div>
      </aside>
      <main class="main-area">
        <header class="topbar">
          <button class="mobile-menu" id="mobileMenu" type="button" aria-label="Open navigation menu" aria-expanded="false" aria-controls="sidebar">${icon("menu")}</button>
          <div class="topbar-search">${icon("search")}<input id="globalSearch" placeholder="Search workspace..."></div>
          <div class="user-menu"><div class="avatar">${escapeHtml((profile.displayName || profile.email || "U").charAt(0).toUpperCase())}</div><div class="user-copy"><strong>${escapeHtml(profile.displayName || "User")}</strong><span>${labels[role]}</span></div></div>
        </header>
        <div class="content" id="mainContent">${content}</div>
      </main>
    </div>
    <div id="contentOverlay" aria-hidden="true"></div>`;
  if (window.lucide) lucide.createIcons();
  const mainContent = document.getElementById("mainContent");
  const globalSearch = document.getElementById("globalSearch");
  const applyGlobalSearch = () => {
    const term = globalSearch.value.trim().toLowerCase();
    const userSearch = mainContent.querySelector("#userSearch");
    if (userSearch) {
      userSearch.value = term;
      userSearch.dispatchEvent(new Event("input", { bubbles: true }));
    }
    mainContent.querySelectorAll(".data-table tbody tr").forEach((row) => {
      if (row.closest("#userTable")) return;
      row.style.display = !term || row.textContent.toLowerCase().includes(term) ? "" : "none";
    });
  };
  globalSearch.setAttribute("aria-label", "Search the current dashboard section");
  globalSearch.addEventListener("input", applyGlobalSearch);
  let iconUpdateQueued = false;
  const contentObserver = new MutationObserver(() => {
    applyGlobalSearch();
    if (iconUpdateQueued || !window.lucide) return;
    iconUpdateQueued = true;
    requestAnimationFrame(() => {
      iconUpdateQueued = false;
      lucide.createIcons();
    });
  });
  contentObserver.observe(mainContent, { childList: true, subtree: true });
  document.getElementById("logoutButton").addEventListener("click", logout);
  const sidebar=document.getElementById("sidebar");
  const menuButton=document.getElementById("mobileMenu");
  const overlay=document.getElementById("contentOverlay");
  const closeMenu=(restoreFocus=false)=>{
    sidebar.classList.remove("open");
    overlay.className="";
    overlay.setAttribute("aria-hidden","true");
    document.body.classList.remove("sidebar-open");
    menuButton.setAttribute("aria-expanded","false");
    menuButton.setAttribute("aria-label","Open navigation menu");
    if(restoreFocus)menuButton.focus();
  };
  const openMenu=()=>{
    sidebar.classList.add("open");
    overlay.className="content-overlay";
    overlay.setAttribute("aria-hidden","false");
    document.body.classList.add("sidebar-open");
    menuButton.setAttribute("aria-expanded","true");
    menuButton.setAttribute("aria-label","Close navigation menu");
    sidebar.querySelector(".nav-link-app")?.focus();
  };
  menuButton.addEventListener("click",()=>{
    if(sidebar.classList.contains("open"))closeMenu();
    else openMenu();
  });
  overlay.addEventListener("click", () => {
    closeMenu(true);
  });
  document.addEventListener("keydown",(event)=>{
    if(event.key==="Escape"&&sidebar.classList.contains("open"))closeMenu(true);
  });
  document.querySelectorAll(".nav-link-app").forEach((button) => {
    button.addEventListener("click", () => {
      document.querySelectorAll(".nav-link-app").forEach((item) => item.classList.remove("active"));
      button.classList.add("active");
      document.querySelectorAll(".nav-link-app").forEach((item)=>item.removeAttribute("aria-current"));
      button.setAttribute("aria-current","page");
      const section = sections.find((item) => item.id === button.dataset.section);
      if (section?.render) section.render();
      closeMenu();
    });
  });
}

export function statCard(title, value, iconName, trend = "") {
  return `<article class="stat-card"><div class="stat-top"><div class="stat-icon">${icon(iconName)}</div><span class="trend">${escapeHtml(trend)}</span></div><strong>${escapeHtml(value)}</strong><span>${escapeHtml(title)}</span></article>`;
}
