(() => {
  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  const THEMES = {
    "medina": { label: "Medina Hammamet", color: "#1d4e89" },
    "tunis-stamp": { label: "Tunis Vintage", color: "#245663" },
    "tounsi-red": { label: "Drapeau", color: "#690814" },
  };

  let appData = {
    state: { base_budget: 0, current_budget: 0, last_reset_month: 1, last_reset_year: 2026 },
    expenses: [],
  };

  // --- DOM Elements ---
  const clockEl = document.getElementById("ios-clock");
  const toastEl = document.getElementById("ios-toast");
  const appSurface = document.getElementById("app-surface");
  const navTitle = document.getElementById("nav-title");
  const themeBadge = document.getElementById("theme-badge");
  const metaThemeColor = document.getElementById("meta-theme-color");

  const valRemaining = document.getElementById("val-remaining");
  const valStarting = document.getElementById("val-starting");
  const valExpenses = document.getElementById("val-expenses");
  const valBase = document.getElementById("val-base");
  const cycleBadge = document.getElementById("cycle-badge");
  const expenseCount = document.getElementById("expense-count");
  const recentList = document.getElementById("recent-list");

  const valGrandTotal = document.getElementById("val-grand-total");
  const catCountBadge = document.getElementById("cat-count-badge");
  const categoriesContainer = document.getElementById("categories-container");

  const sheetEl = document.getElementById("ios-sheet");
  const sheetScrim = document.getElementById("sheet-scrim");
  const sheetGrabArea = document.getElementById("sheet-grab-area");
  const sheetTitle = document.getElementById("sheet-title");

  const formExpense = document.getElementById("form-expense");
  const formBudget = document.getElementById("form-budget");
  const formReset = document.getElementById("form-reset");
  const formTheme = document.getElementById("form-theme");

  const inpAmount = document.getElementById("inp-amount");
  const inpCategory = document.getElementById("inp-category");
  const inpDescription = document.getElementById("inp-description");
  const inpBaseBudget = document.getElementById("inp-base-budget");
  const errExpense = document.getElementById("err-expense");
  const errBudget = document.getElementById("err-budget");
  const resetTargetVal = document.getElementById("reset-target-val");

  // --- Tunisian Theme Persistence ---
  function applyTheme(themeKey) {
    const t = THEMES[themeKey] ? themeKey : "medina";
    document.body.setAttribute("data-theme", t);
    themeBadge.textContent = THEMES[t].label;
    if (metaThemeColor) {
      metaThemeColor.setAttribute("content", THEMES[t].color);
    }
    document.querySelectorAll(".theme-option").forEach((btn) => {
      btn.classList.toggle("selected", btn.dataset.themePick === t);
    });
    try {
      localStorage.setItem("masroufi_theme", t);
    } catch (_) {
      // ignore storage restrictions
    }
  }

  try {
    applyTheme(localStorage.getItem("masroufi_theme") || "medina");
  } catch (_) {
    applyTheme("medina");
  }

  // --- Live iOS Clock ---
  function updateClock() {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, "0");
    const mm = String(now.getMinutes()).padStart(2, "0");
    clockEl.textContent = `${hh}:${mm}`;
  }
  updateClock();
  setInterval(updateClock, 15000);

  // --- Top Toast Notification ---
  let toastTimer = null;
  function showNotice(text) {
    toastEl.textContent = text;
    toastEl.classList.add("visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.remove("visible");
    }, 3200);
  }

  // --- Currency Formatter (Tunisian Dinars: 3 decimal places / Millimes) ---
  function fmtMoney(n) {
    const num = Number(n) || 0;
    const sign = num < 0 ? "-" : "";
    return `${sign}${Math.abs(num).toFixed(3)} TND`;
  }

  function parseDecimal(raw) {
    const cleaned = String(raw || "").trim().replace(",", ".");
    if (!/^[+-]?\d*(\.\d+)?$/.test(cleaned) || cleaned === "" || cleaned === ".") {
      return NaN;
    }
    return parseFloat(cleaned);
  }

  // --- Render UI ---
  function render() {
    const totalSpent = appData.expenses.reduce((sum, e) => sum + e.amount, 0);
    const remaining = appData.state.current_budget - totalSpent;
    const carried = remaining > 0 ? remaining : 0;

    valRemaining.textContent = fmtMoney(remaining);
    valRemaining.classList.toggle("negative", remaining < 0);
    valStarting.textContent = fmtMoney(appData.state.current_budget);
    valExpenses.textContent = fmtMoney(totalSpent);
    valBase.textContent = fmtMoney(appData.state.base_budget);
    resetTargetVal.textContent = fmtMoney(carried);

    const mm = String(appData.state.last_reset_month).padStart(2, "0");
    cycleBadge.textContent = `Reset ${mm}/${appData.state.last_reset_year}`;
    expenseCount.textContent = `${appData.expenses.length} ${appData.expenses.length === 1 ? "7aja" : "7ajet"}`;

    recentList.innerHTML = "";
    if (appData.expenses.length === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = "Mazelt ma sraftech el chhar hedha.";
      recentList.appendChild(empty);
    } else {
      const reversed = [...appData.expenses].reverse();
      reversed.forEach((item) => {
        const row = document.createElement("div");
        row.className = "ios-row";

        const left = document.createElement("div");
        left.className = "row-left";
        const title = document.createElement("span");
        title.className = "row-title";
        title.textContent = item.description;
        const sub = document.createElement("span");
        sub.className = "row-sub";
        sub.textContent = item.category;
        left.append(title, sub);

        const amt = document.createElement("span");
        amt.className = "row-amount tabular";
        amt.textContent = `-${fmtMoney(item.amount)}`;

        row.append(left, amt);
        recentList.appendChild(row);
      });
    }

    valGrandTotal.textContent = fmtMoney(totalSpent);
    categoriesContainer.innerHTML = "";
    const groups = new Map();
    appData.expenses.forEach((item) => {
      const key = item.category.toLowerCase();
      if (!groups.has(key)) {
        groups.set(key, { label: item.category, items: [], subtotal: 0 });
      }
      const g = groups.get(key);
      g.items.push(item);
      g.subtotal += item.amount;
    });

    catCountBadge.textContent = `${groups.size} ${groups.size === 1 ? "catégorie" : "catégories"}`;

    if (groups.size === 0) {
      const empty = document.createElement("div");
      empty.className = "ios-list empty-state";
      empty.textContent = "Zid masrouf bech tchouf el détail bel catégorie.";
      categoriesContainer.appendChild(empty);
    } else {
      groups.forEach((group) => {
        const wrapper = document.createElement("div");
        wrapper.className = "cat-group";

        const header = document.createElement("div");
        header.className = "cat-group-header";
        const nameEl = document.createElement("span");
        nameEl.textContent = group.label;
        const subEl = document.createElement("span");
        subEl.className = "cat-group-subtotal tabular";
        subEl.textContent = fmtMoney(group.subtotal);
        header.append(nameEl, subEl);

        const list = document.createElement("div");
        list.className = "ios-list";
        group.items.forEach((item) => {
          const row = document.createElement("div");
          row.className = "ios-row";
          const left = document.createElement("div");
          left.className = "row-left";
          const desc = document.createElement("span");
          desc.className = "row-title";
          desc.textContent = item.description;
          left.appendChild(desc);

          const amt = document.createElement("span");
          amt.className = "row-amount tabular";
          amt.textContent = fmtMoney(item.amount);
          row.append(left, amt);
          list.appendChild(row);
        });

        wrapper.append(header, list);
        categoriesContainer.appendChild(wrapper);
      });
    }
  }

  // --- Interruptible Spring Physics Engine for Bottom Sheet ---
  const sheetState = {
    isOpen: false,
    y: 600,
    v: 0,
    targetY: 600,
    rafId: null,
    lastTime: 0,
    dragging: false,
    pointerId: null,
    grabOffsetY: 0,
    history: [],
  };

  function getClosedY() {
    return Math.max(sheetEl.offsetHeight || 420, 420);
  }

  function rubberband(overshoot, dimension, constant = 0.55) {
    return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));
  }

  function projectMomentum(velocityPxPerSec, decelerationRate = 0.998) {
    return ((velocityPxPerSec / 1000) * decelerationRate) / (1 - decelerationRate);
  }

  function applySheetPresentation(y) {
    const closedY = getClosedY();
    const progress = Math.max(0, Math.min(1, 1 - y / closedY));
    sheetEl.style.transform = `translate3d(0, ${y.toFixed(2)}px, 0)`;
    sheetScrim.style.opacity = progress.toFixed(3);
    sheetScrim.classList.toggle("active", progress > 0.02);
  }

  function stepSpring(now, dampingRatio, responseSec) {
    if (!sheetState.lastTime) sheetState.lastTime = now;
    const dt = Math.min((now - sheetState.lastTime) / 1000, 0.032);
    sheetState.lastTime = now;

    const omega = (2 * Math.PI) / responseSec;
    const stiffness = omega * omega;
    const damping = 2 * dampingRatio * omega;

    const displacement = sheetState.y - sheetState.targetY;
    const accel = -stiffness * displacement - damping * sheetState.v;

    sheetState.v += accel * dt;
    sheetState.y += sheetState.v * dt;

    applySheetPresentation(sheetState.y);

    if (Math.abs(sheetState.y - sheetState.targetY) < 0.4 && Math.abs(sheetState.v) < 4) {
      sheetState.y = sheetState.targetY;
      sheetState.v = 0;
      applySheetPresentation(sheetState.y);
      sheetState.rafId = null;
      sheetState.lastTime = 0;
      if (!sheetState.isOpen) {
        sheetEl.setAttribute("aria-hidden", "true");
      }
      return;
    }

    sheetState.rafId = requestAnimationFrame((t) => stepSpring(t, dampingRatio, responseSec));
  }

  function animateSheetTo(targetY, initialVelocity = 0, dampingRatio = 1.0, responseSec = 0.34) {
    if (sheetState.rafId) {
      cancelAnimationFrame(sheetState.rafId);
      sheetState.rafId = null;
    }
    sheetState.targetY = targetY;
    sheetState.v = initialVelocity;
    sheetState.lastTime = 0;

    if (prefersReducedMotion.matches) {
      sheetState.y = targetY;
      sheetState.v = 0;
      applySheetPresentation(targetY);
      if (!sheetState.isOpen) {
        sheetEl.setAttribute("aria-hidden", "true");
      }
      return;
    }

    sheetState.rafId = requestAnimationFrame((t) => stepSpring(t, dampingRatio, responseSec));
  }

  function openSheet(mode) {
    formExpense.classList.toggle("active", mode === "expense");
    formBudget.classList.toggle("active", mode === "budget");
    formReset.classList.toggle("active", mode === "reset");
    formTheme.classList.toggle("active", mode === "theme");

    errExpense.textContent = "";
    errBudget.textContent = "";

    if (mode === "expense") {
      sheetTitle.textContent = "Zid Masrouf";
    } else if (mode === "budget") {
      sheetTitle.textContent = "Budget El Chhar";
      inpBaseBudget.value = appData.state.base_budget > 0 ? appData.state.base_budget.toFixed(3) : "";
    } else if (mode === "reset") {
      sheetTitle.textContent = "Chhar Jdid";
    } else {
      sheetTitle.textContent = "Thèmes Tounsia";
    }

    if (!sheetState.isOpen && sheetState.rafId === null) {
      sheetState.y = getClosedY();
    }
    sheetState.isOpen = true;
    sheetEl.setAttribute("aria-hidden", "false");
    animateSheetTo(0, sheetState.v, 1.0, 0.34);
  }

  function closeSheet(velocity = 0) {
    sheetState.isOpen = false;
    animateSheetTo(getClosedY(), velocity, 1.0, 0.32);
  }

  // --- 1:1 Pointer Dragging on Sheet ---
  sheetGrabArea.addEventListener("pointerdown", (e) => {
    if (e.target.closest("button")) return;
    if (sheetState.rafId) {
      cancelAnimationFrame(sheetState.rafId);
      sheetState.rafId = null;
    }
    sheetGrabArea.setPointerCapture(e.pointerId);
    sheetState.dragging = true;
    sheetState.pointerId = e.pointerId;
    sheetState.grabOffsetY = e.clientY - sheetState.y;
    sheetState.history = [{ y: e.clientY, t: performance.now() }];
  });

  sheetGrabArea.addEventListener("pointermove", (e) => {
    if (!sheetState.dragging || e.pointerId !== sheetState.pointerId) return;
    const rawY = e.clientY - sheetState.grabOffsetY;
    const closedY = getClosedY();
    sheetState.y = rawY < 0 ? -rubberband(-rawY, closedY, 0.55) : rawY;
    applySheetPresentation(sheetState.y);

    const now = performance.now();
    sheetState.history.push({ y: e.clientY, t: now });
    if (sheetState.history.length > 5) {
      sheetState.history.shift();
    }
  });

  function finishSheetDrag(e) {
    if (!sheetState.dragging || e.pointerId !== sheetState.pointerId) return;
    sheetState.dragging = false;
    sheetState.pointerId = null;

    let releaseV = 0;
    if (sheetState.history.length >= 2) {
      const first = sheetState.history[0];
      const last = sheetState.history[sheetState.history.length - 1];
      const dt = (last.t - first.t) / 1000;
      if (dt > 0.004) {
        releaseV = (last.y - first.y) / dt;
      }
    }

    const closedY = getClosedY();
    const projectedY = sheetState.y + projectMomentum(releaseV, 0.996);
    const shouldClose = projectedY > closedY * 0.38 || releaseV > 750;

    if (shouldClose) {
      closeSheet(releaseV);
    } else {
      sheetState.isOpen = true;
      animateSheetTo(0, releaseV, 0.85, 0.34);
    }
  }

  sheetGrabArea.addEventListener("pointerup", finishSheetDrag);
  sheetGrabArea.addEventListener("pointercancel", finishSheetDrag);
  sheetScrim.addEventListener("click", () => closeSheet(0));
  document.getElementById("sheet-cancel").addEventListener("click", () => closeSheet(0));

  // --- Tabs ---
  document.querySelectorAll(".tab-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.tab;
      document.querySelectorAll(".tab-item").forEach((b) => {
        const active = b === btn;
        b.classList.toggle("active", active);
        b.setAttribute("aria-selected", String(active));
      });
      document.getElementById("tab-overview").classList.toggle("active", target === "overview");
      document.getElementById("tab-categories").classList.toggle("active", target === "categories");
      navTitle.textContent = target === "overview" ? "Masroufi" : "Catégories";
    });
  });

  // --- Triggers ---
  document.getElementById("btn-quick-add").addEventListener("click", () => openSheet("expense"));
  document.getElementById("btn-open-expense").addEventListener("click", () => openSheet("expense"));
  document.getElementById("btn-open-budget").addEventListener("click", () => openSheet("budget"));
  document.getElementById("btn-open-reset").addEventListener("click", () => openSheet("reset"));
  document.getElementById("btn-open-theme").addEventListener("click", () => openSheet("theme"));

  document.getElementById("theme-list").addEventListener("click", (e) => {
    const btn = e.target.closest(".theme-option");
    if (!btn) return;
    const chosen = btn.dataset.themePick;
    applyTheme(chosen);
    closeSheet(0);
    showNotice(`Thème: ${THEMES[chosen].label}`);
  });

  // Category Chips
  document.getElementById("category-chips").addEventListener("click", (e) => {
    const chip = e.target.closest(".chip");
    if (!chip) return;
    document.querySelectorAll("#category-chips .chip").forEach((c) => c.classList.remove("active"));
    chip.classList.add("active");
    if (chip.dataset.cat !== "O5ra") {
      inpCategory.value = chip.dataset.cat;
    } else {
      inpCategory.value = "";
      inpCategory.focus();
    }
  });

  // --- On-Device Fallback (used automatically on Vercel / offline when no Python server) ---
  const LOCAL_KEY = "masroufi_db_v1";

  function loadLocalDb() {
    const now = new Date();
    const fallback = {
      state: {
        base_budget: 0,
        current_budget: 0,
        last_reset_month: now.getMonth() + 1,
        last_reset_year: now.getFullYear(),
      },
      expenses: [],
    };
    try {
      const raw = localStorage.getItem(LOCAL_KEY);
      if (!raw) {
        localStorage.setItem(LOCAL_KEY, JSON.stringify(fallback));
        return fallback;
      }
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.state || !Array.isArray(parsed.expenses)) return fallback;
      return parsed;
    } catch (_) {
      return fallback;
    }
  }

  function saveLocalDb(db) {
    try {
      localStorage.setItem(LOCAL_KEY, JSON.stringify(db));
    } catch (_) {}
  }

  function localApi(endpoint, payload = {}) {
    const now = new Date();
    const day = now.getDate();
    const month = now.getMonth() + 1;
    const year = now.getFullYear();
    const db = loadLocalDb();

    if (endpoint === "state") {
      const curTotal = year * 12 + month;
      const lastTotal = db.state.last_reset_year * 12 + db.state.last_reset_month;
      const diff = curTotal - lastTotal;
      let applied = false;
      let prevRemaining = 0;

      if ((diff === 1 && day >= 5) || diff >= 2) {
        const spent = db.expenses.reduce((s, e) => s + e.amount, 0);
        prevRemaining = Math.round((db.state.current_budget - spent) * 1000) / 1000;
        db.state.current_budget = Math.round((db.state.base_budget + prevRemaining) * 1000) / 1000;
        db.expenses = [];
        db.state.last_reset_month = month;
        db.state.last_reset_year = year;
        saveLocalDb(db);
        applied = true;
      }
      return { state: db.state, expenses: db.expenses, rollover: { applied, prev_remaining: prevRemaining } };
    }

    if (endpoint === "budget") {
      const newBase = Math.round(Number(payload.base_budget) * 1000) / 1000;
      const oldBase = db.state.base_budget;
      db.state.base_budget = newBase;
      let appliedNow = false;
      if (db.expenses.length === 0) {
        if (oldBase === 0) {
          db.state.current_budget = Math.round((db.state.current_budget + newBase) * 1000) / 1000;
          appliedNow = true;
        } else if (db.state.current_budget === oldBase) {
          db.state.current_budget = newBase;
          appliedNow = true;
        }
      }
      saveLocalDb(db);
      return { state: db.state, expenses: db.expenses, applied_now: appliedNow };
    }

    if (endpoint === "expenses") {
      db.expenses.push({
        category: String(payload.category || "").trim().slice(0, 63),
        description: String(payload.description || "").trim().slice(0, 127),
        amount: Math.round(Number(payload.amount) * 1000) / 1000,
      });
      saveLocalDb(db);
      return { state: db.state, expenses: db.expenses };
    }

    if (endpoint === "reset") {
      const spent = db.expenses.reduce((s, e) => s + e.amount, 0);
      const rem = Math.round((db.state.current_budget - spent) * 1000) / 1000;
      const carried = rem > 0 ? rem : 0;
      db.expenses = [];
      db.state.base_budget = 0;
      db.state.current_budget = carried;
      db.state.last_reset_month = month;
      db.state.last_reset_year = year;
      saveLocalDb(db);
      return { state: db.state, expenses: db.expenses, carried_over: carried };
    }

    if (endpoint === "hard-reset") {
      db.expenses = [];
      db.state = {
        base_budget: 0,
        current_budget: 0,
        last_reset_month: month,
        last_reset_year: year,
      };
      saveLocalDb(db);
      return { state: db.state, expenses: db.expenses };
    }

    return db;
  }

  async function apiRequest(endpoint, method = "GET", payload = null) {
    const url = method === "GET" ? `/api/${endpoint}?t=${Date.now()}` : `/api/${endpoint}`;
    try {
      const opts = { method, cache: "no-store" };
      if (payload !== null) {
        opts.headers = { "Content-Type": "application/json" };
        opts.body = JSON.stringify(payload);
      }
      const res = await fetch(url, opts);
      const ct = res.headers.get("content-type") || "";
      if (!ct.includes("application/json")) {
        // Static host (e.g. Vercel) returned HTML 404 -> use on-device localStorage
        return { ok: true, data: localApi(endpoint, payload || {}) };
      }
      const data = await res.json();
      return { ok: res.ok, data };
    } catch (_) {
      return { ok: true, data: localApi(endpoint, payload || {}) };
    }
  }

  // --- API Calls (Always pull fresh from server or localStorage fallback) ---
  let isFetching = false;
  async function fetchState() {
    if (isFetching) return;
    isFetching = true;
    try {
      const { ok, data } = await apiRequest("state", "GET");
      if (ok && data && data.state) {
        appData = { state: data.state, expenses: data.expenses || [] };
        render();
        if (data.rollover && data.rollover.applied) {
          showNotice(`Rollover: ${fmtMoney(data.rollover.prev_remaining)} tzedet`);
        }
      }
    } finally {
      isFetching = false;
    }
  }

  // Re-sync whenever iOS PWA wakes from background or reloads from bfcache
  window.addEventListener("pageshow", () => fetchState());
  window.addEventListener("focus", () => fetchState());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      fetchState();
    }
  });

  formExpense.addEventListener("submit", async (e) => {
    e.preventDefault();
    errExpense.textContent = "";
    const amount = parseDecimal(inpAmount.value);
    const category = inpCategory.value.trim();
    const description = inpDescription.value.trim();

    if (!(amount > 0)) {
      errExpense.textContent = "7ott mablagh akther men 0.000 TND.";
      return;
    }
    if (!category) {
      errExpense.textContent = "Ekteb el catégorie.";
      return;
    }
    if (!description) {
      errExpense.textContent = "Ekteb chnouwa chrit.";
      return;
    }

    const submitBtn = formExpense.querySelector('button[type="submit"]');
    submitBtn.disabled = true;
    try {
      const { ok, data } = await apiRequest("expenses", "POST", { amount, category, description });
      if (!ok) {
        errExpense.textContent = data.error || "Mochkla fi tasjil el masrouf.";
        return;
      }

      appData = { state: data.state, expenses: data.expenses };
      inpAmount.value = "";
      inpDescription.value = "";
      render();
      closeSheet(0);
      showNotice(`Sajjalt ${fmtMoney(amount)} • ${category}`);
    } finally {
      submitBtn.disabled = false;
    }
  });

  formBudget.addEventListener("submit", async (e) => {
    e.preventDefault();
    errBudget.textContent = "";
    const base = parseDecimal(inpBaseBudget.value);
    if (Number.isNaN(base) || base < 0) {
      errBudget.textContent = "7ott mablagh s7i7 (ex: 500.000).";
      return;
    }

    const submitBtn = formBudget.querySelector('button[type="submit"]');
    submitBtn.disabled = true;
    try {
      const { ok, data } = await apiRequest("budget", "POST", { base_budget: base });
      if (!ok) {
        errBudget.textContent = data.error || "Mochkla fi tasjil el budget.";
        return;
      }

      appData = { state: data.state, expenses: data.expenses };
      render();
      closeSheet(0);
      showNotice(data.applied_now ? `Budget tbadal: ${fmtMoney(base)}` : "Budget sajjel lel chhar ejjey");
    } finally {
      submitBtn.disabled = false;
    }
  });

  document.getElementById("btn-confirm-reset").addEventListener("click", async () => {
    const btn = document.getElementById("btn-confirm-reset");
    btn.disabled = true;
    try {
      const { ok, data } = await apiRequest("reset", "POST");
      if (ok) {
        appData = { state: data.state, expenses: data.expenses };
        render();
        closeSheet(0);
        const carried = Number(data.carried_over) || 0;
        showNotice(carried > 0 ? `Chhar jdid • ${fmtMoney(carried)} met7afdha` : "Raj3et 0.000 TND");
      }
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById("btn-hard-reset").addEventListener("click", async () => {
    const btn = document.getElementById("btn-hard-reset");
    btn.disabled = true;
    try {
      const { ok, data } = await apiRequest("hard-reset", "POST");
      if (ok) {
        appData = { state: data.state, expenses: data.expenses };
        render();
        closeSheet(0);
        showNotice("Hard Reset • Kolchi rja3 0.000 TND");
      }
    } finally {
      btn.disabled = false;
    }
  });

  applySheetPresentation(getClosedY());
  fetchState();
})();
