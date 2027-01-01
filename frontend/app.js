"use strict";
const CFG = window.CCF_CONFIG || { phone: "", apiBase: "" };
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const inr = n => "₹" + Math.round(n).toLocaleString("en-IN");
const timeoutSignal = ms => (typeof AbortSignal !== "undefined" && AbortSignal.timeout)
  ? AbortSignal.timeout(ms) : undefined;

const SERVICES = [
  { name: "Daily Finance", icon: "📅", desc: "Quick daily amounts for short-term needs with simple repayment.", amt: "From ₹5,000", tag: "Daily" },
  { name: "Weekly Finance", icon: "🗓️", desc: "Flexible weekly plans for regular needs with easy repayment.", amt: "₹10,000 – ₹20,000", tag: "Weekly" },
  { name: "Monthly Finance", icon: "💰", desc: "Larger monthly finance with clear, considered terms.", amt: "Up to ₹1,00,000", tag: "Monthly" },
  { name: "Bike EMI", icon: "🏍️", desc: "Easy bike finance with EMI and flexible duration.", amt: "Up to 60 Months", tag: "EMI" },
  { name: "Gold Loan", icon: "🪙", desc: "Loan against your gold jewellery with clear terms & quick process.", amt: "Against Gold Jewellery", tag: "Gold", page: "gold" },
  { name: "Silver Loan", icon: "🥈", desc: "Loan against silver articles with simple process.", amt: "Against Silver Articles", tag: "Silver", page: "silver" }
];

/* ---------- Navigation ---------- */
function showPage(page) {
  $$(".page").forEach(p => p.classList.toggle("active", p.id === "page-" + page));
  $$(".bottomnav button").forEach(b => b.classList.toggle("active",
    b.dataset.nav === page || ((page === "gold" || page === "silver") && b.dataset.nav === "services")));
  $$(".topnav a").forEach(a => a.classList.toggle("active",
    a.dataset.nav === page || ((page === "gold" || page === "silver") && a.dataset.nav === "services")));
  window.scrollTo({ top: 0, behavior: "smooth" });
  location.hash = page;
}
document.addEventListener("click", e => {
  const nav = e.target.closest ? e.target.closest("[data-nav]") : null;
  if (nav) {
    e.preventDefault();
    showPage(nav.dataset.nav);
    if (nav.dataset.service) preselectService(nav.dataset.service, false);
    return;
  }
  const apply = e.target.closest ? e.target.closest("[data-apply]") : null;
  if (apply) preselectService(apply.dataset.apply, true);
});
function preselectService(name, go) {
  const sel = $('#enquiryForm select[name="service"]');
  if (sel) sel.value = name;
  if (go) showPage("enquiry");
}
if (["home","services","enquiry","profile","gold","silver"].includes(location.hash.slice(1)))
  showPage(location.hash.slice(1));

/* ---------- Service cards ---------- */
$("#homeCards").innerHTML = SERVICES.map(s => `
  <button type="button" class="f-card" data-${s.page ? `nav="${s.page}"` : `apply="${s.name}"`}>
    <span class="f-icon">${s.icon}</span>
    <span><h3>${s.name}</h3><p>${s.desc}</p>
    <span class="f-amt">${s.amt}</span><span class="f-more">Learn More →</span></span>
  </button>`).join("");
$("#serviceList").innerHTML = SERVICES.map(s => `
  <div class="s-card">
    <span class="f-icon">${s.icon}</span>
    <div class="grow"><h3>${s.name}</h3><p>${s.desc}</p>
    <span class="f-amt">${s.amt}</span><span class="s-tag">${s.tag}</span></div>
    <button type="button" class="btn btn-gold" data-${s.page ? `nav="${s.page}"` : `apply="${s.name}"`}>Apply →</button>
  </div>`).join("");

/* ---------- Live gold & silver rates ---------- */
const FALLBACK = { gold24: 12726, gold22: 11665, silverG: 165, silverKg: 165000, live: false };
let rates = { ...FALLBACK };
function paintRates() {
  $$('[data-rate="gold24"]').forEach(el => el.textContent = inr(rates.gold24));
  $$('[data-rate="gold22"]').forEach(el => el.textContent = inr(rates.gold22));
  $$('[data-rate="silverG"]').forEach(el => el.textContent = inr(rates.silverG));
  $$('[data-rate="silverKg"]').forEach(el => el.textContent = inr(rates.silverKg) + " / kg");
  const note = $("#ratesNote");
  if (rates.live) {
    note.innerHTML = `Live indicative rates for Hyderabad, updated ${rates.updated || "just now"} · Source: <a href="https://vittarq.com" target="_blank" rel="noopener">Vittarq</a>. Final loan value is confirmed after verification.`;
    $("#liveBadge").textContent = "● LIVE";
  } else {
    note.textContent = "Showing last known Hyderabad rates (26 Dec 2026). Live rates will refresh automatically when available. Final loan value is confirmed after verification.";
    $("#liveBadge").textContent = "● LAST KNOWN";
  }
  calcGold(); calcSilver();
}
async function fetchRates() {
  // 1) Own Python backend, if configured/reachable. 2) Free public source.
  const urls = [];
  if (CFG.apiBase) urls.push(CFG.apiBase.replace(/\/$/, "") + "/api/rates");
  urls.push("https://vittarq.com/api/public/rates");
  for (const url of urls) {
    try {
      const r = await fetch(url, { signal: timeoutSignal(8000) });
      if (!r.ok) continue;
      const d = await r.json();
      const g = d.gold || {}, s = d.silver || {};
      const gold24 = g.price_per_gram_24k, gold22 = g.price_per_gram_22k;
      const silverG = s.price_per_gram, silverKg = s.price_per_kg;
      if (gold24 > 1000 && silverG > 10) {
        rates = { gold24, gold22: gold22 || gold24 * 22 / 24, silverG,
                  silverKg: silverKg || silverG * 1000, live: true,
                  updated: d.updated_at ? new Date(d.updated_at).toLocaleString("en-IN",
                    { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "" };
        paintRates(); return;
      }
    } catch (_) { /* try next source, else fallback stays */ }
  }
  paintRates();
}
fetchRates();
setInterval(fetchRates, 5 * 60 * 1000); // refresh every 5 minutes

/* ---------- Calculators (estimate = 75% of metal value) ---------- */
const LTV = 0.75;
let goldKarat = 22;
$("#goldPurity").addEventListener("click", e => {
  const b = e.target.closest ? e.target.closest("[data-karat]") : null; if (!b) return;
  goldKarat = +b.dataset.karat;
  $$("#goldPurity button").forEach(x => x.classList.toggle("active", x === b));
  calcGold();
});
function calcGold() {
  const w = parseFloat($("#goldWeight").value) || 0;
  const rate = goldKarat === 24 ? rates.gold24 : rates.gold22;
  $("#goldEstimate").textContent = inr(w * rate * LTV);
  $("#goldEstimateNote").textContent = w > 0
    ? `${w}g × ${inr(rate)}/g (${goldKarat}K) — estimate only`
    : "Enter weight to calculate";
}
function calcSilver() {
  const w = parseFloat($("#silverWeight").value) || 0;
  $("#silverEstimate").textContent = inr(w * rates.silverG * LTV);
  $("#silverEstimateNote").textContent = w > 0
    ? `${w}g × ${inr(rates.silverG)}/g — estimate only`
    : "Enter weight to calculate";
}
$("#goldWeight").addEventListener("input", calcGold);
$("#silverWeight").addEventListener("input", calcSilver);

/* ---------- Backend API with graceful offline fallback ---------- */
async function api(path, opts = {}) {
  const base = (CFG.apiBase || "").replace(/\/$/, "");
  const token = localStorage.getItem("ccf_token");
  const r = await fetch(base + path, {
    ...opts,
    headers: { "Content-Type": "application/json",
               ...(token ? { Authorization: "Bearer " + token } : {}), ...(opts.headers || {}) },
    signal: timeoutSignal(8000)
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.detail || "Something went wrong. Please try again.");
  return d;
}
const localDB = {
  get users() { return JSON.parse(localStorage.getItem("ccf_users") || "{}"); },
  set users(v) { localStorage.setItem("ccf_users", JSON.stringify(v)); },
  get enquiries() { return JSON.parse(localStorage.getItem("ccf_enquiries") || "[]"); },
  set enquiries(v) { localStorage.setItem("ccf_enquiries", JSON.stringify(v)); }
};
async function sha256(text) {
  if (crypto?.subtle) {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
  }
  let h = 0; // fallback for non-secure contexts (on-device account only)
  for (let i = 0; i < text.length; i++) h = (Math.imul(h, 31) + text.charCodeAt(i)) | 0;
  return "fb" + (h >>> 0).toString(16);
}
let currentUser = JSON.parse(localStorage.getItem("ccf_user") || "null");
function setUser(user, token) {
  currentUser = user;
  if (user) localStorage.setItem("ccf_user", JSON.stringify(user));
  else localStorage.removeItem("ccf_user");
  if (token) localStorage.setItem("ccf_token", token);
  if (!user) localStorage.removeItem("ccf_token");
  paintProfile();
}
function paintProfile() {
  $("#profileGuest").hidden = !!currentUser;
  $("#profileUser").hidden = !currentUser;
  $("#menuLogout").hidden = !currentUser;
  if (currentUser) {
    $("#profileName").textContent = currentUser.name;
    $("#profilePhone").textContent = currentUser.phone;
    $("#profileAvatar").textContent = (currentUser.name || "C").trim()[0].toUpperCase();
    $("#btnLoginTop").textContent = "👤 " + currentUser.name.split(" ")[0];
    $("#btnRegisterTop").hidden = true;
  } else {
    $("#btnLoginTop").textContent = "🔒 Login";
    $("#btnRegisterTop").hidden = false;
    $("#myEnquiries").innerHTML = "";
  }
}

/* ---------- Auth ---------- */
let authMode = "login";
function openAuth(mode) {
  if (currentUser) { showPage("profile"); return; }
  authMode = mode;
  $("#authTitle").textContent = mode === "login" ? "Welcome Back" : "Create Account";
  $("#authSubmit").textContent = mode === "login" ? "Login" : "Register";
  $("#authNameWrap").hidden = mode === "login";
  $("#authMsg").textContent = "";
  $("#authSwitch").innerHTML = mode === "login"
    ? `New customer? <button type="button" id="switchAuth">Register</button>`
    : `Already registered? <button type="button" id="switchAuth">Login</button>`;
  $("#switchAuth").onclick = () => openAuth(mode === "login" ? "register" : "login");
  $("#authModal").hidden = false;
}
$("#btnLoginTop").onclick = () => openAuth("login");
$("#btnRegisterTop").onclick = () => openAuth("register");
$("#btnLoginProfile").onclick = () => openAuth("login");
$("#btnRegisterProfile").onclick = () => openAuth("register");
$("#authClose").onclick = () => $("#authModal").hidden = true;
$("#authModal").addEventListener("click", e => { if (e.target.id === "authModal") e.target.hidden = true; });

$("#authForm").addEventListener("submit", async e => {
  e.preventDefault();
  const f = new FormData(e.target);
  const name = (f.get("name") || "").toString().trim();
  const phone = (f.get("phone") || "").toString().replace(/\D/g, "").slice(-10);
  const password = (f.get("password") || "").toString();
  const msg = $("#authMsg");
  if (phone.length !== 10) { msg.className = "form-msg err"; msg.textContent = "Please enter a valid 10-digit phone number."; return; }
  if (password.length < 6) { msg.className = "form-msg err"; msg.textContent = "Password must be at least 6 characters."; return; }
  if (authMode === "register" && !name) { msg.className = "form-msg err"; msg.textContent = "Please enter your full name."; return; }
  msg.className = "form-msg"; msg.textContent = "Please wait...";
  try {
    const d = await api(authMode === "login" ? "/api/login" : "/api/register",
      { method: "POST", body: JSON.stringify({ name, phone, password }) });
    setUser(d.user, d.token);
    $("#authModal").hidden = true; showPage("profile");
  } catch (err) {
    if (err.name === "TypeError" || err.name === "TimeoutError" || err.name === "AbortError") {
      // Backend unreachable (e.g. static hosting): keep working on this device.
      const users = localDB.users, hash = await sha256(phone + ":" + password);
      if (authMode === "register") {
        if (users[phone]) { msg.className = "form-msg err"; msg.textContent = "This phone number is already registered. Please login."; return; }
        users[phone] = { name, phone, hash }; localDB.users = users;
        setUser({ name, phone });
      } else {
        const u = users[phone];
        if (!u || u.hash !== hash) { msg.className = "form-msg err"; msg.textContent = "Phone number or password is incorrect. New customer? Please register."; return; }
        setUser({ name: u.name, phone });
      }
      $("#authModal").hidden = true; showPage("profile");
    } else {
      msg.className = "form-msg err"; msg.textContent = err.message;
    }
  }
});
$("#menuLogout").onclick = () => { setUser(null); showPage("home"); };

/* ---------- Enquiry ---------- */
$("#enquiryForm").addEventListener("submit", async e => {
  e.preventDefault();
  const f = new FormData(e.target);
  const data = {
    name: (f.get("name") || "").toString().trim(),
    phone: (f.get("phone") || "").toString().replace(/\D/g, "").slice(-10),
    service: (f.get("service") || "").toString(),
    amount: parseFloat(f.get("amount")) || null,
    message: (f.get("message") || "").toString().trim()
  };
  const msg = $("#enquiryMsg");
  if (!data.name || data.phone.length !== 10 || !data.service) {
    msg.className = "form-msg err";
    msg.textContent = "Please fill your name, a valid 10-digit phone number and select a service.";
    return;
  }
  msg.className = "form-msg"; msg.textContent = "Submitting...";
  try {
    if (CFG.supabaseUrl && CFG.supabaseAnonKey) {
      const r = await fetch(CFG.supabaseUrl + "/rest/v1/enquiries", { method: "POST", headers: { apikey: CFG.supabaseAnonKey, Authorization: "Bearer " + CFG.supabaseAnonKey, "Content-Type": "application/json", Prefer: "return=minimal" }, body: JSON.stringify(data) });
      if (!r.ok) throw new Error("Supabase " + r.status);
    } else {
      await api("/api/enquiry", { method: "POST", body: JSON.stringify(data) });
    }
    msg.className = "form-msg ok";
    msg.textContent = "✅ Thank you, " + data.name.split(" ")[0] + "! Your enquiry is received. Our team will contact you shortly.";
    e.target.reset();
  } catch (err) {
    if (err.name === "TypeError" || err.name === "TimeoutError" || err.name === "AbortError") {
      const list = localDB.enquiries;
      list.unshift({ ...data, created_at: new Date().toISOString(), status: "Received" });
      localDB.enquiries = list;
      msg.className = "form-msg ok";
      msg.textContent = "✅ Thank you, " + data.name.split(" ")[0] + "! Your enquiry is saved. Our team will contact you shortly.";
      e.target.reset();
    } else {
      msg.className = "form-msg err"; msg.textContent = err.message;
    }
  }
});

/* ---------- Profile menu ---------- */
$("#menuEnquiries").onclick = async () => {
  const box = $("#myEnquiries");
  if (!currentUser) { openAuth("login"); return; }
  box.innerHTML = "<p class='fineprint center'>Loading your enquiries...</p>";
  let items = null;
  try { items = (await api("/api/my-enquiries")).enquiries; } catch (_) {
    items = localDB.enquiries.filter(x => x.phone === currentUser.phone);
  }
  box.innerHTML = items.length ? items.map(x => `
    <div class="enquiry-item"><strong>${x.service}</strong>${x.amount ? " · " + inr(x.amount) : ""}
    <small>${new Date(x.created_at).toLocaleString("en-IN")} · Status: ${x.status || "Received"}${x.message ? "<br>" + x.message.replace(/</g, "&lt;") : ""}</small></div>`).join("")
    : "<p class='fineprint center'>No enquiries yet. Tap Enquiry below to send your first enquiry.</p>";
};
$("#menuDocs").onclick = () => alert("Documents: please keep your Aadhaar card and address proof ready. Our team will guide you during verification.");
$("#menuSettings").onclick = () => alert(currentUser
  ? "Account: " + currentUser.name + " (" + currentUser.phone + ")\nTo change your details, please contact us through Enquiry."
  : "Please login to see your account settings.");
$("#menuHelp").onclick = () => { showPage("enquiry"); };

/* ---------- Call / WhatsApp ---------- */
function callUs() {
  if (CFG.phone) location.href = "tel:+" + CFG.phone.replace(/\D/g, "");
  else showPage("enquiry");
}
$("#fabCall").onclick = callUs;
$("#btnCall2").onclick = callUs;
$("#btnWhatsApp").onclick = () => {
  if (CFG.phone) window.open("https://wa.me/" + CFG.phone.replace(/\D/g, "") +
    "?text=" + encodeURIComponent("Hello Chandu Capital Finance, I want to enquire about a loan."), "_blank");
  else showPage("enquiry");
};

/* ---------- AI Chat (rule-based) ---------- */
const chatPanel = $("#chatPanel"), chatBody = $("#chatBody");
let chatGreeted = false;
function addMsg(text, who) {
  const div = document.createElement("div");
  div.className = "msg " + who; div.textContent = text;
  chatBody.appendChild(div); chatBody.scrollTop = chatBody.scrollHeight;
}
function botReply(qRaw) {
  const q = qRaw.toLowerCase();
  const rateLine = `Live rates (Hyderabad, indicative):\n🪙 24K Gold ${inr(rates.gold24)}/gram\n📿 22K Gold ${inr(rates.gold22)}/gram\n🥈 Silver ${inr(rates.silverG)}/gram (${inr(rates.silverKg)}/kg)`;
  if (/gold|silver|rate|price/.test(q)) return rateLine + "\n\nYou can check your estimated loan amount on the Gold Loan / Silver Loan pages.";
  if (/daily/.test(q)) return "Daily Finance starts from ₹5,000 with simple repayment. Tap Enquiry and select Daily Finance to apply.";
  if (/weekly/.test(q)) return "Weekly Finance is ₹10,000–₹20,000 with easy weekly repayment. Tap Enquiry and select Weekly Finance to apply.";
  if (/monthly/.test(q)) return "Monthly Finance is available up to ₹1,00,000 with clear terms. Tap Enquiry and select Monthly Finance to apply.";
  if (/bike|emi|vehicle/.test(q)) return "Bike EMI is available with EMI duration up to 60 months. Tap Enquiry and select Bike EMI to apply.";
  if (/loan|service|option|finance/.test(q))
    return "Our services:\n📅 Daily Finance — from ₹5,000\n🗓️ Weekly Finance — ₹10,000–₹20,000\n💰 Monthly Finance — up to ₹1,00,000\n🏍️ Bike EMI — up to 60 months\n🪙 Gold Loan · 🥈 Silver Loan\n\nWhich one are you interested in?";
  if (/area|location|where|hayathnagar|nagole|uppal/.test(q))
    return "We serve Hayathnagar, Kuntloor, Nagole, LB Nagar, Uppal, Bandlaguda, Tattiannaram & across Hyderabad–Rangareddy.";
  if (/apply|enquiry|contact|call|whatsapp|phone/.test(q))
    return "To apply, tap the Enquiry button below, fill your name, phone number and the service you need. Our team will contact you shortly. You can also call or WhatsApp us on +91 97031 83283 (10:00 AM–6:00 PM, Sunday holiday), or email chandrashekarrudra11@gmail.com.";
  if (/time|timing|open|close|sunday|holiday|hours/.test(q))
    return "Our timings are 10:00 AM to 6:00 PM. Sunday is a holiday.";
  if (/document|aadhaar|proof|kyc/.test(q))
    return "Please keep your Aadhaar card and address proof ready. Our team will guide you with the exact documents during verification.";
  if (/interest|charge|fee/.test(q))
    return "Terms are explained clearly before you take any finance — no hidden confusion. Please send an enquiry and our team will share the exact details for your amount.";
  if (/year|customer|about|trust/.test(q))
    return "Chandu Capital Finance has been serving customers for 4+ years, with 100+ happy customers across 7 areas in Hyderabad–Rangareddy.";
  if (/^(hi|hello|hey|namaste)/.test(q))
    return "Hello! Welcome to Chandu Capital Finance. Ask me about our services, live gold/silver rates, or how to apply.";
  return "I can help with services, live gold & silver rates, areas we serve, and how to apply. For anything else, please send an Enquiry and our team will contact you.";
}
$("#fabChat").onclick = () => {
  chatPanel.hidden = !chatPanel.hidden;
  if (!chatPanel.hidden && !chatGreeted) {
    chatGreeted = true;
    addMsg("Hello! Welcome to Chandu Capital Finance. Ask me about services, live gold/silver rates, or how to apply.", "bot");
  }
};
$("#chatClose").onclick = () => chatPanel.hidden = true;
$$(".chat-quick button").forEach(b => b.onclick = () => {
  addMsg(b.textContent, "user");
  setTimeout(() => addMsg(botReply(b.dataset.q), "bot"), 350);
});
$("#chatForm").addEventListener("submit", e => {
  e.preventDefault();
  const text = $("#chatText").value.trim(); if (!text) return;
  $("#chatText").value = "";
  addMsg(text, "user");
  setTimeout(() => addMsg(botReply(text), "bot"), 350);
});

paintProfile();
paintRates();

/* ---------- Unique button animations: magnetic + liquid + particles ----------
   Delegated so dynamically-rendered service cards get it too. Magnetic pull
   only on fine pointers (mouse); ripple/particles work on touch as well. */
(function buttonAnimations() {
  const SEL = ".btn,.fab,.cat,.bottomnav button,.topnav a,.menu-list button," +
              ".chat-quick button,.f-card,#goldPurity button";
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const finePointer = matchMedia("(hover: hover) and (pointer: fine)").matches;
  const COLORS = ["#F2EA1E", "#62A7EA", "#7fc4ff", "#0C1B48"];
  if (reduced) return;

  function setLiquid(el, e) {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    const x = e.clientX - r.left, y = e.clientY - r.top;
    el.style.setProperty("--mx", (x / r.width * 100) + "%");
    el.style.setProperty("--my", (y / r.height * 100) + "%");
    return { r, x, y };
  }

  if (finePointer) {
    document.addEventListener("pointermove", e => {
      const el = e.target.closest ? e.target.closest(SEL) : null;
      if (!el) return;
      const pos = setLiquid(el, e);
      if (!pos) return;
      // Magnetic pull toward cursor, stronger on small round buttons.
      const pull = el.classList.contains("fab") || el.classList.contains("cat") ? 0.28 : 0.14;
      const dx = (pos.x - pos.r.width / 2) * pull;
      const dy = (pos.y - pos.r.height / 2) * pull;
      el.style.setProperty("--mag-x", Math.max(-8, Math.min(8, dx)).toFixed(1) + "px");
      el.style.setProperty("--mag-y", Math.max(-6, Math.min(6, dy)).toFixed(1) + "px");
    }, { passive: true });
    document.addEventListener("pointerout", e => {
      const el = e.target.closest ? e.target.closest(SEL) : null;
      if (el && !el.contains(e.relatedTarget)) {
        el.style.setProperty("--mag-x", "0px");
        el.style.setProperty("--mag-y", "0px");
      }
    }, { passive: true });
  }

  document.addEventListener("pointerdown", e => {
    const el = e.target.closest ? e.target.closest(SEL) : null;
    if (!el || el.disabled) return;
    const pos = setLiquid(el, e);
    if (!pos) return;
    // Liquid ripple from the exact press point.
    const ripple = document.createElement("span");
    ripple.className = "btn-ripple";
    const size = Math.max(pos.r.width, pos.r.height) * 2.2;
    ripple.style.cssText = `left:${pos.x}px;top:${pos.y}px;width:${size}px;height:${size}px`;
    el.appendChild(ripple);
    setTimeout(() => ripple.remove(), 650);
    // Particle burst in lemon / sky-blue / white.
    for (let i = 0; i < 10; i++) {
      const p = document.createElement("span");
      p.className = "btn-particle";
      const angle = (Math.PI * 2 * i) / 10 + Math.random() * 0.5;
      const dist = 34 + Math.random() * 42;
      p.style.cssText = `left:${pos.x}px;top:${pos.y}px;background:${COLORS[i % COLORS.length]};` +
        `--dx:${(Math.cos(angle) * dist).toFixed(1)}px;--dy:${(Math.sin(angle) * dist - 14).toFixed(1)}px`;
      el.appendChild(p);
      setTimeout(() => p.remove(), 700);
    }
  }, { passive: true });
})();

/* ---------- Smooth navbar: sliding active indicator (UI Lab EP03) ----------
   A pill indicator slides to the active item in topnav + bottomnav,
   follows hover on mouse devices, and returns to active on leave. */
(function navIndicator() {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  function setup(navSel, itemSel) {
    const nav = $(navSel);
    if (!nav) return;
    const ind = document.createElement("span");
    ind.className = "nav-indicator";
    ind.setAttribute("aria-hidden", "true");
    nav.prepend(ind);
    const items = () => $$(itemSel, nav);
    function moveTo(el) {
      // Guard class changes: classList.add/remove rewrites the class
      // attribute even when unchanged, which retriggers the
      // MutationObserver below and froze the page in an endless loop.
      if (!el || !el.offsetWidth) {
        if (ind.classList.contains("on")) ind.classList.remove("on");
        return;
      }
      ind.style.width = el.offsetWidth + "px";
      ind.style.transform = "translateX(" + el.offsetLeft + "px)";
      if (!ind.classList.contains("on")) ind.classList.add("on");
    }
    if (!items().some(i => i.classList.contains("active")) && items()[0])
      items()[0].classList.add("active");
    const toActive = () => moveTo(items().find(i => i.classList.contains("active")));
    // Initial placement after layout/fonts, without a long first slide.
    requestAnimationFrame(() => requestAnimationFrame(toActive));
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(toActive);
    // Follow active-class changes made by showPage(). Ignore mutations
    // on the indicator itself so it can never retrigger itself.
    new MutationObserver(mutations => {
      if (mutations.some(m => m.target !== ind)) toActive();
    }).observe(nav,
      { subtree: true, attributes: true, attributeFilter: ["class"] });
    window.addEventListener("resize", toActive, { passive: true });
    if (!reduced && matchMedia("(hover: hover) and (pointer: fine)").matches) {
      items().forEach(i => i.addEventListener("pointerenter", () => moveTo(i)));
      nav.addEventListener("pointerleave", toActive);
    }
  }
  setup(".topnav", "a");
  setup(".bottomnav", "button");
})();
