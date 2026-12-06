const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];

function printCalendar(year, entries = []) {
  const months = MONTHS.map((month, monthIndex) => {
    const dates = entries.filter((entry) => entry.month === monthIndex);
    const cells = dates.map((entry) => `
      <td class="calendar-day"><table><tr><td align="right" colspan="2">${entry.day}</td></tr>
        <tr><td>${entry.bins.map((bin) => `<img src="../Images/Bins/cal_${bin}.png" alt="${bin} Bin">`).join("")}</td></tr>
        <tr><td><img src="../Images/Bins/spacer.png"></td></tr></table></td>`).join("");
    return `<table id="${month}_Calendar"><tr>${cells || '<td class="calendar-day"></td>'}</tr></table>`;
  }).join("");
  return `<div id="Year">${year}</div>${months}`;
}

module.exports = { printCalendar };
