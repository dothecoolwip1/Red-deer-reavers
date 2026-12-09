import { describe, expect, it } from "vitest";
import { isUpcoming, isoToWall, officerName, oldLinkTarget, words, zonedToIso } from "./club";

describe("Red Deer time", () => {
  it("turns a wall-clock time in Red Deer into the instant, summer and winter", () => {
    expect(zonedToIso("2026-07-01T18:30")).toBe("2026-07-02T00:30:00.000Z");
    expect(zonedToIso("2026-01-15T18:30")).toBe("2026-01-16T01:30:00.000Z");
    expect(zonedToIso("nonsense")).toBeNull();
  });
  it("round-trips", () => {
    expect(isoToWall(zonedToIso("2026-10-18T17:30"))).toBe("2026-10-18T17:30");
    expect(isoToWall(null)).toBe("");
  });
});

describe("old members-area links", () => {
  const meetings = [{ id: "a1", kind: "agm" }, { id: "l1", kind: "leadership" }, { id: "a2", kind: "agm" }];
  const go = (q: string, list: object[] | null = meetings) => oldLinkTarget(new URLSearchParams(q), list as never);
  it("opens the same meeting", () => {
    expect(go("view=meeting&meeting=abc")).toBe("/meetings/abc");
    expect(go("view=exec-meeting&meeting=abc")).toBe("/club/meetings/abc");
  });
  it("finds the latest AGM and leadership meeting", () => {
    expect(go("view=agm")).toBe("/meetings/a2");
    expect(go("view=leadership")).toBe("/meetings/l1");
    expect(go("view=agm-admin")).toBe("/club/meetings/a2");
    expect(go("view=agm", [])).toBe("/meetings");
  });
  it("sends the executive's pages to Club admin and everything else to its place", () => {
    expect(go("view=members")).toBe("/club/members");
    expect(go("view=exec-notices")).toBe("/club/notices");
    expect(go("view=history")).toBe("/club/dues-history");
    expect(go("view=join")).toBe("/membership");
    expect(go("view=account")).toBe("/membership");
    expect(go("")).toBe("/");
  });
});

describe("meetings", () => {
  const now = Date.parse("2026-12-09T12:00:00Z");
  it("stays upcoming until half an hour after it ends", () => {
    expect(isUpcoming({ starts_at: "2026-12-09T10:00:00Z", ends_at: "2026-12-09T11:45:00Z" }, now)).toBe(true);
    expect(isUpcoming({ starts_at: "2026-12-09T10:00:00Z", ends_at: "2026-12-09T11:00:00Z" }, now)).toBe(false);
    expect(isUpcoming({ starts_at: "2026-12-09T08:00:00Z" }, now)).toBe(true);
    expect(isUpcoming({ starts_at: "2026-12-10T08:00:00Z", cancelled: true }, now)).toBe(false);
  });
  it("names office holders kindly", () => {
    expect(officerName("president", "Kedrixx (no currently active account)")).toBe("Kedrixx (account not currently linked)");
    expect(officerName("secretary", null)).toBe("not assigned");
  });
});

describe("error words", () => {
  it("speaks plainly and never reveals whether an account exists", () => {
    expect(words({ code: "42501" })).toBe("You do not have permission to do that.");
    expect(words({ code: "P0001", message: "nominations are closed" })).toBe("Nominations are closed.");
    expect(words({ code: "invalid_credentials" })).toMatch(/do not match/);
    expect(words({ code: "user_already_exists" })).toMatch(/sign in or reset/);
  });
});
