const firebaseConfig = {
  apiKey: "AIzaSyD205Wx1FIvvxbf56Sqxpppov8nGgHA9_E",
  authDomain: "bvc-smart-solution.firebaseapp.com",
  projectId: "bvc-smart-solution",
  storageBucket: "bvc-smart-solution.firebasestorage.app",
  messagingSenderId: "311038154836",
  appId: "1:311038154836:web:3d697c3917888a1acd35c1"
};

export function isFirebaseConfigured() {
  return !Object.values(firebaseConfig).some((value) => typeof value === "string" && value.startsWith("YOUR_"));
}
