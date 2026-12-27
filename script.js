const DATA_URL = "links.json";
const TILT_MAX = 12;
const BAND = 140;
const DUST_COLORS = ["#ffd166", "#ef476f", "#06a77d", "#4a3cc7", "#fff8ee"];
const SUBJECT_ANIMS = { programming: "keyboard" };

const state = {
  categories: [],
  activeFilter: "all",
  query: "",
};

const els = {
  search: document.getElementById("search"),
  clear: document.getElementById("clear"),
  filters: document.getElementById("filters"),
  results: document.getElementById("results"),
  status: document.getElementById("status"),
  empty: document.getElementById("empty"),
  topPicks: document.getElementById("top-picks"),
  topCards: document.getElementById("top-cards"),
  darkToggle: document.getElementById("darkToggle"),
};

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const rand = (min, max) => min + Math.random() * (max - min);
const clamp01 = (v) => Math.max(0, Math.min(1, v));

const escapeHtml = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[c]));

function countLinks() {
  return state.categories.reduce((sum, cat) => sum + cat.links.length, 0);
}

function matches(link, query) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const haystack = [link.name, link.description, link.level, ...(link.tags || [])]
    .join(" ")
    .toLowerCase();
  return q.split(/\s+/).every((word) => haystack.includes(word));
}

/* ---------- Filters ---------- */

function buildFilters() {
  const options = [{ id: "all", name: "All", emoji: "" }, ...state.categories];
  els.filters.innerHTML = "";

  for (const opt of options) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "chip" + (opt.id === state.activeFilter ? " active" : "");
    btn.dataset.id = opt.id;
    btn.textContent = opt.id === "all" ? "All" : `${opt.emoji} ${opt.name}`;
    btn.setAttribute("aria-pressed", String(opt.id === state.activeFilter));

    btn.addEventListener("click", () => {
      state.activeFilter = opt.id;
      stopStage();
      [...els.filters.children].forEach((chip) => {
        const on = chip.dataset.id === opt.id;
        chip.classList.toggle("active", on);
        chip.setAttribute("aria-pressed", String(on));
      });
      render();
    });

    if (opt.id !== "all") {
      btn.addEventListener("pointerenter", () => startStage(opt));
      btn.addEventListener("pointerleave", stopStage);
    }

    els.filters.appendChild(btn);
  }
}

/* ---------- Cards ---------- */

function buildDust(card) {
  const wrap = card.querySelector(".dust");
  card._dust = [];
  for (let i = 0; i < 120; i++) {
    const el = document.createElement("i");
    el.className = "dust-dot";
    el.style.left = `${rand(0, 100)}%`;
    el.style.top = `${rand(0, 100)}%`;
    el.style.background = DUST_COLORS[i % DUST_COLORS.length];
    wrap.appendChild(el);
    card._dust.push({
      el,
      dx: rand(-70, 70),
      dy: rand(-90, -20),
      delay: rand(0, 0.6),
      phase: rand(0, Math.PI * 2),
      maxOpacity: rand(0.5, 1),
    });
  }
}

function makeCard(link) {
  const card = document.createElement("article");
  card.className = "card" + (link.featured ? " featured" : "");
  const priceClass = `price-${String(link.price || "free").toLowerCase()}`;
  const tags = (link.tags || [])
    .map((t) => `<span class="pill tag">${escapeHtml(t)}</span>`)
    .join("");

  card.innerHTML = `
    <h3>${link.featured ? '<span class="star" aria-hidden="true">★</span> ' : ""}<a href="${escapeHtml(link.url)}" target="_blank" rel="noopener">${escapeHtml(link.name)}</a></h3>
    <p>${escapeHtml(link.description)}</p>
    <div class="meta">
      <span class="pill ${priceClass}">${escapeHtml(link.price)}</span>
      <span class="pill">${escapeHtml(link.level)}</span>
      ${tags}
      ${link.goat ? '<span class="pill goat">GOAT 🐐</span>' : ""}
    </div>
    <div class="dust" aria-hidden="true"></div>
  `;

  if (!reduceMotion) {
    buildDust(card);
    card.addEventListener("pointerenter", focusCard);
    card.addEventListener("pointermove", (e) => tilt(card, e));
    card.addEventListener("pointerleave", () => {
      untilt(card);
      unfocusCards();
    });
  }

  return card;
}

/* ---------- Steam-style tilt ---------- */

function focusCard() {
  document.body.classList.add("telephoto");
}

function unfocusCards() {
  document.body.classList.remove("telephoto");
}

function tilt(card, e) {
  const r = card.getBoundingClientRect();
  const px = (e.clientX - r.left) / r.width;
  const py = (e.clientY - r.top) / r.height;
  const rx = (0.5 - py) * 2 * TILT_MAX;
  const ry = (px - 0.5) * 2 * TILT_MAX;
  card.style.transform = `perspective(900px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
  card.style.setProperty("--mx", `${(px * 100).toFixed(1)}%`);
  card.style.setProperty("--my", `${(py * 100).toFixed(1)}%`);
}

function untilt(card) {
  card.style.transform = "";
  card.style.removeProperty("--mx");
  card.style.removeProperty("--my");
}

/* ---------- Thanos dust on scroll ---------- */

let snapQueued = false;

function requestSnap() {
  if (snapQueued) return;
  snapQueued = true;
  requestAnimationFrame(updateSnap);
}

function updateSnap() {
  snapQueued = false;
  const vh = window.innerHeight;

  document.querySelectorAll(".card").forEach((card) => {
    if (!card._dust) return;
    const r = card.getBoundingClientRect();
    let p = 0;
    let dir = 1;

    if (r.bottom < BAND) {
      p = clamp01((BAND - r.bottom) / BAND);
      dir = 1;
    } else if (r.top > vh - BAND) {
      p = clamp01((r.top - (vh - BAND)) / BAND);
      dir = -1;
    }

    applySnap(card, p, dir);
  });
}

function applySnap(card, p, dir) {
  if (p <= 0.001) {
    card.style.opacity = "";
    card.style.filter = "";
    card.style.translate = "";
    card.style.scale = "";
    card._dust.forEach((d) => {
      d.el.style.opacity = "0";
      d.el.style.transform = "";
    });
    return;
  }

  card.style.opacity = String(Math.max(0, 1 - Math.pow(p, 1.3) * 1.1));
  card.style.filter = `blur(${(p * 4).toFixed(2)}px)`;
  card.style.translate = `0 ${(-p * 20 * dir).toFixed(2)}px`;
  card.style.scale = String(1 - p * 0.04);

  for (const d of card._dust) {
    const local = clamp01(p * 1.4 - d.delay);
    const fade = Math.sin(Math.min(1, local) * Math.PI);
    const sway = Math.sin(local * 6 + d.phase) * 6;
    d.el.style.opacity = String(fade * d.maxOpacity);
    d.el.style.transform = `translate(${(d.dx * local + sway).toFixed(1)}px, ${(d.dy * local).toFixed(1)}px)`;
  }
}

/* ---------- Subject stage (typing animation on chip hover) ---------- */

let stageRun = 0;

function createStage() {
  const stage = document.createElement("div");
  stage.className = "stage";
  stage.id = "stage";
  stage.hidden = true;

  const rows = Array.from(
    { length: 3 },
    () => `<div class="krow">${'<span class="key"></span>'.repeat(10)}</div>`
  ).join("");

  stage.innerHTML = `
    <div class="stage-screen"><span id="stage-text"></span><span class="stage-caret"></span></div>
    <div class="stage-keyboard" id="stage-keyboard" hidden>${rows}</div>
  `;
  document.body.appendChild(stage);
}

async function pressKeys(alive, ms) {
  const keys = [...document.querySelectorAll("#stage-keyboard .key")];
  const end = Date.now() + ms;
  while (alive() && Date.now() < end) {
    const key = keys[Math.floor(Math.random() * keys.length)];
    key.classList.add("is-pressed");
    await sleep(70);
    key.classList.remove("is-pressed");
    await sleep(rand(60, 120));
  }
}

async function startStage(cat) {
  if (reduceMotion) return;
  const stage = document.getElementById("stage");
  const text = document.getElementById("stage-text");
  const kb = document.getElementById("stage-keyboard");
  if (!stage || !text || !kb) return;

  const run = ++stageRun;
  const alive = () => run === stageRun;
  const title = cat.name;
  const useKeyboard = SUBJECT_ANIMS[cat.id] === "keyboard";

  stage.hidden = false;
  kb.hidden = !useKeyboard;

  while (alive()) {
    text.textContent = "";

    if (useKeyboard) {
      await pressKeys(alive, 1400);
      if (!alive()) break;
    }

    for (let i = 1; i <= title.length && alive(); i++) {
      text.textContent = title.slice(0, i);
      await sleep(55);
    }
    if (!alive()) break;

    await sleep(1600);

    for (let i = title.length; i >= 0 && alive(); i--) {
      text.textContent = title.slice(0, i);
      await sleep(25);
    }
    if (!alive()) break;

    await sleep(300);
  }
}

function stopStage() {
  stageRun++;
  const stage = document.getElementById("stage");
  const text = document.getElementById("stage-text");
  if (stage) stage.hidden = true;
  if (text) text.textContent = "";
}

/* ---------- Rendering ---------- */

function renderTopPicks() {
  const picks = [];
  for (const cat of state.categories) {
    for (const link of cat.links) {
      if (link.featured && matches(link, state.query)) picks.push(link);
    }
  }

  const show = state.activeFilter === "all" && picks.length > 0;
  els.topPicks.hidden = !show;
  els.topCards.innerHTML = "";
  if (!show) return;

  picks.forEach((link) => els.topCards.appendChild(makeCard(link)));
}

function updateStatus(shown) {
  if (state.query.trim() || state.activeFilter !== "all") {
    els.status.textContent = `${shown} ${shown === 1 ? "resource" : "resources"} found.`;
  } else {
    els.status.textContent = `${countLinks()} free resources across ${state.categories.length} subjects.`;
  }
}

function render() {
  renderTopPicks();
  els.results.innerHTML = "";
  let shown = 0;

  for (const cat of state.categories) {
    if (state.activeFilter !== "all" && state.activeFilter !== cat.id) continue;

    const links = cat.links
      .filter((link) => matches(link, state.query))
      .sort((a, b) => Number(!!b.featured) - Number(!!a.featured));

    if (links.length === 0) continue;
    shown += links.length;

    const section = document.createElement("section");
    section.className = `subject subject-${cat.id}`;
    section.innerHTML = `
      <h2 class="category-head">
        <span class="subject-icon" aria-hidden="true">${cat.emoji}</span>
        ${escapeHtml(cat.name)}
        <span class="count">${links.length}</span>
      </h2>
      <div class="cards"></div>
    `;

    const grid = section.querySelector(".cards");
    links.forEach((link) => grid.appendChild(makeCard(link)));
    els.results.appendChild(section);
  }

  els.empty.hidden = shown > 0;
  updateStatus(shown);
  requestSnap();
}

/* ---------- Search ---------- */

let searchTimer;

els.search.addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    state.query = els.search.value;
    els.clear.hidden = !state.query;
    render();
  }, 150);
});

els.clear.addEventListener("click", () => {
  els.search.value = "";
  state.query = "";
  els.clear.hidden = true;
  render();
  els.search.focus();
});

/* ---------- Dark mode pull cord ---------- */

function applyTheme(dark) {
  document.body.classList.toggle("dark", dark);
  if (!els.darkToggle) return;
  els.darkToggle.setAttribute("aria-pressed", String(dark));
  els.darkToggle.setAttribute("aria-label", dark ? "Turn off dark mode" : "Turn on dark mode");
  els.darkToggle.dataset.tip = dark ? "Click to turn off dark mode" : "Click to turn on dark mode";
}

if (els.darkToggle) {
  let saved = null;
  try {
    saved = localStorage.getItem("studyhub-dark");
  } catch (e) {
    saved = null;
  }
  applyTheme(saved === "1");

  els.darkToggle.addEventListener("click", () => {
    els.darkToggle.classList.remove("is-pulling");
    void els.darkToggle.offsetWidth;
    els.darkToggle.classList.add("is-pulling");

    const dark = !document.body.classList.contains("dark");
    applyTheme(dark);
    try {
      localStorage.setItem("studyhub-dark", dark ? "1" : "0");
    } catch (e) {
      /* storage blocked: theme still switches for this visit */
    }
  });

  els.darkToggle.addEventListener("animationend", () => {
    els.darkToggle.classList.remove("is-pulling");
  });
}

/* ---------- Scroll and resize ---------- */

if (!reduceMotion) {
  window.addEventListener("scroll", requestSnap, { passive: true });
  window.addEventListener("resize", requestSnap);
}

/* ---------- Start ---------- */

async function init() {
  try {
    const response = await fetch(DATA_URL);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    state.categories = data.categories;
    buildFilters();
    render();
  } catch (err) {
    console.error(err);
    els.status.textContent = "Our shelves are stuck. Try refreshing, or check that links.json is next to this page.";
    els.results.innerHTML = "";
  }
}

if (!reduceMotion) createStage();
init();
