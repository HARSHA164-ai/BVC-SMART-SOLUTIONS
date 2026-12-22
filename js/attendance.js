import { initializeApp,getApps } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth,onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { firebaseConfig,isFirebaseConfigured } from "./firebase-config.js";
import { getFirestore, doc, getDoc, runTransaction, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

if(window.lucide)lucide.createIcons();
const message=document.getElementById("checkinMessage");
const button=document.getElementById("checkinButton");
const params=new URLSearchParams(location.search);
const sessionId=params.get("sessionId");
const token=params.get("token");

if(!isFirebaseConfigured()){message.textContent="Firebase setup is required. Configure js/firebase-config.js before using QR check-in."}
else if(!sessionId||!token){message.textContent="Invalid or incomplete attendance QR code."}
else{
  const app=getApps().length?getApps()[0]:initializeApp(firebaseConfig);
  const auth=getAuth(app);
  const db=getFirestore(app);
  onAuthStateChanged(auth,(user)=>{
    if(!user){message.textContent="Sign in as a student to complete attendance.";button.textContent="Go to login";button.classList.remove("d-none");button.onclick=()=>location.href="login.html";return}
    message.textContent="Secure token detected. Confirm your check-in.";
    button.classList.remove("d-none");
  });
  button.addEventListener("click",async()=>{
    button.disabled=true;button.textContent="Submitting...";
    try{
      await runTransaction(db,async(tx)=>{
        const sessionRef=doc(db,"lab_sessions",sessionId);
        const studentRef=doc(db,"students",auth.currentUser.uid);
        const attendanceRef=doc(db,"attendance",`${sessionId}_${auth.currentUser.uid}`);
        const [sessionSnap,studentSnap,attendanceSnap]=await Promise.all([
          tx.get(sessionRef),tx.get(studentRef),tx.get(attendanceRef)
        ]);
        if(!sessionSnap.exists())throw new Error("Session not found.");
        if(attendanceSnap.exists())throw new Error("Attendance has already been recorded for this session.");
        const session=sessionSnap.data();
        if(session.status!=="active")throw new Error("This lab session is closed.");
        if(!studentSnap.exists())throw new Error("Student profile not found.");
        const student=studentSnap.data();
        if(student.active===false)throw new Error("This student account is inactive.");
        if(student.batchId!==session.batchId)throw new Error("You are not enrolled in this batch.");
        if(session.qrNonce!==token)throw new Error("Invalid or refreshed QR token.");
        if(!session.expiresAt||session.expiresAt.toMillis()<=Date.now())throw new Error("This QR token has expired.");
        tx.set(attendanceRef,{
          sessionId,studentUid:auth.currentUser.uid,studentId:student.studentId||"",
          studentName:student.name||auth.currentUser.displayName||"",batchId:session.batchId,
          facultyUid:session.facultyUid,status:"present",source:"qr",
          recordedAt:serverTimestamp(),qrNonce:token
        });
      });
      message.textContent="Attendance recorded successfully.";
      button.textContent="Checked in";button.classList.remove("d-none");
    }catch(error){
      message.textContent=error.message||"Attendance could not be recorded.";
      button.disabled=false;button.textContent="Try again";
    }
  });
}
