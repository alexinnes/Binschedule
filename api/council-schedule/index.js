const { getClientPrincipal } = require("../shared/auth");
const { londonToday, parseCouncilCalendar } = require("./councilSchedule");

const COUNCIL_URL = "https://onlineservices.glasgow.gov.uk/forms/refuseandrecyclingcalendar/PrintCalendar.aspx";
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;

async function readHtml(response) {
  if (!response.body) throw new Error("Council response has no body.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let html = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_RESPONSE_BYTES) {
        await reader.cancel();
        throw new Error("Council response exceeds the size limit.");
      }
      html += decoder.decode(value, { stream: true });
    }
    return html + decoder.decode();
  } finally {
    reader.releaseLock();
  }
}

module.exports = async function (context, req) {
  const principal = getClientPrincipal(req);
  if (!Array.isArray(principal?.userRoles) || !principal.userRoles.includes("admin")) {
    context.res = { status: 403, body: { error: "Admin role required." } };
    return;
  }

  const uprn = (process.env.COUNCIL_UPRN || "").trim();
  if (!/^\d{1,20}$/.test(uprn)) {
    context.res = { status: 500, body: { error: "Council import is not configured. Set a valid COUNCIL_UPRN in the API settings." } };
    return;
  }

  const today = londonToday();
  const currentYear = Number(today.slice(0, 4));
  const years = [currentYear, currentYear + 1];
  let calendars;
  try {
    calendars = await Promise.all(years.map(async (year) => {
      const url = new URL(COUNCIL_URL);
      url.searchParams.set("UPRN", uprn);
      url.searchParams.set("Year", String(year));
      const response = await fetch(url, {
        headers: { "User-Agent": "Mozilla/5.0 (bin-schedule script)" },
        redirect: "error",
        signal: AbortSignal.timeout(20000)
      });
      if (!response.ok) throw new Error("Council request failed.");
      return readHtml(response);
    }));
  } catch {
    context.log.error("Council schedule request failed.");
    context.res = {
      status: 502,
      body: { error: "Could not load the council schedule. Check council availability and try again." }
    };
    return;
  }

  try {
    const parsed = calendars.map((html, index) => parseCouncilCalendar(html, years[index], today));
    if (!parsed.some((calendar) => calendar.hasBins)) throw new Error("No published collections found.");
    const collections = parsed.flatMap((calendar) => calendar.collections);
    context.res = {
      status: 200,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
      body: { collections }
    };
  } catch {
    context.log.error("Council schedule response could not be interpreted.");
    context.res = {
      status: 502,
      body: { error: "Council collection details are missing or unsupported. Check the council website before trying again." }
    };
  }
};
