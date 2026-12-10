import { describe, expect, it } from "vitest";
import { cleanSiteLink, linkHref, moveRow, nextPosition, ordered } from "./siteLinks";

describe("cleanSiteLink", () => {
  it("accepts web links, adding https", () => {
    expect(cleanSiteLink("instagram.com/reddeerreavers")).toEqual({ url: "https://instagram.com/reddeerreavers" });
    expect(cleanSiteLink(" https://discord.gg/abc ")).toEqual({ url: "https://discord.gg/abc" });
  });
  it("turns an email address into a mailto link", () => {
    expect(cleanSiteLink("info@reddeerreavers.com")).toEqual({ url: "mailto:info@reddeerreavers.com" });
    expect(cleanSiteLink("mailto:info@reddeerreavers.com")).toEqual({ url: "mailto:info@reddeerreavers.com" });
  });
  it("keeps site pages as they are", () => {
    expect(cleanSiteLink("training.html#start")).toEqual({ url: "training.html#start" });
  });
  it("refuses scripts, spaces and nonsense", () => {
    expect(cleanSiteLink("javascript:alert(1)")).toHaveProperty("error");
    expect(cleanSiteLink("data:text/html,hi")).toHaveProperty("error");
    expect(cleanSiteLink("two words")).toHaveProperty("error");
    expect(cleanSiteLink("")).toHaveProperty("error");
    expect(cleanSiteLink("nothing")).toHaveProperty("error");
  });
});

const rows = [
  { id: "a", section: "follow" as const, position: 1 },
  { id: "b", section: "follow" as const, position: 2 },
  { id: "c", section: "follow" as const, position: 3 },
  { id: "t", section: "top" as const, position: 1 }
];

describe("ordering", () => {
  it("puts sections in page order", () => {
    expect(ordered(rows).map(r => r.id)).toEqual(["t", "a", "b", "c"]);
  });
  it("moves a row within its section", () => {
    expect(moveRow(rows, "b", -1)).toEqual([["b", 1], ["a", 2]]);
    expect(moveRow(rows, "c", 1)).toEqual([]);
    expect(moveRow(rows, "t", -1)).toEqual([]);
  });
  it("renumbers when positions have gaps or ties", () => {
    const messy = [{ id: "x", section: "top" as const, position: 5 }, { id: "y", section: "top" as const, position: 5 }];
    const moves = moveRow(messy, "y", -1);
    expect(new Map(moves).get("y")).toBe(1);
  });
  it("finds the next position", () => {
    expect(nextPosition(rows, "follow")).toBe(4);
    expect(nextPosition(rows, "contact")).toBe(1);
  });
  it("resolves site pages against the site", () => {
    expect(linkHref("events.html", "https://reddeerreavers.com/")).toBe("https://reddeerreavers.com/events.html");
    expect(linkHref("mailto:a@b.ca", "https://reddeerreavers.com/")).toBe("mailto:a@b.ca");
  });
});
