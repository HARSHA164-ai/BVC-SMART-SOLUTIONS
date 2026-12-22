import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { app, auth, db, isFirebaseConfigured } from "./firebase-config.js";

export function services() {
  if (!isFirebaseConfigured()) throw new Error("Firebase configuration is missing. Add your web app settings in js/firebase-config.js.");
  if (!app || !auth || !db) throw new Error("Firebase could not be initialized. Check js/firebase-config.js and reload.");
  return { app, auth, db };
}

export async function requireRole(expectedRole) {
  if (!isFirebaseConfigured()) {
    document.body.innerHTML = `<main style="max-width:680px;margin:80px auto;padding:24px;font-family:Inter,sans-serif"><h1>Firebase setup required</h1><p>Configure <code>js/firebase-config.js</code> with credentials from Firebase Project Settings &gt; Your apps.</p></main>`;
    throw new Error("Firebase configuration missing");
  }
  let firebaseServices;
  try {
    firebaseServices = services();
  } catch (error) {
    document.body.innerHTML = `<main style="max-width:680px;margin:80px auto;padding:24px;font-family:Inter,sans-serif"><h1>Unable to initialize secure workspace</h1><p id="firebaseInitializationError"></p><p>Check the Firebase web app settings in <code>js/firebase-config.js</code>, then reload.</p></main>`;
    document.getElementById("firebaseInitializationError").textContent = error.message;
    throw error;
  }
  const { auth, db } = firebaseServices;
  return new Promise((resolve, reject) => {
    onAuthStateChanged(auth, async (user) => {
      if (!user) {
        window.location.replace("login.html");
        reject(new Error("Authentication required"));
        return;
      }
      const profile = await getDoc(doc(db, "users", user.uid));
      if (!profile.exists()) {
        window.location.replace("login.html");
        reject(new Error("User profile missing"));
        return;
      }
      const data = profile.data();
      if (data.active === false) {
        await auth.signOut();
        window.location.replace("login.html");
        reject(new Error("Account inactive"));
        return;
      }
      if (data.role !== expectedRole) {
        window.location.replace(`${data.role}.html`);
        reject(new Error("Incorrect role"));
        return;
      }
      resolve({ user, profile: data, auth, db });
    });
  });
}
