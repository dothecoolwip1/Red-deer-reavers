// The club's executive, captains and officers. First names only. Used by the Leadership page and, as the role
// ribbon on each card, by the Team page (app.js matches a first name to exactly one person on the team list).
// Roles follow the bylaws as amended at the Oct 2026 AGM (executive, plus Secretary Assistant and team captains).
export const EXECUTIVE = [
  { name: "Keston", role: "President", also: "Team Captain", blurb: "Leads the club and its executive, and captains the team on the field." },
  { name: "Carm", role: "Treasurer", blurb: "Keeps the club's books, dues, sponsorships and donations." },
  { name: "Taylor", role: "Secretary", blurb: "Keeps the club's records, minutes and correspondence." }
];
export const CAPTAINS_OFFICERS = [
  { name: "Kolby", role: "Women's Captain", blurb: "Captains the Reavers' women fighters in training and at tournaments." },
  { name: "Garrett", role: "Secretary Assistant", blurb: "Supports the Secretary with the club's records and communications." }
];
export const LEADERS = [...EXECUTIVE, ...CAPTAINS_OFFICERS];
