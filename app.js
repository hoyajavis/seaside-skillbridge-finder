(function () {
  "use strict";

  const DATA = window.FINDER_DATA;
  const COMMUTE_ZONES = [
    { id: "Remote", label: "Remote (0 mi)" },
    { id: "Local", label: "Local (1–20 mi)" },
    { id: "Mid-Range", label: "Mid-Range (21–50 mi)" },
    { id: "South Bay", label: "South Bay (>50 mi)" }
  ];
  const WORK_MODES = ["On-Site", "Hybrid", "Remote-Eligible"];
  const CONVERSIONS = ["Direct-Hire Pipeline", "Cert / Licensing Track", "Exploratory OJT"];
  const CAP_BUCKETS = [
    { id: "Fits (Full)", label: "Fits (Full)" },
    { id: "Fits (Tailor Length)", label: "Fits (Tailor Length)" },
    { id: "Exceeds Cap – Check DIB 180d", label: "Check DIB 180d" },
    { id: "Exceeds Cap / ETP", label: "Exceeds Cap / ETP" }
  ];
  const STORAGE_KEY = "seaside_skillbridge_finder_v1";
  const THEME_KEY = "seaside_skillbridge_theme";

  function defaultEasDate() {
    const d = new Date();
    d.setFullYear(d.getFullYear() + 1);
    return formatLocalDate(d);
  }

  function formatLocalDate(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function subtractDays(dateStr, days) {
    if (!dateStr) return "—";
    const parts = dateStr.split("-").map(Number);
    if (parts.length !== 3 || parts.some(isNaN)) return "—";
    const d = new Date(parts[0], parts[1] - 1, parts[2]);
    d.setDate(d.getDate() - days);
    return formatLocalDate(d);
  }

  function getZone(dist) {
    if (dist === 0) return "Remote";
    if (dist <= 20) return "Local";
    if (dist <= 50) return "Mid-Range";
    return "South Bay";
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function computeProfilePolicy(profile) {
    if (!profile.branch || !DATA.branches[profile.branch]) return null;
    const bObj = DATA.branches[profile.branch];
    const rankKey = bObj.ranks[profile.rank] ? profile.rank : "E-6 to E-7";
    const rObj = bObj.ranks[rankKey];
    const leave = Math.max(0, Math.min(180, Number(profile.leave) || 0));
    const maxDays = rObj.maxDays;
    const netDays = maxDays === 0
      ? 0
      : (bObj.inclusiveLeave ? Math.max(0, maxDays - leave) : Math.min(maxDays, Math.max(0, 180 - leave)));
    const standardStart = netDays === 0
      ? "ETP Required"
      : subtractDays(profile.eas, bObj.inclusiveLeave ? maxDays : Math.min(180, netDays + leave));
    const dibStart = subtractDays(profile.eas, 180);
    return {
      branch: profile.branch,
      rank: rankKey,
      cat: rObj.cat,
      maxDays,
      netDays,
      leave,
      inclusiveLeave: bObj.inclusiveLeave,
      approver: rObj.approver,
      policy: bObj.policy,
      leaveRule: bObj.leaveRule,
      dibRule: bObj.dibRule,
      standardStart,
      dibStart
    };
  }

  function evaluateCapFit(opp, policy) {
    if (!policy) return null;
    if (policy.netDays === 0) return "ETP Required";
    if (opp.maxDays <= policy.netDays) return "Fits (Full)";
    if (opp.minDays <= policy.netDays) return "Fits (Tailor Length)";
    if (opp.dib !== "No" && policy.branch !== "Coast Guard") return "Exceeds Cap – Check DIB 180d";
    return "Exceeds Cap";
  }

  function capBucketOf(capFit) {
    if (!capFit) return "";
    if (capFit === "Exceeds Cap" || capFit === "ETP Required") return "Exceeds Cap / ETP";
    return capFit;
  }

  function capBadgeClass(capFit) {
    if (capFit === "Fits (Full)") return "badge-success";
    if (capFit === "Fits (Tailor Length)") return "badge-link";
    if (capFit === "Exceeds Cap – Check DIB 180d") return "badge-warning";
    return "badge-error";
  }

  const state = {
    profile: { branch: "", rank: "E-6 to E-7", eas: defaultEasDate(), leave: 0 },
    filters: {
      q: "",
      tracks: [],
      trackLogic: "OR",
      modes: [],
      zones: [],
      capBuckets: [],
      fitOnly: false,
      dibOnly: false,
      conversions: [],
      shortlistOnly: false
    },
    sort: "best",
    view: "cards",
    savedIds: [],
    detailId: null
  };

  function safeReadStorage() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.savedIds)) {
        state.savedIds = parsed.savedIds.filter(n => typeof n === "number");
      }
      if (parsed.profile && typeof parsed.profile === "object") {
        if (typeof parsed.profile.branch === "string" && (parsed.profile.branch === "" || DATA.branches[parsed.profile.branch])) {
          state.profile.branch = parsed.profile.branch;
        }
        if (typeof parsed.profile.rank === "string" && DATA.rankOrder.includes(parsed.profile.rank)) {
          state.profile.rank = parsed.profile.rank;
        }
        if (typeof parsed.profile.eas === "string" && /^\d{4}-\d{2}-\d{2}$/.test(parsed.profile.eas)) {
          state.profile.eas = parsed.profile.eas;
        }
        if (typeof parsed.profile.leave === "number" && !isNaN(parsed.profile.leave)) {
          state.profile.leave = Math.max(0, Math.min(180, parsed.profile.leave));
        }
      }
    } catch (_) {}
  }

  function safeWriteStorage() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        savedIds: state.savedIds,
        profile: state.profile
      }));
    } catch (_) {}
  }

  function currentThemeMode() {
    const attr = document.documentElement.getAttribute("data-theme");
    if (attr === "dark" || attr === "light") return attr;
    if (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) return "dark";
    return "light";
  }

  function updateThemeButton() {
    const btn = document.getElementById("btn-theme-toggle");
    if (!btn) return;
    const mode = currentThemeMode();
    btn.textContent = mode === "dark" ? "Light Mode" : "Dark Mode";
  }

  function toggleTheme() {
    const next = currentThemeMode() === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch (_) {}
    updateThemeButton();
  }

  function loadHashState() {
    const raw = window.location.hash.replace(/^#/, "");
    if (!raw) return;
    const params = new URLSearchParams(raw);
    if (params.has("b")) {
      const b = params.get("b");
      if (b === "" || DATA.branches[b]) state.profile.branch = b;
    }
    if (params.has("r") && DATA.rankOrder.includes(params.get("r"))) state.profile.rank = params.get("r");
    if (params.has("e") && /^\d{4}-\d{2}-\d{2}$/.test(params.get("e"))) state.profile.eas = params.get("e");
    if (params.has("l")) state.profile.leave = Math.max(0, Math.min(180, Number(params.get("l")) || 0));
    if (params.has("q")) state.filters.q = params.get("q") || "";
    if (params.has("t")) state.filters.tracks = params.get("t").split("|").filter(x => DATA.canonicalTracks.some(c => c.id === x));
    if (params.get("tl") === "AND") state.filters.trackLogic = "AND";
    if (params.has("m")) state.filters.modes = params.get("m").split("|").filter(x => WORK_MODES.includes(x));
    if (params.has("z")) state.filters.zones = params.get("z").split("|").filter(x => COMMUTE_ZONES.some(c => c.id === x));
    if (params.has("c")) state.filters.capBuckets = params.get("c").split("|").filter(Boolean);
    if (params.get("fo") === "1") state.filters.fitOnly = true;
    if (params.get("dib") === "1") state.filters.dibOnly = true;
    if (params.has("cv")) state.filters.conversions = params.get("cv").split("|").filter(x => CONVERSIONS.includes(x));
    if (params.get("sl") === "1") state.filters.shortlistOnly = true;
    if (params.has("s")) state.sort = params.get("s") || "best";
    if (params.get("v") === "table") state.view = "table";
  }

  function syncHashState() {
    const params = new URLSearchParams();
    if (state.profile.branch) params.set("b", state.profile.branch);
    if (state.profile.branch && state.profile.rank !== "E-6 to E-7") params.set("r", state.profile.rank);
    if (state.profile.leave > 0) params.set("l", String(state.profile.leave));
    if (state.profile.branch && state.profile.eas) params.set("e", state.profile.eas);
    if (state.filters.q.trim()) params.set("q", state.filters.q.trim());
    if (state.filters.tracks.length) params.set("t", state.filters.tracks.join("|"));
    if (state.filters.trackLogic === "AND") params.set("tl", "AND");
    if (state.filters.modes.length) params.set("m", state.filters.modes.join("|"));
    if (state.filters.zones.length) params.set("z", state.filters.zones.join("|"));
    if (state.filters.capBuckets.length) params.set("c", state.filters.capBuckets.join("|"));
    if (state.filters.fitOnly) params.set("fo", "1");
    if (state.filters.dibOnly) params.set("dib", "1");
    if (state.filters.conversions.length) params.set("cv", state.filters.conversions.join("|"));
    if (state.filters.shortlistOnly) params.set("sl", "1");
    if (state.sort !== "best") params.set("s", state.sort);
    if (state.view !== "cards") params.set("v", state.view);
    const hash = params.toString();
    try {
      history.replaceState(null, "", hash ? `#${hash}` : window.location.pathname + window.location.search);
    } catch (_) {
      window.location.hash = hash;
    }
  }

  function matchesNonFacet(opp, policy, omitFacet) {
    const f = state.filters;
    if (f.shortlistOnly && !state.savedIds.includes(opp.id)) return false;

    if (f.q.trim()) {
      const needle = f.q.trim().toLowerCase();
      const hay = `${opp.host} ${opp.program} ${opp.city} ${opp.tracks.join(" ")} ${opp.roles} ${opp.prereqs} ${opp.notes} ${opp.poc}`.toLowerCase();
      if (!hay.includes(needle)) return false;
    }

    if (omitFacet !== "tracks" && f.tracks.length > 0) {
      if (f.trackLogic === "AND") {
        if (!f.tracks.every(t => opp.tracks.includes(t))) return false;
      } else {
        if (!f.tracks.some(t => opp.tracks.includes(t))) return false;
      }
    }

    if (omitFacet !== "modes" && f.modes.length > 0) {
      if (!f.modes.includes(opp.mode)) return false;
    }

    if (omitFacet !== "zones" && f.zones.length > 0) {
      if (!f.zones.includes(getZone(opp.dist))) return false;
    }

    if (omitFacet !== "conversions" && f.conversions.length > 0) {
      if (!f.conversions.includes(opp.conversion)) return false;
    }

    if (f.dibOnly) {
      if (!(opp.dib.includes("Likely DIB") || opp.dib.includes("Confirmed"))) return false;
    }

    if (policy) {
      const capFit = evaluateCapFit(opp, policy);
      if (f.fitOnly) {
        if (!(capFit === "Fits (Full)" || capFit === "Fits (Tailor Length)" || capFit === "Exceeds Cap – Check DIB 180d")) {
          return false;
        }
      }
      if (omitFacet !== "capBuckets" && f.capBuckets.length > 0) {
        if (!f.capBuckets.includes(capBucketOf(capFit))) return false;
      }
    }

    return true;
  }

  function sortOpportunities(list, policy) {
    const capScore = {
      "Fits (Full)": 0,
      "Fits (Tailor Length)": 1,
      "Exceeds Cap – Check DIB 180d": 2,
      "Exceeds Cap": 3,
      "ETP Required": 4
    };
    const arr = list.slice();
    arr.sort((a, b) => {
      if (state.sort === "nearest") return a.dist - b.dist || a.host.localeCompare(b.host);
      if (state.sort === "shortest") return a.minDays - b.minDays || a.dist - b.dist || a.host.localeCompare(b.host);
      if (state.sort === "host") return a.host.localeCompare(b.host);
      if (state.sort === "tracks") return b.tracks.length - a.tracks.length || a.dist - b.dist || a.host.localeCompare(b.host);
      if (policy) {
        const ca = capScore[evaluateCapFit(a, policy)] ?? 5;
        const cb = capScore[evaluateCapFit(b, policy)] ?? 5;
        if (ca !== cb) return ca - cb;
      }
      const sa = state.savedIds.includes(a.id) ? 0 : 1;
      const sb = state.savedIds.includes(b.id) ? 0 : 1;
      if (sa !== sb) return sa - sb;
      if (a.dist !== b.dist) return a.dist - b.dist;
      return a.host.localeCompare(b.host);
    });
    return arr;
  }

  function showToast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.add("hidden"), 2500);
  }

  function copyText(text, successMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => showToast(successMsg)).catch(() => fallbackCopy(text, successMsg));
    } else {
      fallbackCopy(text, successMsg);
    }
  }

  function fallbackCopy(text, successMsg) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      showToast(successMsg);
    } catch (_) {
      showToast("Copy unavailable in this browser.");
    }
    document.body.removeChild(ta);
  }

  function toggleArrayValue(arr, val) {
    const idx = arr.indexOf(val);
    if (idx === -1) arr.push(val);
    else arr.splice(idx, 1);
  }

  function populateSelectors() {
    const selRank = document.getElementById("sel-rank");
    selRank.innerHTML = DATA.rankOrder
      .map(r => `<option value="${escapeHtml(r)}">${escapeHtml(r)}</option>`)
      .join("");
    document.getElementById("track-key-drawer").innerHTML = DATA.canonicalTracks
      .map(t => `<div><strong>${escapeHtml(t.id)}:</strong> <span class="muted-text">${escapeHtml(t.desc)}</span></div>`)
      .join("");
    if (DATA.meta && DATA.meta.syncedAt) {
      document.getElementById("footer-sync-meta").textContent =
        `Seaside / Monterey DoD SkillBridge Toolkit • ${DATA.opportunities.length} verified programs • Policies ${DATA.meta.policyVersion} • Synced ${DATA.meta.syncedAt}`;
    }
  }

  function renderProfile(policy) {
    document.getElementById("sel-branch").value = state.profile.branch;
    const selRank = document.getElementById("sel-rank");
    selRank.disabled = !state.profile.branch;
    selRank.value = state.profile.rank;
    document.getElementById("inp-eas").value = state.profile.eas;
    document.getElementById("inp-leave").value = String(state.profile.leave);

    const mobileLbl = document.getElementById("mobile-profile-label");
    const readout = document.getElementById("policy-readout");
    const inlineSummary = document.getElementById("profile-summary-inline");

    if (!policy) {
      mobileLbl.textContent = "Military Cap Calculator: All Branches";
      readout.classList.add("hidden");
      inlineSummary.textContent = "";
      return;
    }

    mobileLbl.textContent = `Cap: ${policy.branch} ${policy.rank} (${policy.netDays}d net)`;
    readout.classList.remove("hidden");
    inlineSummary.textContent = `• ${policy.branch} ${policy.rank} (${policy.netDays}d net)`;

    document.getElementById("readout-max-days").textContent = policy.maxDays === 0 ? `${policy.cat}` : `${policy.maxDays} days (${policy.cat})`;
    const netEl = document.getElementById("readout-net-days");
    netEl.textContent = policy.maxDays === 0 ? "0 days (ETP)" : `${policy.netDays} days`;
    netEl.className = "metric-value " + (policy.netDays === 0 ? "metric-error" : policy.netDays < 90 ? "metric-warning" : "metric-success");

    document.getElementById("readout-approver").textContent = policy.approver;
    document.getElementById("readout-start").textContent = policy.standardStart;
    document.getElementById("readout-dib-start").textContent = policy.dibStart;
    document.getElementById("readout-policy-citation").textContent = `Policy: ${policy.policy}`;
    document.getElementById("detail-leave-rule").textContent = policy.leaveRule;
    document.getElementById("detail-dib-rule").textContent = policy.dibRule;

    const alertBox = document.getElementById("readout-leave-alert");
    if (policy.inclusiveLeave && policy.leave > 0) {
      alertBox.className = "policy-alert badge-warning";
      alertBox.textContent = `${policy.branch} inclusive cap active: your ${policy.leave} planned terminal leave/PTDY days deduct directly from the ${policy.maxDays}d cap, leaving ${policy.netDays} net SkillBridge days (SkillBridge must precede leave).`;
      alertBox.classList.remove("hidden");
    } else if (policy.netDays === 0) {
      alertBox.className = "policy-alert badge-error";
      alertBox.textContent = policy.cat.includes("USSF")
        ? "Space Force does not currently have Warrant Officers; select an Enlisted or Officer tier."
        : "Your branch/rank tier requires an approved Exception to Policy (ETP) or qualifying DIB waiver before enrolling.";
      alertBox.classList.remove("hidden");
    } else {
      alertBox.classList.add("hidden");
    }
  }

  function renderFacets(policy) {
    const f = state.filters;

    document.getElementById("btn-mode-or").className = f.trackLogic === "OR" ? "seg-active" : "";
    document.getElementById("btn-mode-and").className = f.trackLogic === "AND" ? "seg-active" : "";

    const trackBase = DATA.opportunities.filter(o => matchesNonFacet(o, policy, "tracks"));
    document.getElementById("facet-tracks").innerHTML = DATA.canonicalTracks.map(t => {
      const active = f.tracks.includes(t.id);
      const count = f.trackLogic === "AND" && f.tracks.length > 0 && !active
        ? trackBase.filter(o => f.tracks.every(sel => o.tracks.includes(sel)) && o.tracks.includes(t.id)).length
        : trackBase.filter(o => o.tracks.includes(t.id)).length;
      return `<button type="button" data-facet="track" data-val="${escapeHtml(t.id)}"
        class="chip ${active ? "chip-active" : ""}">
        <span>${escapeHtml(t.id)}</span>
        <span class="chip-count">(${count})</span>
      </button>`;
    }).join("");

    const capBase = DATA.opportunities.filter(o => matchesNonFacet(o, policy, "capBuckets"));
    const capWrap = document.getElementById("facet-capfit");
    const capHint = document.getElementById("capfit-hint");
    const chkFitOnly = document.getElementById("chk-fit-only");
    chkFitOnly.disabled = !policy;
    chkFitOnly.checked = f.fitOnly;
    if (!policy) {
      capWrap.innerHTML = "";
      capHint.classList.remove("hidden");
    } else {
      capHint.classList.add("hidden");
      capWrap.innerHTML = CAP_BUCKETS.map(b => {
        const active = f.capBuckets.includes(b.id);
        const count = capBase.filter(o => capBucketOf(evaluateCapFit(o, policy)) === b.id).length;
        return `<button type="button" data-facet="cap" data-val="${escapeHtml(b.id)}"
          class="chip ${active ? "chip-active" : ""}">
          <span>${escapeHtml(b.label)}</span>
          <span class="chip-count">(${count})</span>
        </button>`;
      }).join("");
    }

    const modeBase = DATA.opportunities.filter(o => matchesNonFacet(o, policy, "modes"));
    document.getElementById("facet-mode").innerHTML = WORK_MODES.map(m => {
      const active = f.modes.includes(m);
      const count = modeBase.filter(o => o.mode === m).length;
      return `<button type="button" data-facet="mode" data-val="${escapeHtml(m)}"
        class="chip ${active ? "chip-active" : ""}">
        <span>${escapeHtml(m)}</span>
        <span class="chip-count">(${count})</span>
      </button>`;
    }).join("");

    const zoneBase = DATA.opportunities.filter(o => matchesNonFacet(o, policy, "zones"));
    document.getElementById("facet-zone").innerHTML = COMMUTE_ZONES.map(z => {
      const active = f.zones.includes(z.id);
      const count = zoneBase.filter(o => getZone(o.dist) === z.id).length;
      return `<button type="button" data-facet="zone" data-val="${escapeHtml(z.id)}"
        class="chip ${active ? "chip-active" : ""}">
        <span>${escapeHtml(z.label)}</span>
        <span class="chip-count">(${count})</span>
      </button>`;
    }).join("");

    const convBase = DATA.opportunities.filter(o => matchesNonFacet(o, policy, "conversions"));
    document.getElementById("facet-conversion").innerHTML = CONVERSIONS.map(c => {
      const active = f.conversions.includes(c);
      const count = convBase.filter(o => o.conversion === c).length;
      return `<button type="button" data-facet="conv" data-val="${escapeHtml(c)}"
        class="chip ${active ? "chip-active" : ""}">
        <span>${escapeHtml(c)}</span>
        <span class="chip-count">(${count})</span>
      </button>`;
    }).join("");

    document.getElementById("chk-dib-only").checked = f.dibOnly;
    document.getElementById("chk-shortlist-only").checked = f.shortlistOnly;

    const btnShortlist = document.getElementById("btn-shortlist-toggle");
    btnShortlist.className = `btn ${f.shortlistOnly ? "btn-primary" : ""}`;
    document.getElementById("shortlist-count").textContent = String(state.savedIds.length);
  }

  function renderActiveChips() {
    const f = state.filters;
    const chips = [];
    if (f.q.trim()) chips.push({ type: "q", val: "", label: `Search: "${f.q.trim()}"` });
    f.tracks.forEach(t => chips.push({ type: "track", val: t, label: `Track: ${t}` }));
    f.modes.forEach(m => chips.push({ type: "mode", val: m, label: `Mode: ${m}` }));
    f.zones.forEach(z => chips.push({ type: "zone", val: z, label: `Zone: ${z}` }));
    f.capBuckets.forEach(c => chips.push({ type: "cap", val: c, label: `Cap: ${c}` }));
    if (f.fitOnly) chips.push({ type: "fitOnly", val: "", label: "Cap-Fitting / DIB Only" });
    if (f.dibOnly) chips.push({ type: "dibOnly", val: "", label: "Likely DIB / Patriot Pipeline" });
    f.conversions.forEach(c => chips.push({ type: "conv", val: c, label: c }));
    if (f.shortlistOnly) chips.push({ type: "shortlistOnly", val: "", label: "★ Shortlist Only" });

    const mobileBadge = document.getElementById("mobile-filter-badge");
    if (chips.length > 0) {
      mobileBadge.textContent = String(chips.length);
      mobileBadge.classList.remove("hidden");
    } else {
      mobileBadge.classList.add("hidden");
    }

    const bar = document.getElementById("active-chips-bar");
    if (chips.length === 0) {
      bar.classList.add("hidden");
      bar.innerHTML = "";
      return;
    }

    bar.classList.remove("hidden");
    bar.innerHTML = chips.map(ch => `
      <button type="button" data-remove-type="${escapeHtml(ch.type)}" data-remove-val="${escapeHtml(ch.val)}"
        class="chip badge-primary">
        <span>${escapeHtml(ch.label)}</span>
        <span aria-hidden="true">&#10005;</span>
      </button>
    `).join("") + `
      <button type="button" id="btn-chips-clear" class="reset-link" style="padding:4px 8px;">
        Clear all
      </button>
    `;
  }

  function renderResults(filtered, policy) {
    const countStr = String(filtered.length);
    document.getElementById("result-count").textContent = countStr;
    document.getElementById("mobile-result-count").textContent = countStr;
    document.getElementById("header-match-badge").textContent = `${filtered.length} of ${DATA.opportunities.length} shown`;

    document.getElementById("btn-view-cards").className = state.view === "cards" ? "seg-active" : "";
    document.getElementById("btn-view-table").className = state.view === "table" ? "seg-active" : "";

    const emptyEl = document.getElementById("empty-state");
    const cardsEl = document.getElementById("results-cards");
    const tableWrap = document.getElementById("results-table-wrap");

    if (filtered.length === 0) {
      emptyEl.classList.remove("hidden");
      cardsEl.classList.add("hidden");
      tableWrap.classList.add("hidden");
      return;
    }

    emptyEl.classList.add("hidden");

    if (state.view === "cards") {
      cardsEl.classList.remove("hidden");
      tableWrap.classList.add("hidden");
      cardsEl.innerHTML = filtered.map(opp => {
        const saved = state.savedIds.includes(opp.id);
        const capFit = evaluateCapFit(opp, policy);
        const distLabel = opp.dist === 0 ? "Remote • 0 mi" : `${opp.city} • ${opp.dist} mi`;
        const dayLabel = opp.minDays === opp.maxDays ? `${opp.minDays}d` : `${opp.minDays}–${opp.maxDays}d`;
        const dibBadge = opp.dib.includes("Likely")
          ? `<span class="badge badge-warning">DIB Candidate</span>`
          : opp.dib.includes("Possible")
            ? `<span class="badge badge-neutral">DIB Possible</span>`
            : "";

        return `
          <article class="surface-card opp-card">
            <div class="card-body">
              <div class="card-top">
                <div style="min-width:0;">
                  <div class="card-host">${escapeHtml(opp.host)}</div>
                  <button type="button" data-open-detail="${opp.id}" class="card-program-btn">
                    ${escapeHtml(opp.program)}
                  </button>
                </div>
                <button type="button" data-star="${opp.id}" aria-label="Toggle shortlist"
                  class="btn star-btn ${saved ? "badge-warning" : ""}">
                  ${saved ? "&#9733;" : "&#9734;"}
                </button>
              </div>

              <div class="card-meta-row">
                <span class="muted-text">${escapeHtml(distLabel)}</span>
                <span class="muted-text">•</span>
                <span class="badge badge-neutral">${escapeHtml(opp.mode)}</span>
                <span class="badge badge-neutral">${escapeHtml(dayLabel)}</span>
                ${capFit ? `<span class="badge ${capBadgeClass(capFit)}">${escapeHtml(capFit)}</span>` : ""}
                ${dibBadge}
              </div>

              <div class="chip-wrap">
                ${opp.tracks.map(t => {
                  const active = state.filters.tracks.includes(t);
                  return `<button type="button" data-card-track="${escapeHtml(t)}"
                    class="chip ${active ? "chip-active" : "badge-primary"}" style="padding:2px 9px;">
                    ${escapeHtml(t)}
                  </button>`;
                }).join("")}
              </div>

              <p class="card-roles">${escapeHtml(opp.roles)}</p>
            </div>

            <div class="card-footer">
              <span class="muted-text" style="font-size:12px;">${escapeHtml(opp.conversion)}</span>
              <div class="card-actions">
                <button type="button" data-open-detail="${opp.id}" class="btn btn-sm">Details</button>
                <a href="${escapeHtml(opp.url)}" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-primary">
                  Apply &#8599;
                </a>
              </div>
            </div>
          </article>
        `;
      }).join("");
    } else {
      cardsEl.classList.add("hidden");
      tableWrap.classList.remove("hidden");
      document.getElementById("results-table-body").innerHTML = filtered.map(opp => {
        const saved = state.savedIds.includes(opp.id);
        const capFit = evaluateCapFit(opp, policy);
        const dayLabel = opp.minDays === opp.maxDays ? `${opp.minDays}d` : `${opp.minDays}–${opp.maxDays}d`;
        return `
          <tr>
            <td>
              <button type="button" data-star="${opp.id}" aria-label="Toggle shortlist"
                class="btn btn-sm ${saved ? "badge-warning" : ""}">
                ${saved ? "&#9733;" : "&#9734;"}
              </button>
            </td>
            <td style="min-width:210px;">
              <div class="card-host">${escapeHtml(opp.host)}</div>
              <button type="button" data-open-detail="${opp.id}" class="card-program-btn" style="font-size:13px;">
                ${escapeHtml(opp.program)}
              </button>
            </td>
            <td class="nowrap muted-text">
              ${opp.dist === 0 ? "Remote (0 mi)" : `${escapeHtml(opp.city)}<br>${opp.dist} mi`}
            </td>
            <td class="nowrap">
              <span class="badge badge-neutral">${escapeHtml(opp.mode)}</span>
            </td>
            <td style="min-width:190px;">
              <div class="chip-wrap">
                ${opp.tracks.map(t => `<span class="badge badge-pill badge-primary">${escapeHtml(t)}</span>`).join("")}
              </div>
            </td>
            <td class="nowrap">${escapeHtml(dayLabel)}</td>
            <td class="nowrap">
              ${capFit ? `<div><span class="badge ${capBadgeClass(capFit)}">${escapeHtml(capFit)}</span></div>` : ""}
              ${opp.dib !== "No" ? `<div class="muted-text" style="margin-top:4px;">${escapeHtml(opp.dib)}</div>` : ""}
            </td>
            <td class="nowrap" style="text-align:right;">
              <button type="button" data-open-detail="${opp.id}" class="btn btn-sm">Details</button>
              <a href="${escapeHtml(opp.url)}" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-primary">
                Apply &#8599;
              </a>
            </td>
          </tr>
        `;
      }).join("");
    }
  }

  function renderDetailModal(policy) {
    const modal = document.getElementById("detail-modal");
    if (state.detailId == null) {
      modal.classList.add("hidden");
      return;
    }
    const opp = DATA.opportunities.find(o => o.id === state.detailId);
    if (!opp) {
      modal.classList.add("hidden");
      return;
    }

    modal.classList.remove("hidden");
    document.getElementById("detail-host").textContent = opp.host;
    document.getElementById("detail-program").textContent = opp.program;
    document.getElementById("detail-location-row").innerHTML = `
      <span>${opp.dist === 0 ? "Remote from Seaside, CA (0 mi)" : `${escapeHtml(opp.city)} (${opp.dist} mi from Seaside)`}</span>
      <span>•</span>
      <span class="badge badge-neutral">${escapeHtml(opp.mode)}</span>
    `;

    const banner = document.getElementById("detail-cap-banner");
    const capFit = evaluateCapFit(opp, policy);
    if (!policy) {
      banner.className = "policy-alert badge-neutral";
      banner.textContent = "Select your Service Branch and Rank Tier in the calculator bar above for a personalized cap-fit verdict.";
    } else if (capFit === "Fits (Full)") {
      banner.className = "policy-alert badge-success";
      banner.textContent = `Full Fit for ${policy.branch} ${policy.rank}: Program duration (${opp.minDays}–${opp.maxDays}d) fits inside your ${policy.netDays} net available SkillBridge days (earliest start ${policy.standardStart}).`;
    } else if (capFit === "Fits (Tailor Length)") {
      banner.className = "policy-alert badge-link";
      banner.textContent = `Tailorable Fit (${opp.minDays}–${opp.maxDays}d listed vs. ${policy.netDays}d net cap): Ask the recruiter to issue a signed training plan matching ${policy.netDays} days starting ${policy.standardStart}.`;
    } else if (capFit === "Exceeds Cap – Check DIB 180d") {
      banner.className = "policy-alert badge-warning";
      banner.textContent = `Exceeds ${policy.netDays}d standard cap (${opp.minDays}–${opp.maxDays}d listed), but host is flagged "${opp.dib}". Ask for a written CAGE-code / DIB confirmation letter to pursue a 180d exception starting ${policy.dibStart}.`;
    } else {
      banner.className = "policy-alert badge-error";
      banner.textContent = `Exceeds ${policy.netDays}d net cap (${opp.minDays}–${opp.maxDays}d listed). Requires an Exception to Policy (ETP) or a custom shortened syllabus from the employer.`;
    }

    document.getElementById("detail-tracks").innerHTML = opp.tracks
      .map(t => `<span class="badge badge-pill badge-primary">${escapeHtml(t)}</span>`)
      .join("");
    document.getElementById("detail-roles").textContent = opp.roles;
    document.getElementById("detail-duration").textContent = `${opp.minDays}–${opp.maxDays} days • ${opp.durationNotes}`;
    document.getElementById("detail-dib-conv").textContent = `${opp.conversion} • DIB Flag: ${opp.dib}`;
    document.getElementById("detail-prereqs").textContent = opp.prereqs || "None specified";
    document.getElementById("detail-notes").textContent = opp.notes || "—";

    const pocText = opp.poc || "Apply directly through the official portal link below.";
    document.getElementById("detail-poc").textContent = pocText;
    document.getElementById("btn-copy-poc").classList.toggle("hidden", !opp.poc);

    document.getElementById("detail-apply-link").href = opp.url;
    const saved = state.savedIds.includes(opp.id);
    const starBtn = document.getElementById("btn-detail-star");
    starBtn.className = `btn ${saved ? "badge-warning" : ""}`;
    starBtn.innerHTML = saved ? "&#9733; Saved in Shortlist" : "&#9734; Save to Shortlist";
  }

  function buildOutreachEmail(opp, policy) {
    const branchDesc = policy
      ? `${policy.branch} (${policy.rank}) transitioning with ${policy.netDays} net available SkillBridge days (earliest start ${policy.standardStart}; EAS ${state.profile.eas})`
      : "active-duty service member transitioning near Seaside, CA within the next 12 months";
    const lengthQ = policy && opp.maxDays > policy.netDays
      ? `2. Length Tailoring: My command window allows up to ${policy.netDays} net SkillBridge days. Can your team issue a tailored training plan matching ${policy.netDays} days?`
      : `2. Length Flexibility: Would you confirm whether your training plan supports exact dates inside my ${policy ? policy.netDays + "d" : "approved"} command window?`;
    const dibQ = opp.dib !== "No"
      ? "3. DIB / Patriot Pipeline Verification: Is your team able to provide written CAGE-code or Defense Industrial Base support confirmation if needed for command routing?"
      : "3. Onboarding Lead Time: How far in advance of cohort start do you require my command-signed SkillBridge packet?";

    return [
      `Subject: DoD SkillBridge Inquiry — ${opp.program} (${opp.host})`,
      "",
      `Hello ${opp.host} SkillBridge Recruiting Team,`,
      "",
      `I am an ${branchDesc}, exploring opportunities in ${opp.tracks.join(", ")}. Your ${opp.program} (${opp.city}) aligns closely with my transition goals.`,
      "",
      "Before submitting a formal application and routing my command packet, could you confirm four quick questions?",
      `1. Cohort & Seat Availability: Are seats open aligned with my target start window${policy ? ` (${policy.standardStart})` : ""}?`,
      lengthQ,
      dibQ,
      `4. Post-Internship Conversion: Does this placement feed directly into open full-time requisitions (${opp.conversion})?`,
      "",
      "Thank you for your time and support of transitioning service members.",
      "",
      "Very respectfully,",
      "[Your Name & Contact Info]"
    ].join("\n");
  }

  function exportCsv(filtered, policy) {
    const useShortlist = state.savedIds.length > 0 && !state.filters.shortlistOnly;
    const rowsToExport = useShortlist
      ? DATA.opportunities.filter(o => state.savedIds.includes(o.id))
      : filtered;

    const headers = [
      "Priority Tier", "Application Status", "Opportunity / Program Name", "Host Organization / Employer",
      "City / Area", "Distance (mi)", "Work Mode", "Career Tracks", "Specific Roles / Specialties",
      "Min Days", "Max Days", "Duration / Cohort Notes", "DIB / Patriot Pipeline?", "Fits Member Cap?",
      "Hard Prerequisites / Clearance", "Conversion Model", "Strategic Transition Notes",
      "Application Link", "Employer POC", "Target Apply-By Date", "Next Action / Follow-Up"
    ];

    const csvCell = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = [headers.map(csvCell).join(",")];

    rowsToExport.forEach(opp => {
      const capFit = policy ? evaluateCapFit(opp, policy) : "Select Branch in Sheet";
      const tier = state.savedIds.includes(opp.id) ? "Tier 1 – Target" : "Unranked";
      lines.push([
        tier, "Not Started", opp.program, opp.host, opp.city, opp.dist, opp.mode,
        opp.tracks.join(", "), opp.roles, opp.minDays, opp.maxDays, opp.durationNotes,
        opp.dib, capFit, opp.prereqs, opp.conversion, opp.notes, opp.url, opp.poc, "", ""
      ].map(csvCell).join(","));
    });

    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = useShortlist
      ? `skillbridge_shortlist_${rowsToExport.length}.csv`
      : `skillbridge_filtered_${rowsToExport.length}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast(`Exported ${rowsToExport.length} ${useShortlist ? "shortlisted" : "matching"} row(s) to CSV.`);
  }

  function renderAll() {
    const policy = computeProfilePolicy(state.profile);
    const filtered = sortOpportunities(
      DATA.opportunities.filter(o => matchesNonFacet(o, policy, null)),
      policy
    );
    document.getElementById("search-input").value = state.filters.q;
    document.getElementById("btn-clear-search").classList.toggle("hidden", !state.filters.q);
    document.getElementById("sel-sort").value = state.sort;
    renderProfile(policy);
    renderFacets(policy);
    renderActiveChips();
    renderResults(filtered, policy);
    renderDetailModal(policy);
    syncHashState();
    safeWriteStorage();
    renderAll._lastFiltered = filtered;
    renderAll._lastPolicy = policy;
  }

  function resetAllFilters() {
    state.filters = {
      q: "", tracks: [], trackLogic: "OR", modes: [], zones: [],
      capBuckets: [], fitOnly: false, dibOnly: false, conversions: [], shortlistOnly: false
    };
    renderAll();
  }

  if (typeof window !== "undefined") {
    window.__SKILLBRIDGE_CORE__ = {
      computeProfilePolicy,
      evaluateCapFit,
      getZone,
      capBucketOf
    };
  }

  document.addEventListener("DOMContentLoaded", () => {
    populateSelectors();
    safeReadStorage();
    loadHashState();
    updateThemeButton();
    renderAll();

    document.getElementById("btn-theme-toggle").addEventListener("click", toggleTheme);

    document.getElementById("sel-branch").addEventListener("change", e => {
      state.profile.branch = e.target.value;
      if (!state.profile.branch) {
        state.filters.fitOnly = false;
        state.filters.capBuckets = [];
      }
      renderAll();
    });
    document.getElementById("sel-rank").addEventListener("change", e => {
      state.profile.rank = e.target.value;
      renderAll();
    });
    document.getElementById("inp-eas").addEventListener("change", e => {
      if (e.target.value) state.profile.eas = e.target.value;
      renderAll();
    });
    document.getElementById("inp-leave").addEventListener("input", e => {
      state.profile.leave = Math.max(0, Math.min(180, Number(e.target.value) || 0));
      renderAll();
    });

    document.getElementById("btn-mobile-profile-toggle").addEventListener("click", () => {
      const panel = document.getElementById("profile-panel");
      const open = !panel.classList.contains("hidden");
      panel.classList.toggle("hidden", open);
      document.getElementById("mobile-profile-chevron").innerHTML = open ? "&#9662;" : "&#9652;";
    });

    document.getElementById("btn-toggle-policy-details").addEventListener("click", () => {
      document.getElementById("readout-policy-details").classList.toggle("hidden");
    });

    const guideModal = document.getElementById("guide-modal");
    function setGuideOpen(open) {
      guideModal.classList.toggle("hidden", !open);
    }
    function setGuideTab(tabId) {
      document.querySelectorAll("[data-guide-tab]").forEach(btn => {
        const active = btn.getAttribute("data-guide-tab") === tabId;
        btn.classList.toggle("guide-tab-active", active);
        btn.setAttribute("aria-selected", String(active));
      });
      document.querySelectorAll("[data-guide-panel]").forEach(panel => {
        panel.classList.toggle("hidden", panel.getAttribute("data-guide-panel") !== tabId);
      });
    }
    document.getElementById("btn-open-guide").addEventListener("click", () => setGuideOpen(true));
    document.getElementById("btn-close-guide").addEventListener("click", () => setGuideOpen(false));
    document.getElementById("guide-backdrop").addEventListener("click", () => setGuideOpen(false));
    document.querySelectorAll("[data-guide-tab]").forEach(btn => {
      btn.addEventListener("click", () => setGuideTab(btn.getAttribute("data-guide-tab")));
    });

    const sidebar = document.getElementById("filter-sidebar");
    const backdrop = document.getElementById("filter-backdrop");
    function setDrawer(open) {
      sidebar.classList.toggle("hidden", !open);
      backdrop.classList.toggle("hidden", !open);
    }
    document.getElementById("btn-open-filters").addEventListener("click", () => setDrawer(true));
    document.getElementById("btn-close-filters").addEventListener("click", () => setDrawer(false));
    backdrop.addEventListener("click", () => setDrawer(false));

    document.getElementById("search-input").addEventListener("input", e => {
      state.filters.q = e.target.value;
      renderAll();
    });
    document.getElementById("btn-clear-search").addEventListener("click", () => {
      state.filters.q = "";
      renderAll();
    });
    document.addEventListener("keydown", e => {
      if (e.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)) {
        e.preventDefault();
        document.getElementById("search-input").focus();
      } else if (e.key === "Escape") {
        if (state.detailId != null) {
          state.detailId = null;
          renderDetailModal(renderAll._lastPolicy);
        }
        setGuideOpen(false);
        setDrawer(false);
      }
    });

    document.getElementById("btn-mode-or").addEventListener("click", () => { state.filters.trackLogic = "OR"; renderAll(); });
    document.getElementById("btn-mode-and").addEventListener("click", () => { state.filters.trackLogic = "AND"; renderAll(); });
    document.getElementById("btn-toggle-track-key").addEventListener("click", () => {
      document.getElementById("track-key-drawer").classList.toggle("hidden");
    });

    document.getElementById("chk-fit-only").addEventListener("change", e => { state.filters.fitOnly = e.target.checked; renderAll(); });
    document.getElementById("chk-dib-only").addEventListener("change", e => { state.filters.dibOnly = e.target.checked; renderAll(); });
    document.getElementById("chk-shortlist-only").addEventListener("change", e => { state.filters.shortlistOnly = e.target.checked; renderAll(); });
    document.getElementById("btn-shortlist-toggle").addEventListener("click", () => {
      state.filters.shortlistOnly = !state.filters.shortlistOnly;
      renderAll();
    });

    document.getElementById("btn-reset-filters").addEventListener("click", resetAllFilters);
    document.getElementById("btn-empty-reset").addEventListener("click", resetAllFilters);

    document.getElementById("sel-sort").addEventListener("change", e => { state.sort = e.target.value; renderAll(); });
    document.getElementById("btn-view-cards").addEventListener("click", () => { state.view = "cards"; renderAll(); });
    document.getElementById("btn-view-table").addEventListener("click", () => { state.view = "table"; renderAll(); });

    document.getElementById("btn-copy-link").addEventListener("click", () => {
      syncHashState();
      copyText(window.location.href, "Shareable filter link copied!");
    });
    document.getElementById("btn-export-csv").addEventListener("click", () => {
      exportCsv(renderAll._lastFiltered || DATA.opportunities, renderAll._lastPolicy);
    });

    document.getElementById("app").addEventListener("click", e => {
      const facetBtn = e.target.closest("[data-facet]");
      if (facetBtn) {
        const kind = facetBtn.getAttribute("data-facet");
        const val = facetBtn.getAttribute("data-val");
        if (kind === "track") toggleArrayValue(state.filters.tracks, val);
        if (kind === "mode") toggleArrayValue(state.filters.modes, val);
        if (kind === "zone") toggleArrayValue(state.filters.zones, val);
        if (kind === "cap") toggleArrayValue(state.filters.capBuckets, val);
        if (kind === "conv") toggleArrayValue(state.filters.conversions, val);
        renderAll();
        return;
      }

      const cardTrackBtn = e.target.closest("[data-card-track]");
      if (cardTrackBtn) {
        toggleArrayValue(state.filters.tracks, cardTrackBtn.getAttribute("data-card-track"));
        renderAll();
        return;
      }

      const remBtn = e.target.closest("[data-remove-type]");
      if (remBtn) {
        const type = remBtn.getAttribute("data-remove-type");
        const val = remBtn.getAttribute("data-remove-val");
        if (type === "q") state.filters.q = "";
        if (type === "track") toggleArrayValue(state.filters.tracks, val);
        if (type === "mode") toggleArrayValue(state.filters.modes, val);
        if (type === "zone") toggleArrayValue(state.filters.zones, val);
        if (type === "cap") toggleArrayValue(state.filters.capBuckets, val);
        if (type === "conv") toggleArrayValue(state.filters.conversions, val);
        if (type === "fitOnly") state.filters.fitOnly = false;
        if (type === "dibOnly") state.filters.dibOnly = false;
        if (type === "shortlistOnly") state.filters.shortlistOnly = false;
        renderAll();
        return;
      }

      if (e.target.id === "btn-chips-clear") {
        resetAllFilters();
        return;
      }

      const starBtn = e.target.closest("[data-star]");
      if (starBtn) {
        const id = Number(starBtn.getAttribute("data-star"));
        toggleArrayValue(state.savedIds, id);
        renderAll();
        return;
      }

      const detailBtn = e.target.closest("[data-open-detail]");
      if (detailBtn) {
        state.detailId = Number(detailBtn.getAttribute("data-open-detail"));
        renderDetailModal(renderAll._lastPolicy);
      }
    });

    document.getElementById("btn-close-detail").addEventListener("click", () => {
      state.detailId = null;
      renderDetailModal(renderAll._lastPolicy);
    });
    document.getElementById("detail-backdrop").addEventListener("click", () => {
      state.detailId = null;
      renderDetailModal(renderAll._lastPolicy);
    });
    document.getElementById("btn-detail-star").addEventListener("click", () => {
      if (state.detailId != null) {
        toggleArrayValue(state.savedIds, state.detailId);
        renderAll();
      }
    });
    document.getElementById("btn-copy-poc").addEventListener("click", () => {
      const opp = DATA.opportunities.find(o => o.id === state.detailId);
      if (opp && opp.poc) copyText(opp.poc, "Employer POC copied!");
    });
    document.getElementById("btn-copy-outreach").addEventListener("click", () => {
      const opp = DATA.opportunities.find(o => o.id === state.detailId);
      if (opp) copyText(buildOutreachEmail(opp, renderAll._lastPolicy), "Recruiter outreach email copied!");
    });
  });
})();
