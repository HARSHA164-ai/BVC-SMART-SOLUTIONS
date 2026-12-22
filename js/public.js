const menuButton = document.querySelector(".public-menu-toggle");
const navLinks = document.getElementById("publicNavLinks");

if (window.lucide) lucide.createIcons();
document.querySelectorAll("[data-current-year]").forEach((element) => {
  element.textContent = new Date().getFullYear();
});

const publicLoader = document.getElementById("publicLoader");
if (publicLoader) {
  window.setTimeout(() => {
    publicLoader.classList.add("public-loader-hidden");
    publicLoader.addEventListener("transitionend", () => publicLoader.remove(), { once: true });
    window.setTimeout(() => publicLoader.remove(), 600);
  }, 1500);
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
