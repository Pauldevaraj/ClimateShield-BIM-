// Map location picker (ticket 17): pins come from the dataset's coordinates and land
// where the approved mockup (screen 23) draws them; nothing is looked up on a server.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { labelSide, PIN_ANCHOR, PIN_BOX, project } from "@/components/location-map";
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

  it.each([280, 330, 390, 600])("at a %i px wide map, a tap on each dot lands on its own pin's button only", (width) => {
    const scale = width / 560;
    const pins = climateDataset.locations.map((l) => {
      const { x, y } = project(l.coordinates);
      const dot = { x: x * scale, y: y * scale };
      const anchor = PIN_ANCHOR[labelSide(l.id)];
      return { id: l.id, dot, box: { left: dot.x - anchor, top: dot.y - anchor } };
    });
    const inside = (p: { x: number; y: number }, box: { left: number; top: number }) =>
      p.x >= box.left && p.x <= box.left + PIN_BOX && p.y >= box.top && p.y <= box.top + PIN_BOX;
    for (const pin of pins) {
      expect(inside(pin.dot, pin.box), pin.id).toBe(true);
      for (const other of pins) {
        if (other.id !== pin.id) expect(inside(pin.dot, other.box), `${pin.id} under ${other.id}`).toBe(false);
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
