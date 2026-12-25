/* ============================================================
   Login and Sign Up pages.

   IMPORTANT: these pages are DESIGN ONLY for now. They check
   that the form is filled in correctly, but they do not create
   or check real accounts, and nothing typed here is saved or
   sent anywhere. Real accounts will come from the store
   platform (Shopify or WooCommerce) when the site is connected.
   ============================================================ */

// The WhatsApp number comes from the admin panel settings
fetch("/api/store").then(function (res) { return res.json(); }).catch(function () {
  return fetch("../data/seed.json").then(function (res) { return res.json(); });
}).then(function (data) {
  document.querySelectorAll('[data-social="whatsapp"]').forEach(function (link) {
    link.href = "https://wa.me/" + data.settings.whatsapp + "?text=" + encodeURIComponent("Hello Intime, I want to order a watch.");
  });
}).catch(function () {});

/* ---------- Show / hide password ---------- */
document.querySelectorAll(".eye").forEach(function (button) {
  button.addEventListener("click", function () {
    const input = button.parentElement.querySelector("input");
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    button.innerHTML = show ? '<i class="fa-regular fa-eye-slash"></i>' : '<i class="fa-regular fa-eye"></i>';
    button.setAttribute("aria-label", show ? "Hide password" : "Show password");
  });
});

/* ---------- Password strength bar (sign up page only) ---------- */
const strength = document.getElementById("strength");
const form = document.getElementById("authForm");
const note = document.getElementById("authNote");

if (strength) {
  form.password.addEventListener("input", function () {
    const value = form.password.value;
    let score = 0;
    if (value.length >= 8) score++;
    if (/[A-Z]/.test(value) && /[a-z]/.test(value)) score++;
    if (/\d/.test(value)) score++;
    if (/[^A-Za-z0-9]/.test(value)) score++;
    strength.dataset.score = value ? score : "";
    strength.querySelector("b").textContent = value ? ["Too short", "Weak", "Okay", "Good", "Strong"][score] : "";
  });
}

/* ---------- Checking the form ---------- */
function setError(input, message) {
  const field = input.closest(".field");
  const box = field ? field.querySelector(".error") : document.getElementById("termsError");
  if (field) field.classList.toggle("bad", Boolean(message));
  if (box) box.textContent = message || "";
  return !message;
}

function checkField(input) {
  const value = input.value.trim();
  if (input.type === "checkbox") {
    return input.required && !input.checked ? setError(input, "Please tick this box to continue.") : setError(input, "");
  }
  if (input.required && !value) return setError(input, "This field is required.");
  if (input.name === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return setError(input, "Please enter a valid email address.");
  if (input.name === "phone" && !/^(\+44|0)7\d{9}$/.test(value.replace(/[\s-]/g, ""))) return setError(input, "Enter a UK mobile number like 07123 456789.");
  if (input.name === "password" && input.autocomplete === "new-password" && value.length < 8) return setError(input, "Use at least 8 characters.");
  if (input.name === "confirm" && value !== form.password.value) return setError(input, "The two passwords do not match.");
  return setError(input, "");
}

const inputs = form.querySelectorAll("input:not([name=remember])");
inputs.forEach(function (input) {
  input.addEventListener("blur", function () { checkField(input); });
  input.addEventListener("change", function () { if (input.type === "checkbox") checkField(input); });
});

form.addEventListener("submit", function (event) {
  event.preventDefault();
  let allGood = true;
  let firstBad = null;
  inputs.forEach(function (input) {
    if (!checkField(input)) { allGood = false; firstBad = firstBad || input; }
  });
  if (!allGood) {
    note.className = "auth-note";
    note.textContent = "";
    firstBad.focus();
    return;
  }
  // Design preview: nothing is sent or saved.
  note.className = "auth-note show";
  note.innerHTML = '<i class="fa-solid fa-circle-info"></i> The form is filled in correctly. This page is a design preview — real accounts will work once the store is connected.';
});

const forgot = document.getElementById("forgotLink");
if (forgot) {
  forgot.addEventListener("click", function (event) {
    event.preventDefault();
    note.className = "auth-note show";
    note.innerHTML = '<i class="fa-solid fa-circle-info"></i> Password reset will work once the store is connected.';
  });
}
