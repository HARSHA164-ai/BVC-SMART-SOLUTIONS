import { signInWithEmailAndPassword, sendPasswordResetEmail, onAuthStateChanged, setPersistence, browserLocalPersistence, browserSessionPersistence, signOut } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { auth, db, isFirebaseConfigured } from "./firebase-config.js";

function authServices() {
  if (!isFirebaseConfigured() || !auth || !db) return null;
  return { auth, db };
}

export async function getSessionRedirect() {
  const services = authServices();
  if (!services) throw new Error("Firebase configuration is missing. Add your project settings in js/firebase-config.js.");
  return new Promise((resolve, reject) => {
    let unsubscribe = () => {};
    unsubscribe = onAuthStateChanged(services.auth, async (user) => {
      unsubscribe();
      if (!user) {
        resolve(false);
        return;
      }
      try {
        const snap = await getDoc(doc(services.db, "users", user.uid));
        const role = snap.exists() ? snap.data().role : null;
        if (snap.exists() && snap.data().active !== false && ["admin", "faculty", "student"].includes(role)) {
          window.location.replace(`${role}.html`);
          resolve(true);
          return;
        }
        resolve(false);
      } catch (error) {
        reject(error);
      }
    }, reject);
  });
}

if (document.getElementById("loginForm")) {
  window.__bvcLoginModuleReady = true;
  clearTimeout(window.__bvcLoginModuleTimeout);
  if (window.lucide) lucide.createIcons();
  if (!authServices()) {
    const alert = document.getElementById("loginAlert");
    alert.className = "alert alert-danger";
    alert.textContent = "Firebase could not be initialized. Check the project settings in js/firebase-config.js and reload.";
  }
  document.getElementById("togglePassword").addEventListener("click", () => {
    const input = document.getElementById("password");
    input.type = input.type === "password" ? "text" : "password";
  });
  document.getElementById("forgotPassword").addEventListener("click", async () => {
    const email = document.getElementById("email").value.trim();
    const alert = document.getElementById("loginAlert");
    if (!email) {
      alert.className = "alert alert-warning";
      alert.textContent = "Enter your email address first.";
      return;
    }
    try {
      const services = authServices();
      if (!services) throw new Error("Firebase is not configured.");
      await sendPasswordResetEmail(services.auth, email);
      alert.className = "alert alert-success";
      alert.textContent = "Password reset email sent.";
    } catch (error) {
      alert.className = "alert alert-danger";
      alert.textContent = error.message;
    }
  });
  document.getElementById("loginForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = document.getElementById("loginButton");
    const alert = document.getElementById("loginAlert");
    const label = button.querySelector(".button-label");
    const spinner = button.querySelector(".spinner-border");
    button.disabled = true; label.classList.add("d-none"); spinner.classList.remove("d-none");
    alert.className = "alert d-none";
    try {
      const services = authServices();
      if (!services) throw new Error("Firebase configuration is missing. Add your project settings in js/firebase-config.js.");
      await setPersistence(services.auth, document.getElementById("remember").checked ? browserLocalPersistence : browserSessionPersistence);
      const credential = await signInWithEmailAndPassword(services.auth, document.getElementById("email").value.trim(), document.getElementById("password").value);
      const snap = await getDoc(doc(services.db, "users", credential.user.uid));
      if (!snap.exists()) throw new Error("No role profile is assigned to this account.");
      const profile = snap.data();
      if (profile.active === false) throw new Error("This account has been deactivated.");
      if (!["admin","faculty","student"].includes(profile.role)) throw new Error("This account has no valid application role.");
      window.location.replace(`${profile.role}.html`);
    } catch (error) {
      alert.className = "alert alert-danger";
      alert.textContent = error.code === "auth/invalid-credential" ? "Email or password is incorrect." : error.message;
    } finally {
      button.disabled = false; label.classList.remove("d-none"); spinner.classList.add("d-none");
    }
  });
}

export async function logout() {
  const services = authServices();
  if (services) await signOut(services.auth);
  window.location.replace("login.html");
}
