import { getApp, getApps, initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyD205Wx1FIvvxbf56Sqxpppov8nGgHA9_E",
  authDomain: "bvc-smart-solution.firebaseapp.com",
  projectId: "bvc-smart-solution",
  storageBucket: "bvc-smart-solution.firebasestorage.app",
  messagingSenderId: "311038154836",
  appId: "1:311038154836:web:3d697c3917888a1acd35c1"
};

export { firebaseConfig };

export function isFirebaseConfigured() {
  return Object.values(firebaseConfig).every((value) =>
    typeof value === "string" && value.trim() !== "" && !value.startsWith("YOUR_")
  );
}

const isConfigured = isFirebaseConfigured();
export const app = isConfigured
  ? (getApps().some(({ name }) => name === "[DEFAULT]") ? getApp() : initializeApp(firebaseConfig))
  : null;
export const auth = app ? getAuth(app) : null;
export const db = app ? getFirestore(app) : null;
