const test = require("node:test");
const assert = require("node:assert/strict");
const handler = require("./index");
const { londonToday } = require("./councilSchedule");
const { printCalendar } = require("./__fixtures__/printCalendar");

function request(roles) {
  return {
    headers: {
      "x-ms-client-principal": Buffer.from(JSON.stringify({ userRoles: roles })).toString("base64")
    }
  };
}

test("requires admin and a configured property identifier before fetching", async () => {
  const previous = process.env.COUNCIL_UPRN;
  const originalFetch = global.fetch;
  let fetched = false;
  global.fetch = async () => { fetched = true; throw new Error("Unexpected request"); };
  try {
    process.env.COUNCIL_UPRN = "123";
    const forbidden = { log: { error() {} } };
    await handler(forbidden, request(["authenticated"]));
    assert.equal(forbidden.res.status, 403);
    process.env.COUNCIL_UPRN = "";
    const missing = { log: { error() {} } };
    await handler(missing, request(["admin"]));
    assert.equal(missing.res.status, 500);
    assert.equal(fetched, false);
  } finally {
    if (previous === undefined) delete process.env.COUNCIL_UPRN;
    else process.env.COUNCIL_UPRN = previous;
    global.fetch = originalFetch;
  }
});

test("returns only published calendar collections without writing storage", async () => {
  const previous = process.env.COUNCIL_UPRN;
  const originalFetch = global.fetch;
  process.env.COUNCIL_UPRN = "123";
  const today = londonToday();
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7)) - 1;
  const day = Number(today.slice(8, 10));
  const yearsRequested = [];
  global.fetch = async (url, options) => {
    assert.equal(url.searchParams.get("UPRN"), "123");
    assert.equal(options.redirect, "error");
    const requestedYear = Number(url.searchParams.get("Year"));
    yearsRequested.push(requestedYear);
    const entries = requestedYear === year ? [{ month, day, bins: ["Green"] }] : [];
    return new Response(printCalendar(requestedYear, entries));
  };
  try {
    const context = { log: { error() {} } };
    await handler(context, request(["admin"]));
    assert.equal(context.res.status, 200);
    assert.deepEqual(yearsRequested.sort(), [year, year + 1]);
    assert.equal(context.res.body.collections.length, 1);
    assert.deepEqual(context.res.body.collections[0].bins, ["green"]);
  } finally {
    if (previous === undefined) delete process.env.COUNCIL_UPRN;
    else process.env.COUNCIL_UPRN = previous;
    global.fetch = originalFetch;
  }
});

test("rejects empty calendars instead of treating them as a successful lookup", async () => {
  const previous = process.env.COUNCIL_UPRN;
  const originalFetch = global.fetch;
  process.env.COUNCIL_UPRN = "123";
  global.fetch = async (url) => new Response(printCalendar(Number(url.searchParams.get("Year"))));
  try {
    const context = { log: { error() {} } };
    await handler(context, request(["admin"]));
    assert.equal(context.res.status, 502);
    assert.match(context.res.body.error, /missing or unsupported/);
  } finally {
    if (previous === undefined) delete process.env.COUNCIL_UPRN;
    else process.env.COUNCIL_UPRN = previous;
    global.fetch = originalFetch;
  }
});

test("surfaces council failures without returning their details", async () => {
  const previous = process.env.COUNCIL_UPRN;
  const originalFetch = global.fetch;
  process.env.COUNCIL_UPRN = "123";
  global.fetch = async () => new Response("", { status: 503 });
  try {
    const context = { log: { error() {} } };
    await handler(context, request(["admin"]));
    assert.equal(context.res.status, 502);
    assert.match(context.res.body.error, /Could not load/);
  } finally {
    if (previous === undefined) delete process.env.COUNCIL_UPRN;
    else process.env.COUNCIL_UPRN = previous;
    global.fetch = originalFetch;
  }
});

test("reports an unrecognised council page without producing a schedule", async () => {
  const previous = process.env.COUNCIL_UPRN;
  const originalFetch = global.fetch;
  process.env.COUNCIL_UPRN = "123";
  global.fetch = async () => new Response("<p>Collection details unavailable</p>");
  try {
    const context = { log: { error() {} } };
    await handler(context, request(["admin"]));
    assert.equal(context.res.status, 502);
    assert.match(context.res.body.error, /missing or unsupported/);
    assert.equal(context.res.body.collections, undefined);
  } finally {
    if (previous === undefined) delete process.env.COUNCIL_UPRN;
    else process.env.COUNCIL_UPRN = previous;
    global.fetch = originalFetch;
  }
});
