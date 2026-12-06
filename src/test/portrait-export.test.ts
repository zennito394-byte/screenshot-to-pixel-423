import { describe, expect, it } from "vitest";
import { centreCrop } from "@/lib/pixora-data";

describe("portrait export geometry", () => {
  it("keeps a square image intact for square exports", () => {
    expect(centreCrop(1024, 1024, 1)).toEqual({ x: 0, y: 0, width: 1024, height: 1024 });
  });
  it("crops evenly from both sides for a 4:5 portrait", () => {
    const crop = centreCrop(1000, 1000, 4 / 5);
    expect(crop).toEqual({ x: 100, y: 0, width: 800, height: 1000 });
  });
  it("crops evenly from top and bottom for 16:9", () => {
    expect(centreCrop(1600, 1600, 16 / 9)).toEqual({ x: 0, y: 350, width: 1600, height: 900 });
  });
  it("rejects unusable dimensions", () => {
    expect(() => centreCrop(0, 1000, 1)).toThrow();
    expect(() => centreCrop(1000, 1000, 0)).toThrow();
  });
});