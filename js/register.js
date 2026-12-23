import { createUserWithEmailAndPassword, deleteUser } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { collection, doc, getDocs, serverTimestamp, writeBatch } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { auth, db, isFirebaseConfigured } from "./firebase-config.js";
import { escapeHtml } from "./utils.js";

const form = document.getElementById("registrationForm");
const alertBox = document.getElementById("registrationAlert");
const submitButton = document.getElementById("registerButton");

function showAlert(message, type = "danger") {
  alertBox.className = `alert alert-${type}`;
  alertBox.textContent = message;
}

function validateForm() {
  form.querySelectorAll("input, select").forEach((field) => field.setCustomValidity(""));
  const password = document.getElementById("password");
  const confirmation = document.getElementById("confirmPassword");
  const studentId = document.getElementById("studentId");
  studentId.value = studentId.value.trim().toUpperCase();

  if (!/^[A-Z0-9-]{3,32}$/.test(studentId.value)) {
    studentId.setCustomValidity("Use 3–32 letters, numbers or hyphens for your student ID.");
  }
  if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/.test(password.value)) {
    password.setCustomValidity("Use at least 8 characters, including upper- and lowercase letters and a number.");
  }
  if (password.value !== confirmation.value) {
    confirmation.setCustomValidity("The passwords do not match.");
  }
  if (!form.reportValidity()) return false;
  return true;
}

async function loadRegistrationBatches() {
  const select = document.getElementById("batchId");
  if (!isFirebaseConfigured() || !db) {
    select.innerHTML = '<option value="">Registration unavailable</option>';
    return;
  }
  try {
    const snapshot = await getDocs(collection(db, "registration_batches"));
    const batches = snapshot.docs
      .filter((item) => item.data().active === true)
      .map((item) => ({ id: item.id, ...item.data() }))
      .sort((left, right) => left.name.localeCompare(right.name));
    select.innerHTML = batches.length
      ? `<option value="">Select your batch</option>${batches.map((batch) => `<option value="${escapeHtml(batch.id)}">${escapeHtml(batch.name)} (${escapeHtml(batch.code)})</option>`).join("")}`
      : '<option value="">No batches are open for registration</option>';
  } catch (error) {
    console.error("Could not load registration batches.", error);
    select.innerHTML = '<option value="">Batches could not be loaded</option>';
    showAlert("Available batches could not be loaded. Please try again later or contact your administrator.");
  }
}

loadRegistrationBatches();

document.querySelectorAll("[data-toggle-password]").forEach((button) => {
  button.addEventListener("click", () => {
    const input = document.getElementById(button.dataset.togglePassword);
    input.type = input.type === "password" ? "text" : "password";
    button.setAttribute("aria-label", input.type === "password" ? "Show password" : "Hide password");
  });
});

document.getElementById("studentId").addEventListener("input", (event) => {
  event.target.value = event.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, "");
  event.target.setCustomValidity("");
});
document.getElementById("password").addEventListener("input", (event) => event.target.setCustomValidity(""));
document.getElementById("confirmPassword").addEventListener("input", (event) => event.target.setCustomValidity(""));

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  alertBox.className = "alert d-none";
  if (!validateForm()) return;
  if (!isFirebaseConfigured() || !auth || !db) {
    showAlert("Registration is temporarily unavailable because Firebase could not be initialized. Please try again later.");
    return;
  }

  const buttonLabel = submitButton.querySelector(".button-label");
  const spinner = submitButton.querySelector(".spinner-border");
  submitButton.disabled = true;
  buttonLabel.textContent = "Creating your account...";
  spinner.classList.remove("d-none");

  let credential;
  try {
    const fullName = document.getElementById("fullName").value.trim();
    const email = document.getElementById("email").value.trim();
    const studentId = document.getElementById("studentId").value.trim().toUpperCase();
    const department = document.getElementById("department").value.trim();
    const year = document.getElementById("year").value;
    const semester = document.getElementById("semester").value.trim();
    const batchId = document.getElementById("batchId").value.trim();
    const password = document.getElementById("password").value;

    credential = await createUserWithEmailAndPassword(auth, email, password);
    const authEmail = credential.user.email || email;
    const batch = writeBatch(db);
    const createdAt = serverTimestamp();
    batch.set(doc(db, "users", credential.user.uid), {
      role: "student",
      active: true,
      displayName: fullName,
      email: authEmail,
      batchId,
      createdAt
    });
    batch.set(doc(db, "students", credential.user.uid), {
      name: fullName,
      email: authEmail,
      studentId,
      department,
      year,
      semester,
      batchId,
      active: true,
      createdAt
    });
    batch.set(doc(db, "student_registration_ids", studentId), {
      uid: credential.user.uid,
      studentId,
      createdAt
    });
    await batch.commit();
    showAlert("Your student account is ready. Taking you to your dashboard...", "success");
    window.location.replace("student.html");
  } catch (error) {
    if (credential) {
      try {
        await deleteUser(credential.user);
      } catch (cleanupError) {
        console.error("Could not remove the incomplete Firebase Auth account after registration failed.", cleanupError);
        showAlert(`Student profile setup failed (${error.code || "unknown error"}), and the incomplete sign-in account could not be removed. Please contact your administrator before retrying.`);
        submitButton.disabled = false;
        buttonLabel.textContent = "Create student account";
        spinner.classList.add("d-none");
        return;
      }
    }

    if (error.code === "auth/email-already-in-use") {
      showAlert("An account already uses this email. Sign in instead or use Forgot password.");
    } else if (error.code === "auth/weak-password") {
      showAlert("Choose a stronger password with at least 8 characters, including upper- and lowercase letters and a number.");
    } else if (error.code === "permission-denied") {
      showAlert("The Student ID may already be registered, or the institution setup is incomplete. Check your details or contact your administrator.");
    } else if (error.code === "auth/invalid-email") {
      showAlert("Enter a valid email address.");
    } else {
      showAlert(`We could not complete registration (${error.code || "unknown error"}). Please check your details and try again.`);
    }
  } finally {
    if (submitButton.disabled) {
      submitButton.disabled = false;
      buttonLabel.textContent = "Create student account";
      spinner.classList.add("d-none");
    }
  }
});
