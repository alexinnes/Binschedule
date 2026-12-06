(() => {
const TYPES = {Blue:"Paper and cardboard",Green:"General waste",Grey:"Cans and plastics",Brown:"Food and garden waste",Purple:"Glass"};
const $ = s => document.querySelector(s);
const pad = (n, l = 2) => String(n).padStart(l, "0");
const key = d => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
const norm = v => (v == null ? [] : [].concat(v)).map(s => String(s).trim()).filter(Boolean)
  .map(s => s[0].toUpperCase() + s.slice(1).toLowerCase());
const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const nextDay = dow => { const d = today(); d.setDate(d.getDate() + (dow - d.getDay() + 7) % 7); return d; };
const fmt = (d, o) => d.toLocaleDateString("en-GB", o);
const bin = (c, s) => `<span class="bin ${c.toLowerCase()}"${s ? ` style="--s:${s}px"` : ""} aria-hidden="true"></span>`;
const label = b => b.map((x, i) => i ? x.toLowerCase() : x).join(" and ") + (b.length > 1 ? " bins" : " bin");
const fatal = msg => {
  $(".error")?.remove();
  const e = document.createElement("div"); e.className = "error"; e.setAttribute("role", "alert");
  e.innerHTML = `<p>${msg}</p><button type="button">Try again</button>`;
  e.querySelector("button").onclick = load;
  ($("main") || document.body).prepend(e);
};

function card(sel, dow, hideIfEmpty) {
  const el = $(sel), d = nextDay(dow), b = norm(S[key(d)]), n = Math.round((d - today()) / 864e5);
  if (!b.length) {
    if (hideIfEmpty) el.hidden = true;
    else el.querySelector(".body").innerHTML = `<p class="none">No collection listed for ${fmt(d, {day:"numeric", month:"long"})}.</p>`;
    return {el, d, b};
  }
  el.hidden = false;
  el.querySelector(".body").innerHTML =
    `<p class="date">${n === 0 ? "Today" : n === 1 ? "Tomorrow" : `In ${n} days`}<small>${fmt(d, {weekday:"long", day:"numeric", month:"long"})}</small></p>
     <div class="what"><div class="icons">${b.map(c => bin(c)).join("")}</div>
     <div><p class="name">${label(b)}</p><p class="desc">${b.map(c => TYPES[c] || c).join(", ")}</p></div></div>`;
  return {el, d, b};
}

function home() {
  const sun = card("#sunday", 0, false), all = [sun, card("#thursday", 4, true)];
  const soonest = all.filter(c => c.b.length).sort((a, b) => a.d - b.d);
  all.forEach(c => { c.el.classList.remove("hero"); c.el.style.order = 9; });
  soonest.forEach((c, i) => c.el.style.order = i);
  if (soonest[0]) soonest[0].el.classList.add("hero");
  document.title = sun.b.length ? `Sunday Bin: ${sun.b.join(" & ")} - Carmunnock Bin Collection Reminder` : "Carmunnock Bin Collection Reminder";
  $("#legend").closest("section").style.order = 20;
  $("#legend").innerHTML = Object.entries(TYPES).map(([c, t]) =>
    `<li>${bin(c)}<div><b>${c} bin</b><span>${t}${c === "Brown" ? ` (<a href="https://www.glasgow.gov.uk/gardenwaste">garden waste permit</a> required)` : ""}</span></div></li>`).join("");
}

let month = today(); month.setDate(1);
function calendar() {
  const y = month.getFullYear(), m = month.getMonth(), last = new Date(y, m + 1, 0).getDate(), t = key(today()), now = today();
  $("#month").textContent = fmt(month, {month:"long", year:"numeric"});
  $("#today").hidden = y === now.getFullYear() && m === now.getMonth();
  let cells = "", rows = "";
  "Mon Tue Wed Thu Fri Sat Sun".split(" ").forEach(w => cells += `<span>${w}</span>`);
  for (let i = 0; i < (month.getDay() + 6) % 7; i++) cells += `<div class="day blank"></div>`;
  for (let d = 1; d <= last; d++) {
    const dt = new Date(y, m, d), b = norm(S[key(dt)]);
    cells += `<div class="day${key(dt) === t ? " today" : ""}"${b.length ? ` aria-label="${fmt(dt, {day:"numeric", month:"long"})}: ${label(b)}"` : ""}>${d}<i>${b.map(c => `<span class="dot ${c.toLowerCase()}"></span>`).join("")}</i></div>`;
    if (b.length) rows += `<li><time>${fmt(dt, {weekday:"short", day:"numeric", month:"short"})}</time><span class="dots">${b.map(c => bin(c, 22)).join("")}</span><span>${label(b)}</span></li>`;
  }
  $("#grid").innerHTML = cells;
  $("#list").innerHTML = rows || `<li class="none">No collections listed this month.</li>`;
}

let S = {};
function load() {
  $(".error")?.remove();
  fetch("bins.json", {cache:"no-cache"}).then(r => { if (!r.ok) throw 0; return r.json(); }).then(j => {
    S = j;
    if ($("#sunday")) home();
    if ($("#grid")) {
      $("#prev").onclick = () => { month.setMonth(month.getMonth() - 1); calendar(); };
      $("#next").onclick = () => { month.setMonth(month.getMonth() + 1); calendar(); };
      $("#today").onclick = () => { month = today(); month.setDate(1); calendar(); };
      calendar();
    }
  }).catch(() => fatal("Could not load the bin schedule. Check your connection, then try again."));
}
load();
})();
