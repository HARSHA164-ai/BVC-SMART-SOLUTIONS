import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { app, auth, db, isFirebaseConfigured } from "./firebase-config.js";

function showInitialLoader() {
  if (document.getElementById("workspaceLoader")) return;
  window.__workspaceLoaderStartedAt=performance.now();
  const loader=document.createElement("div");
  loader.id="workspaceLoader";
  loader.className="initial-loader";
  loader.setAttribute("role","status");
  loader.setAttribute("aria-label","Loading BVC Smart Solution");
  loader.innerHTML=`<div class="brand-loader"><div class="loader-logo">${document.createElement ? '<i data-lucide="graduation-cap"></i>' : ""}</div><h1>BVC SMART SOLUTION</h1><div class="progress-loader"><span class="progress-loader-status">Preparing your workspace...</span><div class="progress-loader-track"><span class="progress-loader-fill" id="workspaceLoaderFill"></span></div><div class="progress-loader-meta"><span id="workspaceLoaderDetail">Initializing secure workspace</span><strong id="workspaceLoaderPercent">0%</strong></div></div></div>`;
  document.body.prepend(loader);
  if(window.lucide)lucide.createIcons();
  const fill=document.getElementById("workspaceLoaderFill");
  const percent=document.getElementById("workspaceLoaderPercent");
  let progress=0;
  window.__workspaceLoaderTimer=window.setInterval(()=>{
    progress=Math.min(progress+5,100);
    if(fill)fill.style.width=`${progress}%`;
    if(percent)percent.textContent=`${progress}%`;
  },50);
}

function updateInitialLoader(progress,detail) {
  const fill=document.getElementById("workspaceLoaderFill");
  const percent=document.getElementById("workspaceLoaderPercent");
  const detailElement=document.getElementById("workspaceLoaderDetail");
  if(fill)fill.style.width=`${progress}%`;
  if(percent)percent.textContent=`${progress}%`;
  if(detailElement)detailElement.textContent=detail;
}

export function hideInitialLoader() {
  if(window.__workspaceLoaderTimer)window.clearInterval(window.__workspaceLoaderTimer);
  const loader=document.getElementById("workspaceLoader");
  if(!loader)return;
  const elapsed=performance.now()-(window.__workspaceLoaderStartedAt||0);
  const delay=Math.max(0,1500-elapsed);
  window.setTimeout(()=>{
    updateInitialLoader(100,"Workspace ready");
  },delay);
  window.setTimeout(()=>{
    loader.classList.add("is-hidden");
    window.setTimeout(()=>loader.remove(),250);
  },delay+300);
}

export function services() {
  if (!isFirebaseConfigured()) throw new Error("Firebase configuration is missing. Add your web app settings in js/firebase-config.js.");
  if (!app || !auth || !db) throw new Error("Firebase could not be initialized. Check js/firebase-config.js and reload.");
  return { app, auth, db };
}

export async function requireRole(expectedRole) {
  showInitialLoader();
  if (!isFirebaseConfigured()) {
    hideInitialLoader();
    document.body.innerHTML = `<main style="max-width:680px;margin:80px auto;padding:24px;font-family:Inter,sans-serif"><h1>Firebase setup required</h1><p>Configure <code>js/firebase-config.js</code> with credentials from Firebase Project Settings &gt; Your apps.</p></main>`;
    throw new Error("Firebase configuration missing");
  }
  let firebaseServices;
  try {
    firebaseServices = services();
  } catch (error) {
    hideInitialLoader();
    document.body.innerHTML = `<main style="max-width:680px;margin:80px auto;padding:24px;font-family:Inter,sans-serif"><h1>Unable to initialize secure workspace</h1><p id="firebaseInitializationError"></p><p>Check the Firebase web app settings in <code>js/firebase-config.js</code>, then retry.</p><button id="retryWorkspace" class="primary-action">Retry initialization</button></main>`;
    document.getElementById("firebaseInitializationError").textContent = error.message;
    document.getElementById("retryWorkspace").addEventListener("click",()=>window.location.reload());
    throw error;
  }
  const { auth, db } = firebaseServices;
  return new Promise((resolve, reject) => {
    onAuthStateChanged(auth, async (user) => {
      try{
      if (!user) {
        hideInitialLoader();
        window.location.replace("login.html");
        reject(new Error("Authentication required"));
        return;
      }
      updateInitialLoader(65,"Verifying role profile");
      const profile = await getDoc(doc(db, "users", user.uid));
      if (!profile.exists()) {
        hideInitialLoader();
        window.location.replace("login.html");
        reject(new Error("User profile missing"));
        return;
      }
      const data = profile.data();
      if (data.active === false) {
        await signOut(auth);
        hideInitialLoader();
        window.location.replace("login.html");
        reject(new Error("Account inactive"));
        return;
      }
      if (data.role !== expectedRole) {
        hideInitialLoader();
        window.location.replace(`${data.role}.html`);
        reject(new Error("Incorrect role"));
        return;
      }
      updateInitialLoader(90,"Loading authorized workspace");
      hideInitialLoader();
      resolve({ user, profile: data, auth, db });
      }catch(error){
        hideInitialLoader();
        reject(error);
      }
    });
  });
}
