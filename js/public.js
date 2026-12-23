const menuButton = document.querySelector(".public-menu-toggle");
const navLinks = document.getElementById("publicNavLinks");

if (window.lucide) lucide.createIcons();
document.querySelectorAll("[data-current-year]").forEach((element) => {
  element.textContent = new Date().getFullYear();
});

const publicLoader = document.getElementById("publicLoader");
if (publicLoader) {
  const fill = document.getElementById("publicLoaderFill");
  const percent = document.getElementById("publicLoaderPercent");
  const detail = document.getElementById("publicLoaderDetail");
  const startedAt = performance.now();
  let progress = 0;
  const timer = window.setInterval(() => {
    progress = Math.min(progress + 4, 100);
    fill.style.width = `${progress}%`;
    percent.textContent = `${progress}%`;
    detail.textContent = progress < 35
      ? "Loading application resources"
      : progress < 75
        ? "Preparing public pages"
        : "Finalizing workspace";
    if (progress >= 100) window.clearInterval(timer);
  }, 60);
  window.setTimeout(() => {
    const elapsed = performance.now() - startedAt;
    if (elapsed < 1500) {
      window.setTimeout(finishPublicLoader, 1500 - elapsed);
    } else {
      finishPublicLoader();
    }
  }, 1500);

  function finishPublicLoader() {
    progress = 100;
    fill.style.width = "100%";
    percent.textContent = "100%";
    detail.textContent = "Ready";
    publicLoader.classList.add("public-loader-hidden");
    publicLoader.addEventListener("transitionend", () => publicLoader.remove(), { once: true });
    window.setTimeout(() => publicLoader.remove(), 600);
  }
}

if (menuButton && navLinks) {
  const closeMenu = () => {
    navLinks.classList.remove("open");
    menuButton.setAttribute("aria-expanded", "false");
    menuButton.setAttribute("aria-label", "Open navigation menu");
  };

  menuButton.addEventListener("click", () => {
    const isOpen = navLinks.classList.toggle("open");
    menuButton.setAttribute("aria-expanded", String(isOpen));
    menuButton.setAttribute("aria-label", isOpen ? "Close navigation menu" : "Open navigation menu");
  });

  navLinks.querySelectorAll("a").forEach((link) => link.addEventListener("click", closeMenu));
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeMenu();
  });
  window.addEventListener("resize", () => {
    if (window.innerWidth > 760) closeMenu();
  });
}
