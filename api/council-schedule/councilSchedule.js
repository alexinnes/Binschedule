const { parseDocument, DomUtils } = require("htmlparser2");

const ALLOWED_BINS = new Set(["green", "blue", "grey", "brown", "purple"]);
const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];

function londonToday(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function elements(root, predicate) {
  return DomUtils.findAll((node) => node.type === "tag" && predicate(node), [root]);
}

function parseCouncilCalendar(html, expectedYear, today = londonToday()) {
  const document = parseDocument(html);
  const yearElements = elements(document, (node) => node.attribs.id === "Year");
  if (yearElements.length !== 1 || DomUtils.textContent(yearElements[0]).trim() !== String(expectedYear)) {
    throw new Error("Council calendar year is missing or incorrect.");
  }

  const byDate = new Map();
  let hasBins = false;
  MONTHS.forEach((month, monthIndex) => {
    const tables = elements(document, (node) => node.name === "table" && node.attribs.id === `${month}_Calendar`);
    if (tables.length !== 1) throw new Error("Council calendar months are missing or incomplete.");
    const cells = elements(tables[0], (node) =>
      node.name === "td" && (node.attribs.class || "").split(/\s+/).includes("calendar-day")
    );
    if (!cells.length) throw new Error("Council calendar days are missing.");
    cells.forEach((cell) => {
      const images = elements(cell, (node) => node.name === "img");
      const bins = new Set();
      images.forEach((image) => {
        const filename = (image.attribs.src || "").split("/").pop().toLowerCase();
        if (filename === "spacer.png") return;
        const match = /^cal_([a-z]+)\.png$/.exec(filename);
        const bin = match?.[1];
        if (!bin || !ALLOWED_BINS.has(bin)) throw new Error("Council calendar contains an unsupported bin image.");
        if (image.attribs.alt && image.attribs.alt.trim().toLowerCase() !== `${bin} bin`) {
          throw new Error("Council calendar bin image and label do not match.");
        }
        bins.add(bin);
      });
      if (!bins.size) return;
      hasBins = true;
      const dateCells = elements(cell, (node) =>
        node.name === "td" && node.attribs.align === "right" && node.attribs.colspan === "2"
      );
      if (dateCells.length !== 1) throw new Error("Council calendar date is missing.");
      const dayText = DomUtils.textContent(dateCells[0]).trim();
      if (!/^\d{1,2}$/.test(dayText)) throw new Error("Council calendar date is invalid.");
      const day = Number(dayText);
      const date = new Date(Date.UTC(expectedYear, monthIndex, day));
      if (date.getUTCFullYear() !== expectedYear || date.getUTCMonth() !== monthIndex || date.getUTCDate() !== day) {
        throw new Error("Council calendar date is invalid.");
      }
      const iso = date.toISOString().slice(0, 10);
      if (iso >= today) {
        if (!byDate.has(iso)) byDate.set(iso, new Set());
        bins.forEach((bin) => byDate.get(iso).add(bin));
      }
    });
  });
  const collections = [...byDate.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, bins]) => ({ date, bins: [...bins].sort(), note: "" }));
  return { collections, hasBins };
}

module.exports = { londonToday, parseCouncilCalendar };
