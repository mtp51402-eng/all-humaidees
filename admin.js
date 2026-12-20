// All Humaidees — admin panel logic
(function () {
  const $ = id => document.getElementById(id);
  const D = window.AH_DATA;
  let fb = null;
  let myRole = null, myDistrict = null, myName = "", myUid = null;
  let alumniCache = {}; // { district: { id: record } }
  let adminsCache = {};

  function toast(msg) {
    const t = $("toast");
    t.textContent = msg; t.hidden = false;
    clearTimeout(t._tm);
    t._tm = setTimeout(() => { t.hidden = true; }, 3200);
  }
  function esc(s) { return String(s || "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
  function waitForFirebase() {
    return new Promise(resolve => {
      if (window.ahFirebase) return resolve();
      window.addEventListener("ah-firebase-ready", () => resolve(), { once: true });
    });
  }

  // Mirrors only the non-sensitive fields (name, phone, address, bloodGroup, batch)
  // into /directory so ordinary approved members can browse each other — without
  // exposing education, job, marital or family details.
  async function syncDirectoryEntry(district, id, rec) {
    await fb.set(fb.ref(fb.db, "directory/" + district + "/" + id), {
      name: rec.name || "", phone: rec.phone || "", address: rec.address || "",
      bloodGroup: rec.bloodGroup || "", batch: rec.batch || null
    });
  }
  async function removeDirectoryEntry(district, id) {
    await fb.remove(fb.ref(fb.db, "directory/" + district + "/" + id));
  }

  function fillSelect(sel, items, placeholder) {
    sel.innerHTML = "";
    if (placeholder !== undefined) {
      const o = document.createElement("option"); o.value = ""; o.textContent = placeholder; sel.appendChild(o);
    }
    items.forEach(v => { const o = document.createElement("option"); o.value = v; o.textContent = v; sel.appendChild(o); });
  }

  // ---------------- AUTH ----------------
  (async function init() {
    await waitForFirebase();
    fb = window.ahFirebase;
    fillSelect($("na_district"), D.DISTRICTS, "തിരഞ്ഞെടുക്കുക");

    fb.onAuthStateChanged(fb.auth, async (user) => {
      if (!user) { showLogin(); return; }
      myUid = user.uid;
      try {
        const snap = await fb.get(fb.ref(fb.db, "admins/" + user.uid));
        const data = snap.val();
        if (!data) {
          $("loginErr").textContent = "ഈ അക്കൗണ്ട് അഡ്മിൻ ആയി രജിസ്റ്റർ ചെയ്തിട്ടില്ല.";
          $("loginErr").hidden = false;
          await fb.signOut(fb.auth);
          return;
        }
        myRole = data.role; myDistrict = data.district || null; myName = data.name || user.email;
        showDashboard();
      } catch (err) {
        $("loginErr").textContent = "പിശക്: " + (err.message || err);
        $("loginErr").hidden = false;
      }
    });
  })();

  $("loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("loginErr").hidden = true;
    const btn = e.target.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      await fb.signInWithEmailAndPassword(fb.auth, $("l_email").value.trim(), $("l_pass").value);
    } catch (err) {
      $("loginErr").textContent = "ലോഗിൻ പരാജയപ്പെട്ടു: തെറ്റായ ഇമെയിൽ/പാസ്‌വേഡ്.";
      $("loginErr").hidden = false;
    } finally {
      btn.disabled = false;
    }
  });

  $("logoutBtn").addEventListener("click", async () => {
    await fb.signOut(fb.auth);
    location.reload();
  });

  function showLogin() {
    $("loginView").hidden = false;
    $("dashView").hidden = true;
    $("logoutBtn").hidden = true;
    $("roleBadge").hidden = true;
  }

  function showDashboard() {
    $("loginView").hidden = true;
    $("dashView").hidden = false;
    $("logoutBtn").hidden = false;
    $("roleBadge").hidden = false;

    if (myRole === D.ROLES.MAIN) {
      $("roleBadge").textContent = "മെയിൻ കമ്മിറ്റി";
      $("dashTitle").textContent = "മെയിൻ കമ്മിറ്റി ഡാഷ്ബോർഡ്";
      $("adminsTabBtn").hidden = false;
      $("distFilterWrap").hidden = false;
      $("b_distFilterWrap").hidden = false;
      fillSelect($("m_district"), D.DISTRICTS, "എല്ലാം");
      fillSelect($("b_district"), D.DISTRICTS, "എല്ലാം");
      buildAnnounceScopeRadios(true);
      loadAdmins();
    } else {
      $("roleBadge").textContent = "ജില്ലാ കമ്മിറ്റി · " + myDistrict;
      $("dashTitle").textContent = myDistrict + " ജില്ലാ കമ്മിറ്റി ഡാഷ്ബോർഡ്";
      $("adminsTabBtn").hidden = true;
      $("distFilterWrap").hidden = true;
      $("b_distFilterWrap").hidden = true;
      buildAnnounceScopeRadios(false);
    }
    fillSelect($("m_blood"), D.BLOOD_GROUPS, "എല്ലാം");
    fillSelect($("b_group"), D.BLOOD_GROUPS, "തിരഞ്ഞെടുക്കുക");
    loadAlumni();
  }

  // ---------------- TABS ----------------
  const dtabs = ["members", "announce", "blood", "admins"];
  document.querySelectorAll(".dtab").forEach(b => b.addEventListener("click", () => {
    dtabs.forEach(t => $("dpane-" + t).hidden = (t !== b.dataset.dtab));
    document.querySelectorAll(".dtab").forEach(x => x.classList.toggle("active", x === b));
  }));

  // ---------------- LOAD ALUMNI ----------------
  async function loadAlumni() {
    $("m_tbody").innerHTML = '<tr><td colspan="7" class="loading">ലോഡ് ചെയ്യുന്നു...</td></tr>';
    try {
      if (myRole === D.ROLES.MAIN) {
        const snap = await fb.get(fb.ref(fb.db, "alumni"));
        alumniCache = snap.val() || {};
      } else {
        const snap = await fb.get(fb.ref(fb.db, "alumni/" + myDistrict));
        alumniCache = { [myDistrict]: snap.val() || {} };
      }
      renderMembers();
    } catch (err) {
      $("m_tbody").innerHTML = '<tr><td colspan="7" class="loading">ലോഡ് ചെയ്യാനായില്ല: ' + esc(err.message || err) + '</td></tr>';
    }
  }

  function flatAlumni() {
    const out = [];
    Object.keys(alumniCache).forEach(dist => {
      const bucket = alumniCache[dist] || {};
      Object.keys(bucket).forEach(id => out.push({ id, district: dist, ...bucket[id] }));
    });
    return out;
  }

  function renderMembers() {
    let list = flatAlumni();
    const fDist = $("m_district").value, fBatch = $("m_batch").value, fAppr = $("m_approval").value,
      fBlood = $("m_blood").value, fType = $("m_studytype").value, fSearch = $("m_search").value.trim().toLowerCase();
    if (fDist) list = list.filter(a => a.district === fDist);
    if (fBatch) list = list.filter(a => String(a.batch) === String(fBatch));
    if (fAppr) list = list.filter(a => a.approval === fAppr);
    if (fBlood) list = list.filter(a => a.bloodGroup === fBlood);
    if (fType) list = list.filter(a => a.studyType === fType);
    if (fSearch) list = list.filter(a => (a.name || "").toLowerCase().includes(fSearch) || (a.phone || "").includes(fSearch));
    list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

    $("m_stat").textContent = list.length + " അംഗങ്ങൾ കണ്ടെത്തി";
    if (!list.length) {
      $("m_tbody").innerHTML = '<tr><td colspan="7" class="loading">ഒന്നും കണ്ടെത്തിയില്ല</td></tr>';
      return;
    }
    $("m_tbody").innerHTML = list.map(a => `
      <tr data-id="${a.id}" data-district="${esc(a.district)}" class="memRow" style="cursor:pointer">
        <td>${esc(a.name)}</td>
        <td>${esc(a.phone)}</td>
        <td>${esc(a.district)}</td>
        <td>${esc(a.batch)}</td>
        <td><span class="tag ${a.studyType === "humaidi_only" ? "other" : ""}">${a.studyType === "humaidi_only" ? "ഹുമൈദി മാത്രം" : "ദഅ്‌വ മുതൽ"}</span></td>
        <td>${a.approval === "approved" ? '<span class="tag">അംഗീകരിച്ചു</span>' : '<span class="tag pending">കാത്തിരിക്കുന്നു</span>'}</td>
        <td><button class="btn sm ghost openMemBtn">കാണുക</button></td>
      </tr>`).join("");
    document.querySelectorAll(".openMemBtn").forEach(btn => btn.addEventListener("click", (e) => {
      const tr = e.target.closest("tr");
      openMemberModal(tr.dataset.district, tr.dataset.id);
    }));
  }

  ["m_district", "m_batch", "m_approval", "m_blood", "m_studytype"].forEach(id => $(id).addEventListener("change", renderMembers));
  $("m_search").addEventListener("input", renderMembers);

  // ---------------- MEMBER MODAL ----------------
  function openMemberModal(district, id) {
    const rec = (alumniCache[district] || {})[id];
    if (!rec) return;
    const canEdit = myRole === D.ROLES.MAIN || myDistrict === district;
    $("memForm").innerHTML = `
      <div class="grid2">
        <div><label style="margin-top:0">പേര്</label><input id="mf_name" value="${esc(rec.name)}" ${canEdit ? "" : "disabled"}></div>
        <div><label style="margin-top:0">ഫോൺ</label><input id="mf_phone" value="${esc(rec.phone)}" ${canEdit ? "" : "disabled"}></div>
      </div>
      <div class="grid2">
        <div><label>ജില്ല</label><input value="${esc(district)}" disabled></div>
        <div><label>ബാച്ച്</label><input id="mf_batch" type="number" value="${esc(rec.batch)}" ${canEdit ? "" : "disabled"}></div>
      </div>
      <label>പഠന വിഭാഗം</label>
      <select id="mf_studytype" ${canEdit ? "" : "disabled"}>
        <option value="dawa" ${rec.studyType !== "humaidi_only" ? "selected" : ""}>ദഅ്‌വ മുതൽ മൻശഅയിൽ</option>
        <option value="humaidi_only" ${rec.studyType === "humaidi_only" ? "selected" : ""}>ഹുമൈദി കോഴ്സിന് മാത്രം</option>
      </select>
      <div id="mf_prevWrap" ${rec.studyType === "humaidi_only" ? "" : "hidden"}>
        <label>മുമ്പ് പഠിച്ച സ്ഥാപനം</label>
        <input id="mf_prevInstitution" value="${esc(rec.prevInstitution || "")}" ${canEdit ? "" : "disabled"}>
      </div>
      <label>വൈവാഹിക നില</label>
      <select id="mf_marital" ${canEdit ? "" : "disabled"}>
        ${D.MARITAL_STATUS.map(m => `<option ${rec.marital === m ? "selected" : ""}>${esc(m)}</option>`).join("")}
      </select>
      <div class="grid2">
        <div><label>ജോലി</label><input id="mf_job" value="${esc(rec.job || "")}" ${canEdit ? "" : "disabled"}></div>
        <div><label>ജോലി സ്ഥലം</label><input id="mf_jobplace" value="${esc(rec.jobPlace || "")}" ${canEdit ? "" : "disabled"}></div>
      </div>
      <div class="grid2">
        <div><label>മതപരമായ തുടർ വിദ്യാഭ്യാസം</label><input id="mf_religiousEdu" value="${esc(rec.religiousEdu || "")}" ${canEdit ? "" : "disabled"}></div>
        <div><label>ഭൗതിക വിദ്യാഭ്യാസം</label><input id="mf_secularEdu" value="${esc(rec.secularEdu || "")}" ${canEdit ? "" : "disabled"}></div>
      </div>
      <label>ബ്ലഡ് ഗ്രൂപ്പ്</label>
      <select id="mf_blood" ${canEdit ? "" : "disabled"}>
        <option value="">-</option>
        ${D.BLOOD_GROUPS.map(b => `<option ${rec.bloodGroup === b ? "selected" : ""}>${esc(b)}</option>`).join("")}
      </select>
      <label>വിലാസം</label>
      <textarea id="mf_address" ${canEdit ? "" : "disabled"}>${esc(rec.address || "")}</textarea>
      ${canEdit ? `
      <div class="row" style="margin-top:18px">
        ${rec.approval !== "approved" ? '<button type="button" class="btn sm" id="mf_approve">✅ അംഗീകരിക്കുക</button>' : ""}
        <button type="submit" class="btn sm ghost">സേവ് ചെയ്യുക</button>
        <button type="button" class="btn sm danger" id="mf_delete">🗑️ നീക്കം ചെയ്യുക</button>
      </div>` : '<p class="help">നിങ്ങളുടെ ജില്ലയിലെ അംഗം അല്ലാത്തതിനാൽ തിരുത്താൻ കഴിയില്ല.</p>'}
      <div class="err" id="mf_err" hidden></div>
    `;

    const studytypeSel = $("mf_studytype");
    if (studytypeSel) studytypeSel.addEventListener("change", () => { $("mf_prevWrap").hidden = studytypeSel.value !== "humaidi_only"; });

    if (canEdit) {
      $("memForm").onsubmit = async (e) => {
        e.preventDefault();
        const updates = {
          name: $("mf_name").value.trim(),
          phone: $("mf_phone").value.trim(),
          batch: Number($("mf_batch").value),
          studyType: $("mf_studytype").value,
          prevInstitution: $("mf_studytype").value === "humaidi_only" ? $("mf_prevInstitution").value.trim() : "",
          marital: $("mf_marital").value,
          job: $("mf_job").value.trim(),
          jobPlace: $("mf_jobplace").value.trim(),
          religiousEdu: $("mf_religiousEdu").value.trim(),
          secularEdu: $("mf_secularEdu").value.trim(),
          bloodGroup: $("mf_blood").value,
          address: $("mf_address").value.trim()
        };
        try {
          await fb.update(fb.ref(fb.db, "alumni/" + district + "/" + id), updates);
          alumniCache[district][id] = { ...alumniCache[district][id], ...updates };
          if (alumniCache[district][id].approval === "approved") {
            await syncDirectoryEntry(district, id, alumniCache[district][id]);
          }
          renderMembers();
          closeMemberModal();
          toast("✅ വിവരങ്ങൾ അപ്ഡേറ്റ് ചെയ്തു");
        } catch (err) {
          $("mf_err").textContent = "പിശക്: " + (err.message || err);
          $("mf_err").hidden = false;
        }
      };
      const approveBtn = $("mf_approve");
      if (approveBtn) approveBtn.addEventListener("click", async () => {
        try {
          await fb.update(fb.ref(fb.db, "alumni/" + district + "/" + id), { approval: "approved" });
          alumniCache[district][id].approval = "approved";
          await syncDirectoryEntry(district, id, alumniCache[district][id]);
          renderMembers(); closeMemberModal();
          toast("✅ അംഗീകരിച്ചു (ഡയറക്ടറിയിൽ ഉൾപ്പെടുത്തി)");
        } catch (err) { toast("പിശക്: " + (err.message || err)); }
      });
      $("mf_delete").addEventListener("click", async () => {
        if (!confirm(rec.name + " എന്ന അംഗത്തെ ശരിക്കും നീക്കം ചെയ്യണോ?")) return;
        try {
          await fb.remove(fb.ref(fb.db, "alumni/" + district + "/" + id));
          await removeDirectoryEntry(district, id);
          delete alumniCache[district][id];
          renderMembers(); closeMemberModal();
          toast("🗑️ നീക്കം ചെയ്തു");
        } catch (err) { toast("പിശക്: " + (err.message || err)); }
      });
    }
    $("memModalBg").hidden = false;
  }
  function closeMemberModal() { $("memModalBg").hidden = true; }
  $("memModalClose").addEventListener("click", closeMemberModal);
  $("memModalBg").addEventListener("click", (e) => { if (e.target.id === "memModalBg") closeMemberModal(); });

  // ---------------- ANNOUNCEMENTS ----------------
  function buildAnnounceScopeRadios(isMain) {
    const opts = isMain ? [
      { id: "all", label: "എല്ലാ ഹുമൈദികൾക്കും" },
      { id: "district", label: "ഒരു ജില്ലയിലെ എല്ലാവർക്കും" },
      { id: "batch", label: "ഒരു ബാച്ചിന് (എല്ലാ ജില്ലയിലും)" },
      { id: "district_batch", label: "ഒരു ജില്ലയിലെ ഒരു ബാച്ചിന്" }
    ] : [
      { id: "district", label: "എന്റെ ജില്ലയിലെ എല്ലാവർക്കും" },
      { id: "district_batch", label: "എന്റെ ജില്ലയിലെ ഒരു ബാച്ചിന്" }
    ];
    $("an_scopeRadios").innerHTML = opts.map((o, i) => `
      <label><input type="radio" name="an_scope" value="${o.id}" ${i === 0 ? "checked" : ""}> ${o.label}</label>`).join("");
    fillSelect($("an_scopeDistrict"), D.DISTRICTS, null);
    updateAnnounceScopeUI();
    document.querySelectorAll('input[name="an_scope"]').forEach(r => r.addEventListener("change", updateAnnounceScopeUI));
    loadSentAnnouncements();
  }
  function updateAnnounceScopeUI() {
    const val = (document.querySelector('input[name="an_scope"]:checked') || {}).value;
    $("an_districtWrap").hidden = !(val === "district" || val === "district_batch") || myRole !== D.ROLES.MAIN;
    $("an_batchWrap").hidden = !(val === "batch" || val === "district_batch");
  }

  $("annForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("annErr").hidden = true;
    const scopeType = (document.querySelector('input[name="an_scope"]:checked') || {}).value;
    const title = $("an_title").value.trim(), body = $("an_body").value.trim();
    if (!title || !body) { $("annErr").textContent = "തലക്കെട്ടും വിവരണവും നൽകുക."; $("annErr").hidden = false; return; }

    const record = { title, body, scopeType, createdAt: Date.now(), createdBy: myUid, createdByName: myName };
    if (scopeType === "district") record.scopeDistrict = myRole === D.ROLES.MAIN ? $("an_scopeDistrict").value : myDistrict;
    if (scopeType === "batch") record.scopeBatch = Number($("an_scopeBatch").value);
    if (scopeType === "district_batch") {
      record.scopeDistrict = myRole === D.ROLES.MAIN ? $("an_scopeDistrict").value : myDistrict;
      record.scopeBatch = Number($("an_scopeBatch").value);
    }
    if ((scopeType === "district" || scopeType === "district_batch") && !record.scopeDistrict) {
      $("annErr").textContent = "ജില്ല തിരഞ്ഞെടുക്കുക."; $("annErr").hidden = false; return;
    }
    if ((scopeType === "batch" || scopeType === "district_batch") && !record.scopeBatch) {
      $("annErr").textContent = "ബാച്ച് നൽകുക."; $("annErr").hidden = false; return;
    }

    try {
      const newRef = fb.push(fb.ref(fb.db, "announcements"));
      await fb.set(newRef, record);
      $("annForm").reset();
      updateAnnounceScopeUI();
      toast("📢 അറിയിപ്പ് അയച്ചു");
      loadSentAnnouncements();
    } catch (err) {
      $("annErr").textContent = "പിശക്: " + (err.message || err);
      $("annErr").hidden = false;
    }
  });

  async function loadSentAnnouncements() {
    $("sentAnnList").innerHTML = '<div class="loading">ലോഡ് ചെയ്യുന്നു...</div>';
    try {
      const snap = await fb.get(fb.ref(fb.db, "announcements"));
      const val = snap.val() || {};
      let list = Object.keys(val).map(k => ({ id: k, ...val[k] }));
      if (myRole !== D.ROLES.MAIN) list = list.filter(a => a.createdBy === myUid || a.scopeDistrict === myDistrict);
      list.sort((a, b) => b.createdAt - a.createdAt);
      if (!list.length) { $("sentAnnList").innerHTML = '<div class="loading">ഇതുവരെ അറിയിപ്പുകൾ ഇല്ല.</div>'; return; }
      $("sentAnnList").innerHTML = list.map(a => `
        <div class="annote">
          <div class="scope">${scopeLabel(a)}</div>
          <h3>${esc(a.title)}</h3><p>${esc(a.body)}</p>
          <time>${new Date(a.createdAt).toLocaleDateString("ml-IN", { year: "numeric", month: "long", day: "numeric" })} &middot; ${esc(a.createdByName || "")}</time>
        </div>`).join("");
    } catch (err) {
      $("sentAnnList").innerHTML = '<div class="loading">പിശക്: ' + esc(err.message || err) + '</div>';
    }
  }
  function scopeLabel(a) {
    if (a.scopeType === "all") return "എല്ലാവർക്കും";
    if (a.scopeType === "district") return "ജില്ല: " + a.scopeDistrict;
    if (a.scopeType === "batch") return "ബാച്ച്: " + a.scopeBatch;
    if (a.scopeType === "district_batch") return "ജില്ല: " + a.scopeDistrict + " · ബാച്ച്: " + a.scopeBatch;
    return "";
  }

  // ---------------- BLOOD GROUP SEARCH ----------------
  async function runBloodSearch() {
    const group = $("b_group").value;
    if (!group) { $("b_tbody").innerHTML = '<tr><td colspan="4" class="loading">ബ്ലഡ് ഗ്രൂപ്പ് തിരഞ്ഞെടുക്കുക</td></tr>'; return; }
    let list = flatAlumni().filter(a => a.bloodGroup === group && a.approval === "approved");
    const distFilter = myRole === D.ROLES.MAIN ? $("b_district").value : myDistrict;
    if (distFilter) list = list.filter(a => a.district === distFilter);
    $("b_stat").textContent = list.length + " പേർ കണ്ടെത്തി (" + group + ")";
    if (!list.length) { $("b_tbody").innerHTML = '<tr><td colspan="4" class="loading">ആരെയും കണ്ടെത്തിയില്ല</td></tr>'; return; }
    $("b_tbody").innerHTML = list.map(a => `<tr><td>${esc(a.name)}</td><td>${esc(a.phone)}</td><td>${esc(a.district)}</td><td><span class="tag blood">${esc(a.bloodGroup)}</span></td></tr>`).join("");
  }
  $("b_group").addEventListener("change", runBloodSearch);
  $("b_district").addEventListener("change", runBloodSearch);

  // ---------------- DISTRICT ADMINS (main only) ----------------
  async function loadAdmins() {
    $("adminsTbody").innerHTML = '<tr><td colspan="3" class="loading">ലോഡ് ചെയ്യുന്നു...</td></tr>';
    try {
      const snap = await fb.get(fb.ref(fb.db, "admins"));
      adminsCache = snap.val() || {};
      const list = Object.keys(adminsCache).map(uid => ({ uid, ...adminsCache[uid] })).filter(a => a.role === "district");
      if (!list.length) { $("adminsTbody").innerHTML = '<tr><td colspan="3" class="loading">ഇതുവരെ ജില്ലാ അഡ്മിൻമാർ ഇല്ല</td></tr>'; return; }
      $("adminsTbody").innerHTML = list.map(a => `<tr><td>${esc(a.name)}</td><td>${esc(a.district)}</td><td>${esc(a.email)}</td></tr>`).join("");
    } catch (err) {
      $("adminsTbody").innerHTML = '<tr><td colspan="3" class="loading">പിശക്: ' + esc(err.message || err) + '</td></tr>';
    }
  }

  $("addAdminForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("addAdminErr").hidden = true;
    const name = $("na_name").value.trim(), district = $("na_district").value,
      email = $("na_email").value.trim(), pass = $("na_pass").value;
    if (!name || !district || !email || pass.length < 6) {
      $("addAdminErr").textContent = "എല്ലാ കോളങ്ങളും ശരിയായി പൂരിപ്പിക്കുക (പാസ്‌വേഡ് ചുരുങ്ങിയത് 6 അക്ഷരം)."; $("addAdminErr").hidden = false; return;
    }
    const btn = e.target.querySelector('button[type="submit"]');
    btn.disabled = true; btn.textContent = "ചേർക്കുന്നു...";
    try {
      const uid = await fb.createDistrictAdminAuthUser(email, pass);
      await fb.set(fb.ref(fb.db, "admins/" + uid), { role: "district", district, name, email });
      $("addAdminForm").reset();
      toast("✅ ജില്ലാ അഡ്മിൻ ചേർത്തു");
      loadAdmins();
    } catch (err) {
      $("addAdminErr").textContent = "പിശക്: " + (err.message || err);
      $("addAdminErr").hidden = false;
    } finally {
      btn.disabled = false; btn.textContent = "അഡ്മിൻ ചേർക്കുക";
    }
  });

  // ---------------- PRINT / PDF ----------------
  function buildPrintTable(title, rows, columns) {
    const head = columns.map(c => `<th>${esc(c.label)}</th>`).join("");
    const body = rows.map(r => `<tr>${columns.map(c => `<td>${esc(r[c.key] ?? "")}</td>`).join("")}</tr>`).join("");
    $("printArea").innerHTML = `
      <h2 style="font-family:sans-serif">All Humaidees — ${esc(title)}</h2>
      <p style="font-family:sans-serif;color:#555">ആകെ: ${rows.length} &middot; തീയതി: ${new Date().toLocaleDateString("ml-IN")}</p>
      <table style="width:100%;border-collapse:collapse;font-family:sans-serif;font-size:13px">
        <thead><tr style="background:#eee">${head}</tr></thead>
        <tbody>${body}</tbody>
      </table>`;
    // basic print styling for table borders
    document.querySelectorAll("#printArea td,#printArea th").forEach(el => { el.style.border = "1px solid #999"; el.style.padding = "5px 7px"; el.style.textAlign = "left"; });
    window.print();
  }

  $("m_printBtn").addEventListener("click", () => {
    const rows = [];
    document.querySelectorAll("#m_tbody tr.memRow").forEach(tr => {
      const rec = (alumniCache[tr.dataset.district] || {})[tr.dataset.id];
      if (rec) rows.push({ ...rec, district: tr.dataset.district, studyTypeLabel: rec.studyType === "humaidi_only" ? "ഹുമൈദി മാത്രം" : "ദഅ്‌വ മുതൽ", approvalLabel: rec.approval === "approved" ? "അംഗീകരിച്ചു" : "കാത്തിരിക്കുന്നു" });
    });
    buildPrintTable("അംഗങ്ങളുടെ പട്ടിക", rows, [
      { key: "name", label: "പേര്" }, { key: "phone", label: "ഫോൺ" }, { key: "district", label: "ജില്ല" },
      { key: "batch", label: "ബാച്ച്" }, { key: "studyTypeLabel", label: "വിഭാഗം" },
      { key: "bloodGroup", label: "ബ്ലഡ് ഗ്രൂപ്പ്" }, { key: "approvalLabel", label: "നില" }
    ]);
  });

  $("b_printBtn").addEventListener("click", () => {
    const group = $("b_group").value || "-";
    const rows = [];
    document.querySelectorAll("#b_tbody tr").forEach(tr => {
      const tds = tr.querySelectorAll("td");
      if (tds.length === 4) rows.push({ name: tds[0].textContent, phone: tds[1].textContent, district: tds[2].textContent, blood: tds[3].textContent });
    });
    buildPrintTable("ബ്ലഡ് ഗ്രൂപ്പ് " + group + " — പട്ടിക", rows, [
      { key: "name", label: "പേര്" }, { key: "phone", label: "ഫോൺ" }, { key: "district", label: "ജില്ല" }, { key: "blood", label: "ബ്ലഡ് ഗ്രൂപ്പ്" }
    ]);
  });

})();
