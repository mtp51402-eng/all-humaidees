// All Humaidees — public site logic (registration + announcements)
(function () {
  const $ = id => document.getElementById(id);
  const D = window.AH_DATA;

  // ---------- Tabs ----------
  const tabs = ["home", "register", "directory", "announce"];
  function showTab(name) {
    tabs.forEach(t => $("tab-" + t).hidden = (t !== name));
    document.querySelectorAll(".navbtn[data-tab]").forEach(b => b.classList.toggle("active", b.dataset.tab === name));
    if (name === "announce") loadAnnouncements();
    if (name === "directory") initDirectoryTab();
    window.scrollTo({ top: 0 });
  }
  document.querySelectorAll(".navbtn[data-tab]").forEach(b => b.addEventListener("click", () => showTab(b.dataset.tab)));
  document.querySelectorAll("[data-goto]").forEach(b => b.addEventListener("click", () => showTab(b.dataset.goto)));

  function toast(msg) {
    const t = $("toast");
    t.textContent = msg; t.hidden = false;
    clearTimeout(t._tm);
    t._tm = setTimeout(() => { t.hidden = true; }, 3200);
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
  rebindStudyTypeRadios();

  // ---------- Registration submit ----------
  $("f_phone").addEventListener("input", () => { $("f_phone").value = $("f_phone").value.replace(/\D/g, "").slice(0, 10); });

  $("regForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("regErr").hidden = true;
    $("err_phone").hidden = true;

    const phone = $("f_phone").value.trim();
    if (!/^[6-9]\d{9}$/.test(phone)) { $("err_phone").hidden = false; $("f_phone").focus(); return; }

    const studytype = (document.querySelector('input[name="studytype"]:checked') || {}).value || "dawa";
    const marital = (document.querySelector('input[name="marital"]:checked') || {}).value || D.MARITAL_STATUS[0];
    const prevInstitution = $("f_prevInstitution").value.trim();

    if (studytype === "humaidi_only" && !prevInstitution) {
      $("regErr").textContent = "ഹുമൈദി കോഴ്സിന് മാത്രം വന്നവർ, മുമ്പ് പഠിച്ച സ്ഥാപനത്തിന്റെ പേര് നൽകണം.";
      $("regErr").hidden = false;
      $("f_prevInstitution").focus();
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

    const record = {
      name, phone, district,
      batch: Number(batch),
      studyType: studytype,
      prevInstitution: studytype === "humaidi_only" ? prevInstitution : "",
      marital,
      job: $("f_job").value.trim(),
      jobPlace: $("f_jobplace").value.trim(),
      religiousEdu: $("f_religiousEdu").value.trim(),
      secularEdu: $("f_secularEdu").value.trim(),
      bloodGroup: $("f_blood").value,
      address: $("f_address").value.trim(),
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
      $("regForm").reset();
      buildRadios($("f_studytype"), D.STUDY_TYPES, "studytype", "dawa");
      buildRadios($("f_marital"), D.MARITAL_STATUS.map(m => ({ id: m, label: m })), "marital", D.MARITAL_STATUS[0]);
      rebindStudyTypeRadios();
      $("prevInstWrap").hidden = true;
      toast("✅ രജിസ്ട്രേഷൻ വിജയകരമായി സമർപ്പിച്ചു! കമ്മിറ്റി പരിശോധിച്ച ശേഷം ലിസ്റ്റിൽ ഉൾപ്പെടുത്തും.");
      showTab("home");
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

  function waitForFirebase() {
    return new Promise(resolve => {
      if (window.ahFirebase) return resolve();
      window.addEventListener("ah-firebase-ready", () => resolve(), { once: true });
    });
  }

  // ---------- Announcements board ----------
  let allAnnouncements = [];
  async function loadAnnouncements() {
    $("annList").innerHTML = '<div class="loading">ലോഡ് ചെയ്യുന്നു...</div>';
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
  $("an_district").addEventListener("change", renderAnnouncements);
  $("an_batch").addEventListener("input", renderAnnouncements);

  // ---------- Directory (name / phone / address / blood group only) ----------
  let dirDataLoaded = false;
  let dirCache = {}; // { district: { id: {name,phone,address,bloodGroup,batch} } }
  let dirInited = false;

  function initDirectoryTab() {
    if (dirInited) return;
    dirInited = true;
    fillSelect($("dir_district"), D.DISTRICTS);
    $("dir_myphone").addEventListener("input", () => { $("dir_myphone").value = $("dir_myphone").value.replace(/\D/g, "").slice(0, 10); });
    $("dir_verifyBtn").addEventListener("click", () => verifyAndEnterDirectory(false));
    $("dir_exitBtn").addEventListener("click", exitDirectory);
    ["dir_district", "dir_batch"].forEach(id => $(id).addEventListener("change", renderDirectory));
    $("dir_search").addEventListener("input", renderDirectory);
    $("dir_printBtn").addEventListener("click", printDirectory);

    const savedPhone = localStorage.getItem("ah_dir_phone");
    if (savedPhone) { $("dir_myphone").value = savedPhone; verifyAndEnterDirectory(true); }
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

  async function verifyAndEnterDirectory(silent) {
    const phone = $("dir_myphone").value.trim();
    $("dir_gateErr").hidden = true;
    if (!/^[6-9]\d{9}$/.test(phone)) {
      if (!silent) { $("dir_gateErr").textContent = "ശരിയായ 10 അക്ക മൊബൈൽ നമ്പർ നൽകുക."; $("dir_gateErr").hidden = false; }
      return;
    }
    const btn = $("dir_verifyBtn");
    if (!silent) { btn.disabled = true; btn.textContent = "പരിശോധിക്കുന്നു..."; }
    try {
      await loadDirectoryData();
      const match = flatDirectory().find(a => a.phone === phone);
      if (!match) {
        if (!silent) {
          $("dir_gateErr").textContent = "ഈ നമ്പർ അംഗീകാരം ലഭിച്ച ലിസ്റ്റിൽ കണ്ടെത്താനായില്ല. രജിസ്റ്റർ ചെയ്തിട്ടില്ലെങ്കിൽ ആദ്യം രജിസ്റ്റർ ചെയ്യുക; രജിസ്റ്റർ ചെയ്തിട്ടുണ്ടെങ്കിൽ നിങ്ങളുടെ ജില്ലാ/മെയിൻ കമ്മിറ്റി ഇതുവരെ അംഗീകരിച്ചിട്ടുണ്ടാവില്ല.";
          $("dir_gateErr").hidden = false;
        } else {
          localStorage.removeItem("ah_dir_phone");
        }
        return;
      }
      localStorage.setItem("ah_dir_phone", phone);
      $("dirGate").hidden = true;
      $("dirBrowse").hidden = false;
      renderDirectory();
    } catch (err) {
      $("dir_gateErr").textContent = "പിശക്: " + (err.message || err);
      $("dir_gateErr").hidden = false;
    } finally {
      btn.disabled = false; btn.textContent = "ഡയറക്ടറി കാണുക";
    }
  }

  function exitDirectory() {
    localStorage.removeItem("ah_dir_phone");
    $("dirGate").hidden = false;
    $("dirBrowse").hidden = true;
    $("dir_myphone").value = "";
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

})();
