import { describe, expect, it } from "vitest";
import { joinVenue, mapUrl, parseCoords, splitVenue } from "./venue";

describe("practice venue coordinates", () => {
  it("splits the name from the coordinates", () => {
    expect(splitVenue("Tuff Steam & Vac - Red Deer AB (map: 52.26812, -113.81123)")).toEqual({ name: "Tuff Steam & Vac - Red Deer AB", coords: { lat: 52.26812, lng: -113.81123 } });
    expect(splitVenue("Springbrook Archery Centre")).toEqual({ name: "Springbrook Archery Centre", coords: null });
    expect(splitVenue(null)).toEqual({ name: "", coords: null });
  });
  it("joins and replaces coordinates", () => {
    expect(joinVenue("Hall", { lat: 52.1, lng: -113.2 })).toBe("Hall (map: 52.1, -113.2)");
    expect(joinVenue("Hall (map: 1, 2)", null)).toBe("Hall");
  });
  it("reads typed numbers and Google Maps links", () => {
    expect(parseCoords("52.26812, -113.81123")).toEqual({ lat: 52.26812, lng: -113.81123 });
    expect(parseCoords("52.26812 -113.81123")).toEqual({ lat: 52.26812, lng: -113.81123 });
    expect(parseCoords("https://www.google.com/maps/place/X/@52.2681,-113.8112,17z/data=x")).toEqual({ lat: 52.2681, lng: -113.8112 });
    expect(parseCoords("")).toBeUndefined();
    expect(parseCoords("near the river")).toBeNull();
    expect(parseCoords("152, 10")).toBeNull();
  });
  it("links to the pin when there are coordinates", () => {
    expect(mapUrl("Hall (map: 52.1, -113.2)")).toBe("https://www.google.com/maps/search/?api=1&query=52.1%2C-113.2");
    expect(mapUrl("Tuff Steam & Vac")).toBe("https://www.google.com/maps/search/?api=1&query=Tuff%20Steam%20%26%20Vac");
  });
});
