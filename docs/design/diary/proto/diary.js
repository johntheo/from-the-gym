// Diary by day: clickable prototype. Static, no app code. Every state is a hash (#feed, #bell, #first...).
// "?freeze" turns off the 2 s read timer (used for screenshots).
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const circled = (t) => esc(t).replace(/(?<![\w.,])\d+(?:[.,]\d+)*(?!\w|[.,]\d)/, (m) => `<span class="circ">${m}</span>`);
const art = (c, r) => CAST[c + ":" + r] || CAST["the-locker:noir"];
const FROZEN = location.search.includes("freeze");
const REDUCED = location.search.includes("rm") || matchMedia("(prefers-reduced-motion: reduce)").matches;
const live = (msg) => { const l = $("#live"); l.textContent = ""; setTimeout(() => (l.textContent = msg), 50); };

const BELL = `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5.2 17.1 C6.3 15.6 6.9 13.9 6.8 11.4 C6.7 7.9 9 5.3 12.1 5.3 C15.1 5.4 17.3 7.9 17.2 11.3 C17.1 13.9 17.7 15.6 18.9 17 C14.4 17.4 9.7 17.5 5.2 17.1 Z M12 3.2 L12.1 5.3 M10 19.4 C10.6 20.6 13.3 20.7 14 19.3" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const NOSIGNAL = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9.2 C8.4 4.6 15.6 4.6 21 9.2 M6.2 12.6 C9.6 9.8 14.4 9.8 17.8 12.6 M9.4 16 C10.9 14.9 13.1 14.9 14.6 16 M12 19.4 L12 19.5 M4 3.8 L20.2 20.4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>`;
const ULINE = `<svg viewBox="0 0 100 8" preserveAspectRatio="none" aria-hidden="true"><path d="M1 5 C20 3 45 6.5 70 4.2 S94 3.6 99 4.8"/></svg>`;
const NAMES = { "the-barbell": "The Barbell", monday: "Monday", "the-dumbbell-rack": "The Dumbbell Rack", quadriceps: "Quadriceps", triceps: "Triceps", wednesday: "Wednesday", "the-machine-in-the-corner": "The Machine In The Corner", chest: "Chest", "the-locker": "The Locker", "the-squat-rack": "The Squat Rack", "the-flat-bench": "The Flat Bench", "the-weight-plate": "The Weight Plate", "the-treadmill": "The Treadmill" };

// Today is Wed, Dec 23 2026 in the lifter's zone. Max 3 notes a day: the workout note first, then recados.
const DAYS = [
  { key: "2026-12-23", label: "Today", notes: [
    { id: "n1", kind: "workout", c: "the-barbell", r: "passive-aggressive", text: "100 kg for 5. Ten weeks running. I'm not saying it's frozen. I'm saying it's very consistent.", meta: "Chest Day · 7:40 PM", unread: true },
    { id: "n2", kind: "note", c: "wednesday", r: "passive-aggressive", text: "You came in on a Wednesday. First time in 9 workouts. No, I'm fine. The sprinklers are on.", meta: "Left in your locker · 9:12 PM", unread: true } ] },
  { key: "2026-12-22", label: "Yesterday", notes: [
    { id: "n3", kind: "note", c: "the-flat-bench", r: "clingy", text: "Tuesday came and went. I kept your spot warm for 2 hours. Someone sat on me. It wasn't the same.", meta: "Left in your locker · 6:30 PM", unread: true } ] },
  { key: "2026-12-21", label: "Mon, Dec 21", notes: [
    { id: "n4", kind: "workout", c: "chest", r: "exhausted", text: "12 sets this week. Again. I'm not sore, I'm tired of being the only one invited.", meta: "Chest Day · 6:05 PM" },
    { id: "n5", kind: "note", c: "quadriceps", r: "needy", text: "Saw you walk past the leg press. You didn't even look.", meta: "Left in your locker · 7:20 PM" },
    { id: "n6", kind: "note", c: "the-locker", r: "noir", text: "Your towel is still in here. 3 days. I'm not touching it.", meta: "Left in your locker · 9:00 PM" } ] },
  { key: "2026-12-19", label: "Sat, Dec 19", notes: [
    { id: "n7", kind: "workout", c: "the-dumbbell-rack", r: "ex", text: "You used to pick the 30s every Monday. Now it's the cable. I hope it's happy with you.", meta: "Arms · 10:15 AM" } ] },
  { key: "2026-12-17", label: "Thu, Dec 17", notes: [
    { id: "n8", kind: "workout", c: "the-squat-rack", r: "forgotten", text: "It's been 66 days. Someone hung a towel on me. I let them. What else was I going to do?", meta: "Leg Day, allegedly · 6:50 PM" } ] },
];
const ALL = DAYS.flatMap((d) => d.notes.map((n) => ({ ...n, day: d.label })));
const unread = new Set(ALL.filter((n) => n.unread).map((n) => n.id));

// First login: today plus the last 5 workout days, written one by one.
const FIRST = [
  { label: "Today", wd: "today", n: { id: "f1", kind: "note", c: "the-locker", r: "noir", text: "New name on the locker. I read the whole logbook. Every set. Every skipped Monday.", meta: "Left in your locker · just now" } },
  { label: "Mon, Dec 21", wd: "Monday", n: { id: "f2", kind: "workout", c: "chest", r: "exhausted", text: "12 sets this week. Again. I'm not sore, I'm tired of being the only one invited.", meta: "Chest Day · 6:05 PM" } },
  { label: "Sat, Dec 19", wd: "Saturday", n: { id: "f3", kind: "workout", c: "the-dumbbell-rack", r: "ex", text: "You used to pick the 30s every Monday. Now it's the cable. I hope it's happy with you.", meta: "Arms · 10:15 AM" } },
  { label: "Thu, Dec 17", wd: "Thursday", n: { id: "f4", kind: "workout", c: "the-squat-rack", r: "forgotten", text: "It's been 66 days. Someone hung a towel on me. I let them.", meta: "Leg Day, allegedly · 6:50 PM" } },
  { label: "Mon, Dec 14", wd: "Monday", n: { id: "f5", kind: "workout", c: "monday", r: "clingy", text: "9 Mondays in a row. People say I'm the worst day. You never did.", meta: "Chest Day · 6:10 PM" } },
  { label: "Sat, Dec 12", wd: "Saturday", n: { id: "f6", kind: "workout", c: "triceps", r: "exhausted", text: "Dips after bench after flyes. I'd file a complaint, but I'm the arm that writes.", meta: "Arms · 9:40 AM" } },
];

// ---------- Handwriting ----------
// One span per letter; delay grows per letter, with a breath after spaces and punctuation.
const T = { letter: 180, step: 62, space: 90, punct: 140, line: 480, hold: 1600, fade: 320 };
function hand(phrase) {
  let t = 0;
  const words = phrase.split(" ").map((w) => `<span class="w">${[...w].map((ch) => {
    const d = t; t += /[.,…]/.test(ch) ? T.punct : T.step;
    return `<span class="ch" style="--d:${d}ms">${esc(ch)}</span>`;
  }).join("")}</span>`);
  const html = words.map((w, i) => (i ? (t += T.space - T.step, w) : w)).join(" ");
  return { html: `<span class="write" style="--total:${t}ms">${html}</span>`, total: t };
}
function writeLoop(el, phrases, { once = false } = {}) {
  let i = 0, timer;
  const next = () => {
    const { html, total } = hand(phrases[i % phrases.length]);
    el.innerHTML = html + `<svg class="uline" viewBox="0 0 100 8" preserveAspectRatio="none" aria-hidden="true" style="--total:${total}ms"><path pathLength="1" d="M1 5 C20 3 45 6.5 70 4.2 S94 3.6 99 4.8"/></svg>`;
    const cycle = REDUCED ? 3600 : total + 80 + T.line + T.hold;
    if (once && i === phrases.length - 1) return;
    timer = setTimeout(() => { const w = $(".write", el); if (w) w.classList.add("out"); timer = setTimeout(() => { i++; next(); }, T.fade); }, cycle);
  };
  next();
  return () => clearTimeout(timer);
}
const PHRASES = ["Reading your logbook…", "Counting every set…", "Asking the bench about you…"];

// ---------- Pieces ----------
const TILTS = ["-1.4deg", "1.4deg", "-.6deg", "1deg"];
function note(n, i, o = {}) {
  const isNew = o.forceNew || (!o.noNew && unread.has(n.id));
  const share = o.noShare ? "" : `<div class="note-foot"><a class="share" href="#${n.kind === "note" ? "share-note" : "share"}" data-from="${n.id}" aria-haspopup="dialog" aria-expanded="false">${I.plane}<span class="lbl">Share</span></a></div>`;
  return `<article class="note ${n.kind === "note" ? "recado" : ""} ${isNew ? "unread" : ""} ${o.cls || ""}" id="${n.id}" data-id="${n.id}" tabindex="-1" style="--tilt:${o.tilt || TILTS[i % 4]}" aria-labelledby="${n.id}-w">
    ${isNew ? `<span class="new" aria-hidden="true">new</span>` : ""}
    <span class="doodle" aria-hidden="true">${art(n.c, n.r)}</span>
    <p class="who" id="${n.id}-w">${NAMES[n.c]}${isNew ? `<span class="sr">, unread</span>` : ""}</p><p class="when">${n.meta}</p>
    <p class="text">${circled(n.text)}</p>${share}</article>`;
}
const dayHead = (label, id) => `<h2 class="day-h" id="${id}">${label}${ULINE}</h2>`;
function day(d, k) {
  return `<section class="day" aria-labelledby="d-${k}">${dayHead(d.label, "d-" + k)}<ol class="day-notes">${d.notes.map((n, i) => `<li>${note(n, i + k)}</li>`).join("")}</ol></section>`;
}
function bar(count = unread.size, { bell = true } = {}) {
  const label = count ? `Notifications, ${count} unread` : "Notifications";
  return `<header class="bar">${BRAND.replace('href="#board"', 'href="#feed"')}
    ${bell ? `<a class="iconbtn bellbtn" href="#bell" aria-haspopup="dialog" aria-label="${label}">${BELL}${count ? `<span class="badge" aria-hidden="true">${count > 9 ? "9+" : count}</span>` : ""}</a>` : ""}
    <a class="iconbtn menubtn" href="#menu" aria-haspopup="dialog" aria-label="Menu">${I.menu}</a></header>`;
}
const feed = (extra = "") => bar() + extra + `<main class="board"><h1 class="sr">Your diary</h1>${DAYS.map(day).join("")}</main>`;

// ---------- Sheets ----------
const sheet = (id, title, body, close = "#feed") => `<a class="scrim" href="${close}" aria-label="Close" tabindex="-1"></a>
  <section class="sheet" role="dialog" aria-modal="true" aria-labelledby="${id}"><div class="grab"></div>
  <div class="sheet-head"><h2 id="${id}" tabindex="-1">${title}</h2><a class="iconbtn" href="${close}" aria-label="Close">${I.close}</a></div>${body}</section>`;

function bellSheet(mode) {
  const items = ALL.filter((n) => unread.has(n.id));
  if (mode === "empty" || mode === "done" || !items.length) {
    return sheet("b-t", "New on your board", `<div class="quiet" tabindex="-1" id="quiet">
      <span class="mini" aria-hidden="true">${art("the-locker", "exhausted")}</span>
      <p class="said">Nothing new. The gym is quiet.</p><p class="by">The Locker</p></div>
      ${mode === "done" ? `<p class="done-line">All caught up. New notes land here first.</p>` : ""}`);
  }
  return sheet("b-t", "New on your board", `<ul class="rows" aria-label="${items.length} unread">${items.map((n) => `<li>
      <a class="row bell-row" href="#go-${n.id}"><span class="mini" aria-hidden="true">${art(n.c, n.r)}</span>
      <span class="grow"><span class="who-line">${NAMES[n.c]} <span>· ${n.day}</span></span>
      <span class="first">${esc(n.text.split(/(?<=[.!?])\s/)[0])}</span>
      <span class="kind">${n.kind === "workout" ? "About your workout" : "Left in your locker"}</span></span></a></li>`).join("")}</ul>
    <div class="sheet-actions"><button class="outline" id="markall">Mark all as read</button></div>`);
}
function shareSheet(kind, offline = false) {
  const n = kind === "note" ? ALL.find((x) => x.id === "n2") : ALL.find((x) => x.id === "n1");
  const img = kind === "note" ? "../assets/note-card-9x16.png" : "../assets/workout-card-9x16.png";
  const dis = offline ? ' aria-disabled="true"' : "";
  const hevy = kind === "note" ? "" : `<p class="section-label">Hevy</p><ul class="rows"><li><a class="row" href="#feed"${dis}>${I.pin}<span class="grow">Add to my Hevy workout<small>Adds the square card as a photo on Chest Day, today. Only when you tap.</small></span>${I.chev}</a></li></ul>`;
  return sheet("s-t", kind === "note" ? "Send this note" : "Send this page", `
    ${offline ? `<p class="note-off" role="status">No signal. Cards are made on our side, so sharing waits until you're back.</p>` : ""}
    <div class="share-preview"><span class="thumb"><img src="${img}" alt="Story card: ${NAMES[n.c]}"></span><p><strong>${NAMES[n.c]} · ${n.day}</strong>${kind === "note" ? "A note left in your locker. Story card, 9:16." : "Story card, 9:16. Your phone picks where it goes."}</p></div>
    <div class="primary-row"><a class="tape" href="#feed"${dis}>${I.plane}Share to Story</a></div>
    <p class="section-label">Download</p>
    <div class="split"><button class="outline"${dis}>${I.dl}Story 9:16</button><button class="outline"${dis}>${I.dl}Square 1:1</button></div>${hevy}`);
}
function menuSheet() {
  return sheet("m-t", "Your locker", `<ul class="rows">
    <li><div class="row" role="switch" aria-checked="true"><span class="grow">Let your gym text you<small>On. At most one note a day, never at night.</small></span><span class="switch"></span></div></li>
    <li><button class="row"><span class="grow">Get a note now<small>Your gym leaves one on today's page. Try it.</small></span>${I.chev}</button></li></ul>
    <p class="section-label">Your data</p>
    <ul class="rows"><li><div class="row"><span class="grow">Connected to Hevy as benchbro_91<small>We read your workouts. We never change them unless you tap "Add to Hevy".</small></span></div></li>
    <li><a class="row" href="#feed"><span class="grow">Privacy</span>${I.chev}</a></li>
    <li class="row" style="flex-wrap:wrap;gap:10px"><span class="danger">Erase my data</span><span class="danger">Disconnect &amp; delete everything</span></li></ul>
    <p class="fine">Works with Hevy. Both red buttons ask once more before deleting anything.</p>`);
}

// ---------- First login ----------
function lockerLoad(sub = true) {
  return `<section class="locker-load" aria-labelledby="ll-t"><h1 class="sr" id="ll-t">Writing your diary</h1>
    <p class="tag"><span class="mini" aria-hidden="true">${art("the-locker", "noir")}</span><span>The Locker</span></p>
    <p class="phrase" aria-hidden="true"></p><p class="sr">Your gym is reading your logbook.</p>
    ${sub ? `<p class="sub muted-chalk">First visit takes about a minute. Your days show up here as they're written.</p>` : ""}</section>`;
}
function pending(f, k, active) {
  return `<section class="day pending" id="slot-${k}" aria-labelledby="pd-${k}">${dayHead(f.label, "pd-" + k)}
    <div class="ph" style="--tilt:${k % 2 ? ".8deg" : "-.6deg"}" aria-label="${f.label}: still being written">
      <p class="who">${NAMES[f.n.c]}</p>
      ${active ? `<p class="hand" aria-hidden="true" data-write="Still writing about ${f.wd === "today" ? "today" : f.wd}…"></p>` : `<p class="hand waiting" aria-hidden="true">Waiting for the pen.</p>`}
    </div></section>`;
}
const doneDay = (f, k, drop) => `<section class="day ${drop ? "drop" : ""}" id="slot-${k}" aria-labelledby="fd-${k}">${dayHead(f.label, "fd-" + k)}<ol class="day-notes"><li>${note(f.n, k, { forceNew: true })}</li></ol></section>`;
function firstView(k) {
  if (k === 0) return bar(0) + `<main class="board">${lockerLoad()}</main>`;
  return bar(k) + `<main class="board"><h1 class="sr">Your diary</h1>${FIRST.map((f, i) => (i < k ? doneDay(f, i) : pending(f, i, i === k))).join("")}</main>`;
}
let stopFirst = [];
function playFirst() {
  // Real timings vary; this plays the order and pacing: hero until today lands, then a day every 1.8 s.
  let k = 0;
  $("#app").innerHTML = firstView(0);
  stopFirst.push(writeLoop($(".phrase"), PHRASES));
  const land = () => {
    k++;
    if (k === 1) {
      stopFirst.forEach((s) => s()); stopFirst = [];
      $("#app").innerHTML = firstView(1);
      $("#slot-0").classList.add("drop");
      live("Today is ready.");
    } else {
      const slot = $("#slot-" + (k - 1));
      slot.outerHTML = doneDay(FIRST[k - 1], k - 1, true);
      live(`${FIRST[k - 1].label} is ready.`);
      const b = $(".badge"); if (b) { b.textContent = k; b.classList.remove("bump"); void b.offsetWidth; b.classList.add("bump"); }
      $(".bellbtn").setAttribute("aria-label", `Notifications, ${k} unread`);
    }
    const nextSlot = $("#slot-" + k);
    if (nextSlot) { nextSlot.outerHTML = pending(FIRST[k], k, true); startWriters(); }
    if (k < FIRST.length) stopFirst.push(((t) => () => clearTimeout(t))(setTimeout(land, 1800)));
    else live(`Your diary is ready. ${FIRST.length} days.`);
  };
  stopFirst.push(((t) => () => clearTimeout(t))(setTimeout(land, REDUCED ? 2500 : 4600)));
}
function startWriters() { $$("[data-write]").forEach((el) => { if (!el.dataset.on) { el.dataset.on = 1; stopFirst.push(writeLoop(el, [el.dataset.write])); } }); }

// ---------- States ----------
function lockerNote(role, text, title, extra) {
  return bar(0) + `<main class="board stateboard">${note({ id: "st", kind: "workout", c: "the-locker", r: role, text, meta: title }, 0, { noShare: true, tilt: "-1.2deg", cls: "drop" })}${extra}</main>`;
}
const STATES = {
  empty: () => lockerNote("forgotten", "0 workouts. I've kept your locker clean for nothing. The bench asked about you. I said you were busy.", "Waiting", `<p class="chalk" style="margin:28px 4px 0">Log one workout in Hevy. Your first page lands here the same day.</p>`),
  error: () => lockerNote("ex", "I couldn't read your Hevy. Not you, them. Try again in a minute.", "Hevy didn't answer", `<p style="margin:28px 4px 0"><a class="tape" href="#first">Try again</a></p><p class="muted-chalk" style="margin:18px 4px 0">Nothing was lost. Pages already written stay on the board.</p>`),
  "first-error": () => bar(3) + `<main class="board"><h1 class="sr">Your diary</h1>${FIRST.slice(0, 3).map((f, i) => doneDay(f, i)).join("")}
    <section class="day pending" aria-labelledby="pe">${dayHead("Thu, Dec 17", "pe")}<div class="ph" style="--tilt:-.6deg"><p class="who">The Squat Rack</p><p class="hand">Dropped the pen on Thursday. Give it a second go?</p><p class="tapeish"><button class="tape">Try again</button></p></div></section>
    ${pending(FIRST[4], 4, true)}</main>`,
  offline: () => feed(`<p class="offline-strip" role="status">${NOSIGNAL}No signal. You're reading what's already in your locker.</p>`),
};

// ---------- Router ----------
let opener = null;
function render() {
  stopFirst.forEach((s) => s()); stopFirst = [];
  const s = location.hash.slice(1) || "feed";
  document.body.dataset.state = s;
  document.body.classList.toggle("rm", s === "loading-rm" || REDUCED);
  let h;
  if (s === "first") return playFirst();
  if (s === "loading" || s === "loading-rm") h = bar(0, { bell: false }) + `<main class="board">${lockerLoad(false)}</main>`;
  else if (s.startsWith("first-") && /^\d$/.test(s.slice(6))) h = firstView(+s.slice(6));
  else if (s === "first-done") h = firstView(FIRST.length);
  else if (STATES[s]) h = STATES[s]();
  else if (s === "offline-share") h = STATES.offline() + shareSheet("workout", true);
  else {
    h = feed();
    if (s === "bell") h += bellSheet();
    if (s === "bell-empty") h += bellSheet("empty");
    if (s === "bell-done") h += bellSheet("done");
    if (s === "share") h += shareSheet("workout");
    if (s === "share-note") h += shareSheet("note");
    if (s === "menu") h += menuSheet();
  }
  $("#app").innerHTML = h;
  $$(".phrase").forEach((el) => stopFirst.push(writeLoop(el, PHRASES)));
  startWriters();
  if (s.startsWith("share")) { const b = opener && $(`[data-from="${opener}"]`); (b || $(".share")).setAttribute("aria-expanded", "true"); }
  const dlgTitle = $('[role="dialog"] h2');
  if (dlgTitle) dlgTitle.focus({ preventScroll: true });
  else if (opener && s === "feed") { const back = $(opener.startsWith("n") ? `[data-from="${opener}"]` : opener); back?.focus({ preventScroll: true }); opener = null; }
  if (s === "bell-done") { $("#quiet")?.focus(); live("All notes marked as read."); }
  // Wait for the fonts: the handwriting changes heights, and a scroll measured before would land short.
  if (s.startsWith("go-")) document.fonts.ready.then(() => goTo(s.slice(3)));
  if (!FROZEN && !dlgTitle) watchReads();
}
// Tapping a note in the BellSheet: sheet closes, the feed scrolls to the note's day, focus lands on the note.
function goTo(id) {
  const el = document.getElementById(id);
  if (!el) return;
  // First note of its day: bring the day header along, so the reader sees which day it is.
  const first = !el.closest("li")?.previousElementSibling;
  (first ? el.closest(".day") : el).scrollIntoView({ block: "start", behavior: REDUCED ? "auto" : "smooth" });
  el.focus({ preventScroll: true });
  el.classList.add("found");
  setTimeout(() => el.classList.add("faded"), 2400);
  markRead(id, true);
  history.replaceState(null, "", "#feed");
}
function markRead(id, now) {
  if (!unread.delete(id)) return;
  const el = document.getElementById(id);
  if (el) { el.classList.add("read-now"); setTimeout(() => { $(".new", el)?.remove(); $(".who .sr", el)?.remove(); }, now ? 0 : 220); }
  const b = $(".bellbtn");
  if (b) { b.setAttribute("aria-label", unread.size ? `Notifications, ${unread.size} unread` : "Notifications"); const bd = $(".badge", b); if (bd && unread.size) bd.textContent = unread.size; else bd?.remove(); }
}
// Read = at least 50% of the note on screen for 2 s without a break.
let io;
function watchReads() {
  io?.disconnect();
  const timers = new Map();
  io = new IntersectionObserver((es) => es.forEach((e) => {
    const id = e.target.id;
    if (e.intersectionRatio >= 0.5 && !timers.has(id)) timers.set(id, setTimeout(() => { markRead(id); io.unobserve(e.target); }, 2000));
    else if (e.intersectionRatio < 0.5) { clearTimeout(timers.get(id)); timers.delete(id); }
  }), { threshold: [0, 0.5] });
  $$(".note.unread").forEach((n) => io.observe(n));
}
addEventListener("hashchange", render);
addEventListener("click", (e) => {
  const sh = e.target.closest(".share"); if (sh) opener = sh.dataset.from;
  if (e.target.closest(".bellbtn")) opener = ".bellbtn";
  if (e.target.closest(".menubtn")) opener = ".menubtn";
  if (e.target.closest("#markall")) { unread.clear(); location.hash = "bell-done"; }
  if (e.target.closest('[aria-disabled="true"]')) e.preventDefault();
});
addEventListener("keydown", (e) => {
  if (e.key === "Escape" && $('[role="dialog"]')) location.hash = location.hash.startsWith("#offline") ? "offline" : "feed";
  // Keep Tab inside an open sheet.
  const d = $('[role="dialog"]');
  if (e.key === "Tab" && d) {
    const f = $$("a[href], button:not([disabled]), [tabindex='0']", d);
    if (!f.length) return;
    if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f.at(-1).focus(); }
    else if (!e.shiftKey && document.activeElement === f.at(-1)) { e.preventDefault(); f[0].focus(); }
  }
});
render();
