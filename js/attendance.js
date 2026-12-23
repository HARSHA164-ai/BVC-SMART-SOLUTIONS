import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { auth, db, isFirebaseConfigured } from "./firebase-config.js";
import { doc, getDoc, runTransaction, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { hashQrToken } from "./utils.js";

if(window.lucide)lucide.createIcons();
const message=document.getElementById("checkinMessage");
const button=document.getElementById("checkinButton");
const params=new URLSearchParams(location.search);
const sessionId=params.get("sessionId");
const fragmentParams=new URLSearchParams(location.hash.slice(1));
const token=fragmentParams.get("token")||params.get("token");

if(!isFirebaseConfigured()){message.textContent="Firebase setup is required. Configure js/firebase-config.js before using QR check-in."}
else if(!sessionId||!token){message.textContent="Invalid or incomplete attendance QR code."}
else{
  onAuthStateChanged(auth,async(user)=>{
    if(!user){message.textContent="Sign in as a student to complete attendance.";button.textContent="Go to login";button.classList.remove("d-none");button.onclick=()=>location.href="login.html";return}
    try{
      const profile=await getDoc(doc(db,"users",user.uid));
      if(!profile.exists()||profile.data().role!=="student"||profile.data().active===false){
        message.textContent="Sign in with an active student account to complete attendance.";
        return;
      }
      message.textContent="QR token detected. Firestore will validate the session, batch, expiry and duplicate state.";
      button.classList.remove("d-none");
    }catch(error){
      message.textContent=error.message||"Your student account could not be verified.";
    }
  });
  button.addEventListener("click",async()=>{
    button.disabled=true;button.textContent="Submitting...";
    try{
      const tokenHash=await hashQrToken(token);
      await runTransaction(db,async(tx)=>{
        const studentRef=doc(db,"students",auth.currentUser.uid);
        const sessionRef=doc(db,"lab_sessions",sessionId);
        const attendanceRef=doc(db,"attendance",`${sessionId}_${auth.currentUser.uid}`);
        const [studentSnap,sessionSnap,attendanceSnap]=await Promise.all([
          tx.get(studentRef),tx.get(sessionRef),tx.get(attendanceRef)
        ]);
        if(!studentSnap.exists())throw new Error("Student profile not found.");
        if(!sessionSnap.exists())throw new Error("Session not found.");
        if(attendanceSnap.exists())throw new Error("Attendance has already been recorded for this session.");
        const student=studentSnap.data();
        const session=sessionSnap.data();
        if(student.active===false)throw new Error("This student account is inactive.");
        if(student.batchId!==session.batchId)throw new Error("You are not enrolled in this batch.");
        if(session.status!=="active")throw new Error("This lab session is closed.");
        if(session.endAt?.toMillis?.()<=Date.now())throw new Error("This lab session has ended.");
        tx.set(attendanceRef,{
          sessionId,studentUid:auth.currentUser.uid,studentId:student.studentId||"",
          studentName:student.name||auth.currentUser.displayName||"",batchId:student.batchId,
          facultyUid:session.facultyUid,status:"present",source:"qr",
          recordedAt:serverTimestamp(),tokenHash
        });
      });
      message.textContent="Attendance recorded successfully.";
      button.textContent="Checked in";button.classList.remove("d-none");
    }catch(error){
      message.textContent=error.code==="permission-denied"
        ? "The QR is invalid, expired, outside your batch, or the session is closed."
        : error.message||"Attendance could not be recorded.";
      button.disabled=false;button.textContent="Try again";
    }
  });
}
