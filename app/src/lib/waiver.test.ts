import { describe, expect, it } from "vitest";
import source from "../../supabase/waiver/waiver-2026-12.json";
import { ageOn, csvRows, edmontonToday, emptyForm, initialSections, initialsOf, isMinor, payload, problem, receiptOf, type WaiverBody, type WaiverForm } from "./waiver";

const body = source as WaiverBody;
const version = { id: "v1", version: "2026-12", effective_on: "2026-12-10", sha256: "x", body };
const today = "2026-12-10";
const allNo = Object.fromEntries(body.medical_questions.map(q => [q.key, false]));

function adult(): WaiverForm {
  const f = emptyForm("Walk Up");
  return {
    ...f, date_of_birth: "1990-05-01", phone: "403 555 0100", emergency_name: "Pat Up", emergency_phone: "403 555 0101",
    health_answers: { ...allNo }, fitness_confirmed: true, media_consent: true, agree: true, signed_name: "walk  up", signature_png: "data:image/png;base64,AAA",
    initials: Object.fromEntries(initialSections(body, false).map(s => [s.key, "wu"]))
  };
}

describe("waiver", () => {
  it("works out age and Alberta's age of majority on the day", () => {
    expect(ageOn("2008-12-10", today)).toBe(18);
    expect(ageOn("2008-12-11", today)).toBe(17);
    expect(isMinor("2008-12-11", today)).toBe(true);
    expect(isMinor("2008-12-10", today)).toBe(false);
    expect(isMinor("", today)).toBe(false);
    expect(edmontonToday(new Date("2027-01-01T05:00:00Z"))).toBe("2026-12-31");
  });

  it("asks adults to initial the release and parents the guardian agreement", () => {
    expect(initialSections(body, false).map(s => s.key)).toContain("release");
    expect(initialSections(body, false).map(s => s.key)).not.toContain("guardian");
    expect(initialSections(body, true).map(s => s.key)).toContain("guardian");
    expect(initialSections(body, true).map(s => s.key)).not.toContain("release");
  });

  it("lets a complete adult form through and names the first gap", () => {
    expect(problem(adult(), body, today)).toBeNull();
    expect(problem({ ...adult(), signed_name: "Someone Else" }, body, today)).toMatch(/type your full name/);
    expect(problem({ ...adult(), health_answers: { ...allNo, heart: true } }, body, today)).toMatch(/few words/);
    expect(problem({ ...adult(), media_consent: null }, body, today)).toMatch(/photos/);
    expect(problem({ ...adult(), initials: {} }, body, today)).toMatch(/Initial section "2\./);
    expect(problem({ ...adult(), signature_png: "" }, body, today)).toMatch(/Draw/);
  });

  it("needs a parent or guardian, signing in their own name, for a minor", () => {
    const kid = { ...adult(), full_name: "Kid Up", date_of_birth: "2015-01-01", signed_name: "Kid Up",
      initials: Object.fromEntries(initialSections(body, true).map(s => [s.key, "MU"])) };
    expect(problem(kid, body, today)).toMatch(/parent or guardian/);
    const signed = { ...kid, guardian_name: "Mom Up", guardian_phone: "403 555 0102", signed_name: "Mom Up" };
    expect(problem(signed, body, today)).toBeNull();
    const sent = payload(signed, version, today);
    expect(sent.guardian_name).toBe("Mom Up");
    expect(Object.keys(sent.initials)).toContain("guardian");
    expect(Object.keys(payload(adult(), version, today))).not.toContain("guardian_name");
  });

  it("asks for HACSA's details only when they also sign HACSA's waiver", () => {
    const withHacsa = { ...adult(), hacsa: true };
    expect(problem(withHacsa, body, today)).toMatch(/membership type/);
    const filled = { ...withHacsa, hacsa_membership: "participant" as const, address: "1 Main St", postal_code: "T4N 1A1" };
    expect(problem(filled, body, today)).toMatch(/HACSA's waiver/);
    expect(problem({ ...filled, hacsa_agree: true }, body, today)).toBeNull();
    const v = { ...version, hacsa: { id: "h1", version: "2026-12", effective_on: today, sha256: "y", body: {} as never } };
    expect(payload({ ...filled, hacsa_agree: true }, v, today)).toMatchObject({ hacsa: true, hacsa_version_id: "h1", hacsa_membership: "participant" });
    expect(payload(adult(), v, today)).not.toHaveProperty("hacsa");
  });

  it("makes initials, receipts and a spreadsheet", () => {
    expect(initialsOf("Mary-Jane van Dyk")).toBe("MJVD");
    expect(receiptOf("1a2b3c4d-0000-0000-0000-000000000000")).toBe("1A2B3C4D");
    const rows = csvRows([{ id: "1a2b3c4d-0", signed_at: "2026-12-10T00:00:00Z", full_name: "A", date_of_birth: "1990-01-01", is_minor: false, role: "trial",
      health_flagged: true, health_notes: "asthma", media_consent: false, source: "website" } as never], false);
    expect(rows[0]).not.toContain("Health notes");
    expect(rows[1]).toContain("Trying a practice");
  });
});
