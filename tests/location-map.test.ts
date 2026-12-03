// Map location picker (ticket 17): pins come from the dataset's coordinates and land
// where the approved mockup (screen 23) draws them; nothing is looked up on a server.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { project } from "@/components/location-map";
import { climateDataset } from "@/lib/data";

/** Pin centres in mockup/map-picker.html (same 560 × 640 drawing). */
const MOCKUP_PINS: Record<string, { x: number; y: number }> = {
  "shah-alam": { x: 212.3, y: 432.3 },
  putrajaya: { x: 229.9, y: 447.7 },
  "kota-bharu": { x: 290.4, y: 95.7 },
  "johor-bahru": { x: 457.6, y: 606.1 },
  "george-town": { x: 80.3, y: 174.9 },
};

describe("location map", () => {
  it("has one pin per dataset location, placed from its coordinates where the mockup shows it", () => {
    expect(climateDataset.locations.map((l) => l.id).sort()).toEqual(Object.keys(MOCKUP_PINS).sort());
    for (const location of climateDataset.locations) {
      const { x, y } = project(location.coordinates);
      const expected = MOCKUP_PINS[location.id];
      expect(Math.abs(x - expected.x), location.id).toBeLessThan(3);
      expect(Math.abs(y - expected.y), location.id).toBeLessThan(3);
      expect(x).toBeGreaterThan(0);
      expect(x).toBeLessThan(560);
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(640);
    }
  });

  it("keeps pins far enough apart to tap separately (Shah Alam and Putrajaya are closest)", () => {
    const points = climateDataset.locations.map((l) => project(l.coordinates));
    for (let i = 0; i < points.length; i++) {
      for (let j = i + 1; j < points.length; j++) {
        expect(Math.hypot(points[i].x - points[j].x, points[i].y - points[j].y)).toBeGreaterThan(20);
      }
    }
  });

  it("sets the same location id the list uses and never looks anything up on a server", () => {
    const source = readFileSync("components/location-map.tsx", "utf8");
    expect(source).not.toMatch(/\bfetch\(|\/api\//);
    // A tap outside the pins clears the location; it never picks the nearest one.
    expect(source).toMatch(/onChange\(""\)/);
    expect(source).not.toMatch(/nearest/i);
  });
});
