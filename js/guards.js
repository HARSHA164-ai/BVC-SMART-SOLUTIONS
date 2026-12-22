import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore, doc, getDoc } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { firebaseConfig, isFirebaseConfigured } from "./firebase-config.js";

let app;
export function services() {
  if (!isFirebaseConfigured()) throw new Error("Firebase configuration is missing. Add your web app settings in js/firebase-config.js.");
  app ||= getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
  return { app, auth: getAuth(app), db: getFirestore(app) };
}

export async function requireRole(expectedRole) {
  if (!isFirebaseConfigured()) {
    document.body.innerHTML = `<main style="max-width:680px;margin:80px auto;padding:24px;font-family:Inter,sans-serif"><h1>Firebase setup required</h1><p>Configure <code>js/firebase-config.js</code> with credentials from Firebase Project Settings &gt; Your apps.</p></main>`;
    throw new Error("Firebase configuration missing");
  }
  const { auth, db } = services();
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
