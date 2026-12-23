import { getApp, getApps, initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { connectAuthEmulator, getAuth } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { connectFirestoreEmulator, getFirestore } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

export const firebaseConfig = {
  apiKey: "AIzaSyD205Wx1FIvvxbf56Sqxpppov8nGgHA9_E",
  authDomain: "bvc-smart-solution.firebaseapp.com",
  projectId: "bvc-smart-solution",
  storageBucket: "bvc-smart-solution.firebasestorage.app",
  messagingSenderId: "311038154836",
  appId: "1:311038154836:web:3d697c3917888a1acd35c1"
};

export function isFirebaseConfigured() {
  return Object.values(firebaseConfig).every((value) =>
    typeof value === "string" && value.trim() !== "" && !value.startsWith("YOUR_")
  );
}

export const firebaseEmulatorEnabled = typeof window !== "undefined"
  && ["localhost", "127.0.0.1"].includes(window.location.hostname)
  && new URLSearchParams(window.location.search).get("emulator") === "1";

const isConfigured = isFirebaseConfigured();
const activeConfig = firebaseEmulatorEnabled
  ? { ...firebaseConfig, apiKey: "emulator-api-key", authDomain: "localhost", projectId: "demo-bvc-smart-solutions" }
  : firebaseConfig;
export const app = isConfigured
  ? (getApps().some(({ name }) => name === "[DEFAULT]") ? getApp() : initializeApp(activeConfig))
  : null;
export const auth = app ? getAuth(app) : null;
export const db = app ? getFirestore(app) : null;

if (firebaseEmulatorEnabled && auth && db) {
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  connectFirestoreEmulator(db, "127.0.0.1", 8080);
}
