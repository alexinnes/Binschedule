const test = require("node:test");
const assert = require("node:assert/strict");
const { londonToday, parseCouncilCalendar } = require("./councilSchedule");
const { printCalendar } = require("./__fixtures__/printCalendar");

test("imports only dates and bin colours shown on the printable calendar", () => {
  const html = printCalendar(2027, [
    { month: 0, day: 24, bins: ["Blue", "Green"] },
    { month: 1, day: 18, bins: ["Purple"] }
  ]) + "<p>Next Green Bin day is Today. Green Bins are emptied every 7 days.</p>";
  const result = parseCouncilCalendar(html, 2027, "2027-01-01");
  assert.deepEqual(result.collections, [
    { date: "2027-01-24", bins: ["blue", "green"], note: "" },
    { date: "2027-02-18", bins: ["purple"], note: "" }
  ]);
  assert.equal(result.hasBins, true);
});

test("ignores past calendar entries but recognises a calendar with no upcoming dates", () => {
  const result = parseCouncilCalendar(printCalendar(2026, [
    { month: 2, day: 28, bins: ["Brown"] }
  ]), 2026, "2026-03-29");
  assert.deepEqual(result.collections, []);
  assert.equal(result.hasBins, true);
});

test("rejects incomplete calendars, unsupported bins and invalid dates", () => {
  assert.throws(() => parseCouncilCalendar("<div id='Year'>2027</div>", 2027, "2027-01-01"), /months/);
  assert.throws(() => parseCouncilCalendar(printCalendar(2026), 2027, "2027-01-01"), /year/);
  assert.throws(() => parseCouncilCalendar(printCalendar(2027, [
    { month: 0, day: 1, bins: ["Orange"] }
  ]), 2027, "2027-01-01"), /unsupported/);
  assert.throws(() => parseCouncilCalendar(printCalendar(2027, [
    { month: 1, day: 30, bins: ["Green"] }
  ]), 2027, "2027-01-01"), /invalid/);
});

test("uses London calendar dates across the daylight-saving transition", () => {
  assert.equal(londonToday(new Date("2026-03-29T23:30:00Z")), "2026-03-30");
});
