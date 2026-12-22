import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, sendPasswordResetEmail, onAuthStateChanged, setPersistence, browserLocalPersistence, browserSessionPersistence, signOut } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore, doc, getDoc } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { firebaseConfig, isFirebaseConfigured } from "./firebase-config.js";

function authServices() {
  if (!isFirebaseConfigured()) return null;
  const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
  return { auth: getAuth(app), db: getFirestore(app) };
}

export async function getSessionRedirect() {
  const services = authServices();
  if (!services) return;
  onAuthStateChanged(services.auth, async (user) => {
    if (!user) return;
    const snap = await getDoc(doc(services.db, "users", user.uid));
    if (snap.exists() && snap.data().active !== false) {
      window.location.replace(`${snap.data().role}.html`);
    }
  });
}

if (document.getElementById("loginForm")) {
  if (window.lucide) lucide.createIcons();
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
