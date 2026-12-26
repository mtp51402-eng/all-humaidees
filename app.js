// All Humaidees — public site logic (gate, login, registration, directory, announcements)
(function () {
  const $ = id => document.getElementById(id);
  const D = window.AH_DATA;

  // ---------- Tabs ----------
  const tabs = ["gate", "login", "home", "register", "directory", "announce", "candidates"];
  function showTab(name) {
    tabs.forEach(t => { const el = $("tab-" + t); if (el) el.hidden = (t !== name); });
    document.querySelectorAll(".navbtn[data-tab]").forEach(b => b.classList.toggle("active", b.dataset.tab === name));
    if (name === "announce") loadAnnouncements();
    if (name === "directory") initDirectoryTab();
    if (name === "candidates") initCandidatesTab();
    window.scrollTo({ top: 0 });
  }
  document.querySelectorAll(".navbtn[data-tab]").forEach(b => b.addEventListener("click", () => showTab(b.dataset.tab)));
  document.querySelectorAll("[data-goto]").forEach(b => b.addEventListener("click", (e) => { e.preventDefault(); showTab(b.dataset.goto); }));

  function toast(msg) {
    const t = $("toast");
    t.textContent = msg; t.hidden = false;
    clearTimeout(t._tm);
    t._tm = setTimeout(() => { t.hidden = true; }, 3200);
  }

  function waitForFirebase() {
    return new Promise(resolve => {
      if (window.ahFirebase) return resolve();
      window.addEventListener("ah-firebase-ready", () => resolve(), { once: true });
    });
  }

  // ---------- Populate static dropdowns ----------
  function fillSelect(sel, items) {
    items.forEach(v => {
      const o = document.createElement("option");
      o.value = v; o.textContent = v;
      sel.appendChild(o);
    });
  }
  fillSelect($("f_district"), D.DISTRICTS);
  fillSelect($("an_district"), D.DISTRICTS);
  fillSelect($("f_blood"), D.BLOOD_GROUPS);
  fillSelect($("f_addrState"), D.ADDR_STATES);

  // ---------- വിലാസം: State → District → Taluk/Island (cascading) ----------
  function resetAddrDistrict() {
    const sel = $("f_addrDistrict");
    sel.innerHTML = '<option value="">ആദ്യം സംസ്ഥാനം തിരഞ്ഞെടുക്കുക</option>';
  }
  function resetAddrTaluk(placeholder) {
    const sel = $("f_addrTaluk");
    sel.innerHTML = '<option value="">' + (placeholder || "ആദ്യം ജില്ല തിരഞ്ഞെടുക്കുക") + '</option>';
  }
  function setAddrTalukMode(useSelect) {
    $("f_addrTaluk").hidden = !useSelect;
    $("f_addrTalukText").hidden = useSelect;
    $("f_addrTaluk").required = useSelect;
    $("f_addrTalukText").required = !useSelect;
    if (!useSelect) $("f_addrTalukText").value = "";
  }

  $("f_addrState").addEventListener("change", () => {
    const state = $("f_addrState").value;
    resetAddrDistrict();
    resetAddrTaluk();
    setAddrTalukMode(true);
    if (state && D.ADDR_DISTRICTS[state]) fillSelect($("f_addrDistrict"), D.ADDR_DISTRICTS[state]);
  });
  $("f_addrDistrict").addEventListener("change", () => {
    const state = $("f_addrState").value;
    const district = $("f_addrDistrict").value;
    resetAddrTaluk();
    if (state === "കേരളം" && district && D.KERALA_TALUKS[district]) {
      setAddrTalukMode(true);
      fillSelect($("f_addrTaluk"), D.KERALA_TALUKS[district]);
    } else if (state === "ലക്ഷദ്വീപ്") {
      setAddrTalukMode(true);
      fillSelect($("f_addrTaluk"), D.LAKSHADWEEP_ISLANDS);
    } else {
      setAddrTalukMode(false);
    }
  });
  $("f_pincode").addEventListener("input", () => { $("f_pincode").value = $("f_pincode").value.replace(/\D/g, "").slice(0, 6); });

  function buildRadios(container, items, name, defaultId) {
    container.innerHTML = "";
    items.forEach((it, i) => {
      const id = name + "_" + it.id;
      const label = document.createElement("label");
      label.innerHTML = `<input type="radio" name="${name}" id="${id}" value="${it.id}" ${it.id === defaultId ? "checked" : ""}> ${it.label}`;
      container.appendChild(label);
    });
  }
  buildRadios($("f_studytype"), D.STUDY_TYPES, "studytype", "dawa");
  buildRadios($("f_marital"), D.MARITAL_STATUS.map(m => ({ id: m, label: m })), "marital", D.MARITAL_STATUS[0]);
  buildRadios($("f_localBodyType"), D.LOCAL_BODY_TYPES.map(m => ({ id: m, label: m })), "localBodyType", D.LOCAL_BODY_TYPES[0]);
  rebindStudyTypeRadios();

  // ================= MEMBER SESSION (ഫോൺ + ലെറ്റർ — ലളിതമായ, ബ്രൗസറിൽ സൂക്ഷിക്കുന്ന സെഷൻ) =================
  // ശ്രദ്ധിക്കുക: ഇത് Firebase Auth അല്ല, ഒരു ലളിതമായ ക്ലയന്റ്-സൈഡ് പരിശോധന മാത്രമാണ് —
  // കമ്മിറ്റി/അഡ്മിൻ ലോഗിൻ മാത്രമാണ് Firebase Auth വഴി യഥാർത്ഥത്തിൽ സുരക്ഷിതമായത്.
  const MKEY = "ah_member_session";
  let memberSession = null;
  function loadMemberSession() {
    try { memberSession = JSON.parse(localStorage.getItem(MKEY) || "null"); } catch (e) { memberSession = null; }
  }
  function saveMemberSession(s) { memberSession = s; localStorage.setItem(MKEY, JSON.stringify(s)); }
  function clearMemberSession() { memberSession = null; localStorage.removeItem(MKEY); }

  function renderVerifyBadge() {
    const badge = $("verifyBadge");
    const msg = $("homeStatusMsg");
    if (!badge || !memberSession) return;
    if (memberSession.approval === D.APPROVAL.APPROVED) {
      badge.textContent = "✅ വെരിഫൈഡ്";
      badge.className = "badge-role verified";
      if (msg) msg.textContent = "നിങ്ങളുടെ വിവരങ്ങൾ അംഗീകരിച്ചു കഴിഞ്ഞു. ഡയറക്ടറിയും അറിയിപ്പുകളും ഇവിടെ നിന്ന് കാണാം.";
    } else {
      badge.textContent = "🔴 പരിശോധനയിൽ";
      badge.className = "badge-role pending";
      if (msg) msg.textContent = "നിങ്ങളുടെ രജിസ്ട്രേഷൻ ജില്ലാ/മെയിൻ കമ്മിറ്റി ഇപ്പോഴും പരിശോധിച്ചുകൊണ്ടിരിക്കുന്നു. അംഗീകാരം ലഭിച്ചാൽ മുകളിലുള്ള ഈ ബാഡ്ജ് പച്ച നിറത്തിൽ \"വെരിഫൈഡ്\" എന്നായി മാറും.";
    }
    badge.hidden = false;
  }

  function enterMemberArea() {
    $("topnav").hidden = false;
    $("homeWelcome").textContent = "സ്വാഗതം, " + (memberSession.name || "");
    renderVerifyBadge();
    showTab("home");
    refreshMemberApproval();
  }

  // ലോഗിൻ ചെയ്തിരിക്കുന്ന സമയത്ത്, കമ്മിറ്റി പിന്നീട് അംഗീകരിച്ചതായി മാറിയിട്ടുണ്ടോ എന്ന് നിശബ്ദമായി പരിശോധിക്കുക
  // (ബാഡ്ജ് ചുവപ്പിൽ നിന്ന് പച്ചയിലേക്ക് മാറാൻ വേണ്ടി, വീണ്ടും ലോഗിൻ ചെയ്യാതെ തന്നെ)
  async function refreshMemberApproval() {
    if (!memberSession || !memberSession.phone) return;
    try {
      await waitForFirebase();
      const fb = window.ahFirebase;
      const snap = await fb.get(fb.ref(fb.db, "memberAuth/" + memberSession.phone));
      const rec = snap.val();
      if (rec && rec.approval && rec.approval !== memberSession.approval) {
        const wasApproved = memberSession.approval === D.APPROVAL.APPROVED;
        saveMemberSession({ ...memberSession, approval: rec.approval, name: rec.name || memberSession.name, district: rec.district || memberSession.district });
        renderVerifyBadge();
        if (!wasApproved && rec.approval === D.APPROVAL.APPROVED) toast("🎉 നിങ്ങളുടെ അംഗത്വം അംഗീകരിച്ചു!");
      }
    } catch (e) { /* ignore — cached status നിലനിർത്തുക */ }
  }

  $("logoutBtn").addEventListener("click", async () => {
    clearMemberSession();
    try { if (window.ahFirebase) await window.ahFirebase.signOut(window.ahFirebase.auth); } catch (e) { /* ignore */ }
    $("topnav").hidden = true;
    showTab("gate");
  });

  // ---------- Unified login: ഫോൺ നമ്പർ + പാസ്‌വേഡ് ----------
  // ആരാണ് ലോഗിൻ ചെയ്യുന്നതെന്ന് (അഡ്മിൻ / മെയിൻ കമ്മിറ്റി / ജില്ലാ കമ്മിറ്റി / സാധാരണ അംഗം) പുറത്തുനിന്ന്
  // ആർക്കും തിരിച്ചറിയാൻ പറ്റാത്ത വിധം ഒരേ ഫോമാണ് എല്ലാവർക്കും. ആദ്യം കമ്മിറ്റി/അഡ്മിൻ ലോഗിൻ ശ്രമിക്കും;
  // പരാജയപ്പെട്ടാൽ സാധാരണ അംഗത്തിന്റെ ഫോൺ+ലെറ്റർ ആണോ എന്ന് നോക്കും.
  $("loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("loginErr").hidden = true;
    const phone = $("lg_phone").value.trim();
    const pass = $("lg_pass").value;
    if (!/^[6-9]\d{9}$/.test(phone) || !pass) {
      $("loginErr").textContent = "ശരിയായ ഫോൺ നമ്പറും പാസ്‌വേഡും നൽകുക.";
      $("loginErr").hidden = false;
      return;
    }
    const btn = e.target.querySelector('button[type="submit"]');
    btn.disabled = true; btn.textContent = "പരിശോധിക്കുന്നു...";
    try {
      await waitForFirebase();
      const fb = window.ahFirebase;

      // 1) കമ്മിറ്റി / അഡ്മിൻ ലോഗിൻ ശ്രമം
      try {
        const cred = await fb.signInWithPhone(phone, pass);
        const uid = cred.user.uid;
        const role = await resolveAdminRole(uid);
        if (role) {
          location.href = "admin.html";
          return;
        }
        await fb.signOut(fb.auth);
      } catch (err) {
        // തെറ്റായ പാസ്‌വേഡ് / ഇല്ലാത്ത അക്കൗണ്ട് — സാധാരണ അംഗമായി ശ്രമിക്കാം
      }

      // 2) സാധാരണ അംഗം: ഫോൺ + ലെറ്റർ
      const snap = await fb.get(fb.ref(fb.db, "memberAuth/" + phone));
      const rec = snap.val();
      if (rec && rec.letter === pass) {
        saveMemberSession({ phone, id: rec.id, district: rec.district, name: rec.name || "", approval: rec.approval || D.APPROVAL.PENDING });
        enterMemberArea();
        return;
      }

      $("loginErr").textContent = "ഫോൺ നമ്പറോ പാസ്‌വേഡോ ശരിയല്ല.";
      $("loginErr").hidden = false;
    } catch (err) {
      $("loginErr").textContent = "പിശക്: " + (err && err.message ? err.message : err);
      $("loginErr").hidden = false;
    } finally {
      btn.disabled = false; btn.textContent = "ലോഗിൻ";
    }
  });

  async function resolveAdminRole(uid) {
    const fb = window.ahFirebase;
    for (const node of ["owner", "main", "district"]) {
      try {
        const snap = await fb.get(fb.ref(fb.db, "admins/" + node + "/" + uid));
        if (snap.exists()) return node;
      } catch (e) { /* ignore and try next */ }
    }
    return null;
  }

  // ---------- Registration submit ----------
  $("f_phone").addEventListener("input", () => { $("f_phone").value = $("f_phone").value.replace(/\D/g, "").slice(0, 10); });

  $("regForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("regErr").hidden = true;
    $("err_phone").hidden = true;
    $("err_letter").hidden = true;
    $("err_addr").hidden = true;

    const phone = $("f_phone").value.trim();
    if (!/^[6-9]\d{9}$/.test(phone)) { $("err_phone").hidden = false; $("f_phone").focus(); return; }

    const loginLetter = $("f_loginLetter").value.trim();
    if (!loginLetter) { $("err_letter").hidden = false; $("f_loginLetter").focus(); return; }

    const studytype = (document.querySelector('input[name="studytype"]:checked') || {}).value || "dawa";
    const marital = (document.querySelector('input[name="marital"]:checked') || {}).value || D.MARITAL_STATUS[0];
    const prevInstitution = $("f_prevInstitution").value.trim();
    const prevUstad = $("f_prevUstad").value.trim();

    if (studytype === "humaidi_only" && (!prevInstitution || !prevUstad)) {
      $("regErr").textContent = "ഹുമൈദി കോഴ്സിന് മാത്രം വന്നവർ, മുമ്പ് പഠിച്ച സ്ഥാപനത്തിന്റെ പേരും ഉസ്താദിന്റെ പേരും നൽകണം.";
      $("regErr").hidden = false;
      (prevInstitution ? $("f_prevUstad") : $("f_prevInstitution")).focus();
      return;
    }

    const name = $("f_name").value.trim();
    const district = $("f_district").value;
    const batch = $("f_batch").value;
    if (!name || !district || !batch) {
      $("regErr").textContent = "ദയവായി * അടയാളപ്പെടുത്തിയ എല്ലാ കോളങ്ങളും പൂരിപ്പിക്കുക.";
      $("regErr").hidden = false;
      return;
    }

    const addrState = $("f_addrState").value;
    const addrDistrict = $("f_addrDistrict").value;
    const addrTaluk = $("f_addrTaluk").hidden ? $("f_addrTalukText").value.trim() : $("f_addrTaluk").value;
    const localBodyType = (document.querySelector('input[name="localBodyType"]:checked') || {}).value || D.LOCAL_BODY_TYPES[0];
    const localBodyName = $("f_localBodyName").value.trim();
    const postOffice = $("f_postOffice").value.trim();
    const pincode = $("f_pincode").value.trim();

    if (!addrState || !addrDistrict || !addrTaluk || !localBodyName || !postOffice || !/^\d{6}$/.test(pincode)) {
      $("err_addr").hidden = false;
      $("regErr").textContent = "ദയവായി വിലാസ വിവരങ്ങൾ (സംസ്ഥാനം, ജില്ല, താലൂക്ക്, പഞ്ചായത്ത്/മുനിസിപ്പാലിറ്റി പേര്, പോസ്റ്റ് ഓഫീസ്, 6 അക്ക പിൻകോഡ്) പൂർണ്ണമായി നൽകുക.";
      $("regErr").hidden = false;
      return;
    }

    const record = {
      name, phone, district,
      batch: Number(batch),
      studyType: studytype,
      prevInstitution: studytype === "humaidi_only" ? prevInstitution : "",
      prevUstad: studytype === "humaidi_only" ? prevUstad : "",
      marital,
      job: $("f_job").value.trim(),
      jobPlace: $("f_jobplace").value.trim(),
      religiousEdu: $("f_religiousEdu").value.trim(),
      secularEdu: $("f_secularEdu").value.trim(),
      bloodGroup: $("f_blood").value,
      addrState, addrDistrict, addrTaluk, localBodyType, localBodyName, postOffice, pincode,
      address: $("f_address").value.trim(),
      loginLetter,
      approval: D.APPROVAL.PENDING,
      createdAt: Date.now()
    };

    const submitBtn = $("regForm").querySelector('button[type="submit"]');
    submitBtn.disabled = true; submitBtn.textContent = "സമർപ്പിക്കുന്നു...";

    try {
      await waitForFirebase();
      const fb = window.ahFirebase;
      const newRef = fb.push(fb.ref(fb.db, "alumni/" + district));
      await fb.set(newRef, record);
      // ഉടൻ തന്നെ ലോഗിൻ ചെയ്യാനും (അംഗീകാരം കാത്തിരിക്കെ തന്നെ), പൊതുവായി ജില്ല തിരിച്ച്
      // ഉമേദികളുടെ പേര് മാത്രം കാണാനും വേണ്ടിയുള്ള രണ്ട് ചെറിയ പബ്ലിക് എൻട്രികൾ:
      await fb.set(fb.ref(fb.db, "memberAuth/" + phone), { letter: loginLetter, district, id: newRef.key, name, approval: D.APPROVAL.PENDING });
      await fb.set(fb.ref(fb.db, "candidates/" + district + "/" + newRef.key), { name, approval: D.APPROVAL.PENDING });
      saveMemberSession({ phone, id: newRef.key, district, name, approval: D.APPROVAL.PENDING });
      $("regForm").reset();
      buildRadios($("f_studytype"), D.STUDY_TYPES, "studytype", "dawa");
      buildRadios($("f_marital"), D.MARITAL_STATUS.map(m => ({ id: m, label: m })), "marital", D.MARITAL_STATUS[0]);
      buildRadios($("f_localBodyType"), D.LOCAL_BODY_TYPES.map(m => ({ id: m, label: m })), "localBodyType", D.LOCAL_BODY_TYPES[0]);
      rebindStudyTypeRadios();
      $("prevInstWrap").hidden = true;
      resetAddrDistrict();
      resetAddrTaluk();
      setAddrTalukMode(true);
      toast("✅ രജിസ്ട്രേഷൻ വിജയകരമായി സമർപ്പിച്ചു! കമ്മിറ്റി അംഗീകാരം കാത്തിരിക്കെ തന്നെ നിങ്ങൾക്ക് ഇപ്പോൾ തന്നെ ലോഗിൻ ചെയ്തിരിക്കാം.");
      enterMemberArea();
    } catch (err) {
      console.error(err);
      $("regErr").textContent = "പിശക് സംഭവിച്ചു: " + (err && err.message ? err.message : err);
      $("regErr").hidden = false;
    } finally {
      submitBtn.disabled = false; submitBtn.textContent = "സമർപ്പിക്കുക";
    }
  });

  // re-bind the dynamic radio listener every time radios are rebuilt
  function rebindStudyTypeRadios() {
    document.querySelectorAll('input[name="studytype"]').forEach(r => {
      r.addEventListener("change", () => {
        $("prevInstWrap").hidden = !(r.checked && r.value === "humaidi_only");
      });
    });
  }
  rebindStudyTypeRadios();

  // ---------- Announcements board ----------
  let allAnnouncements = [];
  async function loadAnnouncements() {
    $("annList").innerHTML = '<div class="loading">ലോഡ് ചെയ്യുന്നു...</div>';
    // ലോഗിൻ ചെയ്ത അംഗത്തിന്റെ സ്വന്തം ജില്ല/ബാച്ച് സ്വയമേ ഫിൽറ്ററിൽ നിറയ്ക്കുക (മാറ്റാവുന്നതാണ്)
    if (memberSession && !$("an_district").dataset.userTouched) $("an_district").value = memberSession.district || "";
    try {
      await waitForFirebase();
      const fb = window.ahFirebase;
      const snap = await fb.get(fb.ref(fb.db, "announcements"));
      const val = snap.val() || {};
      allAnnouncements = Object.keys(val).map(k => ({ id: k, ...val[k] })).sort((a, b) => b.createdAt - a.createdAt);
      renderAnnouncements();
    } catch (err) {
      $("annList").innerHTML = '<div class="loading">ലോഡ് ചെയ്യാനായില്ല: ' + (err.message || err) + '</div>';
    }
  }
  function renderAnnouncements() {
    const district = $("an_district").value;
    const batch = $("an_batch").value ? Number($("an_batch").value) : null;
    const filtered = allAnnouncements.filter(a => {
      if (a.scopeType === "all") return true;
      if (a.scopeType === "district") return district ? a.scopeDistrict === district : true;
      if (a.scopeType === "batch") return batch ? a.scopeBatch === batch : true;
      if (a.scopeType === "district_batch") {
        const dOk = district ? a.scopeDistrict === district : true;
        const bOk = batch ? a.scopeBatch === batch : true;
        return dOk && bOk;
      }
      return true;
    });
    if (!filtered.length) {
      $("annList").innerHTML = '<div class="loading">ഇതുവരെ അറിയിപ്പുകൾ ഒന്നും ഇല്ല.</div>';
      return;
    }
    $("annList").innerHTML = filtered.map(a => `
      <div class="annote">
        <div class="scope">${scopeLabel(a)}</div>
        <h3>${esc(a.title)}</h3>
        <p>${esc(a.body)}</p>
        <time>${new Date(a.createdAt).toLocaleDateString("ml-IN", { year: "numeric", month: "long", day: "numeric" })} &middot; ${esc(a.createdByName || "")}</time>
      </div>`).join("");
  }
  function scopeLabel(a) {
    if (a.scopeType === "all") return "എല്ലാവർക്കും";
    if (a.scopeType === "district") return "ജില്ല: " + a.scopeDistrict;
    if (a.scopeType === "batch") return "ബാച്ച്: " + a.scopeBatch;
    if (a.scopeType === "district_batch") return "ജില്ല: " + a.scopeDistrict + " · ബാച്ച്: " + a.scopeBatch;
    return "";
  }
  function esc(s) { return String(s || "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
  $("an_district").addEventListener("change", () => { $("an_district").dataset.userTouched = "1"; renderAnnouncements(); });
  $("an_batch").addEventListener("input", renderAnnouncements);

  // ---------- Directory (name / phone / address / blood group only) ----------
  let dirDataLoaded = false;
  let dirCache = {}; // { district: { id: {name,phone,address,bloodGroup,batch} } }
  let dirInited = false;

  function initDirectoryTab() {
    if (dirInited) return;
    dirInited = true;
    fillSelect($("dir_district"), D.DISTRICTS);
    if (memberSession) $("dir_district").value = memberSession.district || "";
    ["dir_district", "dir_batch"].forEach(id => $(id).addEventListener("change", renderDirectory));
    $("dir_search").addEventListener("input", renderDirectory);
    $("dir_printBtn").addEventListener("click", printDirectory);
    loadDirectoryData().then(renderDirectory);
  }

  async function loadDirectoryData() {
    if (dirDataLoaded) return;
    await waitForFirebase();
    const fb = window.ahFirebase;
    const snap = await fb.get(fb.ref(fb.db, "directory"));
    dirCache = snap.val() || {};
    dirDataLoaded = true;
  }

  function flatDirectory() {
    const out = [];
    Object.keys(dirCache).forEach(dist => {
      const bucket = dirCache[dist] || {};
      Object.keys(bucket).forEach(id => out.push({ id, district: dist, ...bucket[id] }));
    });
    return out;
  }

  function renderDirectory() {
    let list = flatDirectory();
    const fDist = $("dir_district").value, fBatch = $("dir_batch").value, fSearch = $("dir_search").value.trim().toLowerCase();
    if (fDist) list = list.filter(a => a.district === fDist);
    if (fBatch) list = list.filter(a => String(a.batch) === String(fBatch));
    if (fSearch) list = list.filter(a => (a.name || "").toLowerCase().includes(fSearch));
    list.sort((a, b) => (a.name || "").localeCompare(b.name || "", "ml"));

    $("dir_stat").textContent = list.length + " ഹുമൈദികൾ കണ്ടെത്തി";
    if (!list.length) { $("dir_tbody").innerHTML = '<tr><td colspan="4" class="loading">ആരെയും കണ്ടെത്തിയില്ല</td></tr>'; return; }
    $("dir_tbody").innerHTML = list.map(a => `<tr><td>${esc(a.name)}</td><td>${esc(a.phone)}</td><td>${esc(a.address || "-")}</td><td><span class="tag blood">${esc(a.bloodGroup || "-")}</span></td></tr>`).join("");
  }

  // ---------- ഉമേദികൾ: ജില്ല തിരിച്ച് പേര് മാത്രം (ലോഗിൻ ഇല്ലാതെ തന്നെ ആർക്കും കാണാം) ----------
  let candInited = false;
  function initCandidatesTab() {
    if (candInited) return;
    candInited = true;
    fillSelect($("cand_district"), D.DISTRICTS);
    if (memberSession) $("cand_district").value = memberSession.district || "";
    $("cand_district").addEventListener("change", loadCandidates);
    loadCandidates();
  }
  async function loadCandidates() {
    const district = $("cand_district").value;
    $("cand_listCard").hidden = !district;
    if (!district) { $("cand_stat").textContent = "ജില്ല തിരഞ്ഞെടുക്കുക"; return; }
    $("cand_stat").textContent = "ലോഡ് ചെയ്യുന്നു...";
    try {
      await waitForFirebase();
      const fb = window.ahFirebase;
      const snap = await fb.get(fb.ref(fb.db, "candidates/" + district));
      const val = snap.val() || {};
      const list = Object.keys(val).map(id => ({ id, ...val[id] })).sort((a, b) => (a.name || "").localeCompare(b.name || "", "ml"));
      $("cand_stat").textContent = list.length + " പേർ രജിസ്റ്റർ ചെയ്തിട്ടുണ്ട്";
      if (!list.length) { $("cand_list").innerHTML = '<p class="help">ഈ ജില്ലയിൽ ഇതുവരെ ആരും രജിസ്റ്റർ ചെയ്തിട്ടില്ല.</p>'; return; }
      $("cand_list").innerHTML = list.map(c => `
        <div class="candRow">
          <span class="candDot ${c.approval === D.APPROVAL.APPROVED ? "verified" : "pending"}"></span>
          <span>${esc(c.name)}</span>
        </div>`).join("");
    } catch (err) {
      $("cand_stat").textContent = "ലോഡ് ചെയ്യാനായില്ല: " + (err.message || err);
    }
  }

  function printDirectory() {
    const rows = [];
    document.querySelectorAll("#dir_tbody tr").forEach(tr => {
      const tds = tr.querySelectorAll("td");
      if (tds.length === 4) rows.push({ name: tds[0].textContent, phone: tds[1].textContent, address: tds[2].textContent, blood: tds[3].textContent });
    });
    const head = ["പേര്", "ഫോൺ", "അഡ്രസ്സ്", "ബ്ലഡ് ഗ്രൂപ്പ്"].map(c => `<th>${esc(c)}</th>`).join("");
    const body = rows.map(r => `<tr><td>${esc(r.name)}</td><td>${esc(r.phone)}</td><td>${esc(r.address)}</td><td>${esc(r.blood)}</td></tr>`).join("");
    $("printArea").innerHTML = `
      <h2 style="font-family:sans-serif">All Humaidees — ഹുമൈദി ഡയറക്ടറി</h2>
      <p style="font-family:sans-serif;color:#555">ആകെ: ${rows.length} &middot; തീയതി: ${new Date().toLocaleDateString("ml-IN")}</p>
      <table style="width:100%;border-collapse:collapse;font-family:sans-serif;font-size:13px">
        <thead><tr style="background:#eee">${head}</tr></thead>
        <tbody>${body}</tbody>
      </table>`;
    document.querySelectorAll("#printArea td,#printArea th").forEach(el => { el.style.border = "1px solid #999"; el.style.padding = "5px 7px"; el.style.textAlign = "left"; });
    window.print();
  }

  // ---------- Boot ----------
  loadMemberSession();
  if (memberSession) {
    enterMemberArea();
  } else {
    showTab("gate");
  }

})();
