"use client";

/**
 * Pick the project location on a map (ticket 17, mockups 23–24).
 *
 * A simplified outline of Peninsular Malaysia drawn in the page (SVG): no map
 * service, no API key, works offline. One pin per location in the dataset,
 * placed from the dataset's coordinates (reference data). Pins are real
 * buttons, so they work with a keyboard and a screen reader; the Location list
 * next to the map does the same thing.
 *
 * Tapping anywhere other than a pin clears the location and says there is no
 * data there. A nearby location's values are never borrowed, and nothing is
 * looked up on a server.
 */
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { useState, type MouseEvent } from "react";
import type { LocationId } from "@/lib/types";
import { cn } from "@/lib/utils";

/** The drawing's size, in SVG units. */
const WIDTH = 560;
const HEIGHT = 640;

/**
 * Longitude and latitude to drawing units: a plain linear projection, close
 * enough for picking one of five towns (Peninsular Malaysia is near the
 * equator). Fitted to the outline below.
 */
export function project({ latitude, longitude }: { latitude: number; longitude: number }): { x: number; y: number } {
  return { x: (longitude - 99.5946) * 110.35, y: (6.9926 - latitude) * 110.3 };
}

const OUTLINE =
  "58.3,61.6 84.7,110.0 83.6,154.0 93.5,220.0 112.2,297.0 137.5,346.5 184.8,440.0 247.5,500.5 313.5,550.0 374.0,588.5 423.5,618.2 478.5,620.4 514.8,613.8 506.0,566.5 478.5,500.5 423.5,445.5 418.0,379.5 423.5,308.0 409.2,247.5 368.5,176.0 324.5,121.0 275.0,84.7 236.5,132.0 165.0,143.0 126.5,77.0 82.5,52.8";

/** Where a pin's name sits, so close pins (Shah Alam, Putrajaya) don't overlap. */
const LABEL_SIDE: Partial<Record<LocationId, "above-left" | "left" | "below">> = {
  "shah-alam": "above-left",
  putrajaya: "below",
  "johor-bahru": "left",
};

/**
 * Each pin is a 44 px button. Where two pins are close (Shah Alam and
 * Putrajaya are about 14 px apart on a phone), each button's box extends away
 * from the other, so a tap on either dot always lands on its own button. The
 * anchor is where the dot sits inside the box, in px.
 */
export const PIN_BOX = 44;
export const PIN_ANCHOR: Record<"above-left" | "left" | "below" | "right", number> = {
  "above-left": 36,
  below: 8,
  left: 22,
  right: 22,
};

export function labelSide(id: LocationId): keyof typeof PIN_ANCHOR {
  return LABEL_SIDE[id] ?? "right";
}

export interface MapLocation {
  id: LocationId;
  name: string;
  state: string;
  coordinates: { latitude: number; longitude: number };
}

interface LocationMapProps {
  locations: MapLocation[];
  /** The form's current location id ("" when none). */
  value: string;
  onChange: (location: LocationId | "") => void;
  onDone: () => void;
}

export function LocationMap({ locations, value, onChange, onDone }: LocationMapProps) {
  /** The last thing tapped on the map: a pin, or a point with no data. */
  const [tapped, setTapped] = useState<{ kind: "pin"; id: string } | { kind: "outside"; x: number; y: number } | null>(
    null,
  );
  // A change from the list or Reset (not from the map) clears the map's own message.
  const [seenValue, setSeenValue] = useState(value);
  if (value !== seenValue) {
    setSeenValue(value);
    const fromMap = tapped !== null && (tapped.kind === "pin" ? tapped.id === value : value === "");
    if (!fromMap) setTapped(null);
  }
  const selected = locations.find((l) => l.id === value);
  // The "no data" state lasts until a location is chosen again, on the map or in the list.
  const outside = tapped?.kind === "outside" && value === "" ? tapped : null;
  const confirmed = tapped?.kind === "pin" && selected && tapped.id === selected.id ? selected : null;

  const tapMap = (e: MouseEvent<HTMLDivElement>) => {
    if ((e.target as Element).closest("button")) return;
    const box = e.currentTarget.getBoundingClientRect();
    setTapped({
      kind: "outside",
      x: ((e.clientX - box.left) / box.width) * WIDTH,
      y: ((e.clientY - box.top) / box.height) * HEIGHT,
    });
    onChange("");
  };

  return (
    <div className="grid gap-3 rounded-md border bg-white p-3">
      {/* Clicking the drawing itself is a pointer extra; keyboard users have the pins and the list. */}
      <div
        className="relative w-full cursor-crosshair select-none"
        style={{ aspectRatio: `${WIDTH} / ${HEIGHT}` }}
        onClick={tapMap}
      >
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          className="absolute inset-0 size-full rounded-md bg-[#E8F1F7]"
          role="img"
          aria-label={`Simplified map of Peninsular Malaysia with the ${locations.length} supported locations: ${locations
            .map((l) => l.name)
            .join(", ")}.`}
        >
          <polygon points={OUTLINE} fill="#F7F4EC" stroke="#9AA6B5" strokeWidth="1.5" strokeLinejoin="round" />
          <ellipse cx="73.7" cy="173.8" rx="7" ry="9" fill="#F7F4EC" stroke="#9AA6B5" strokeWidth="1.5" />
          <g fontSize="20" fill="#4A5565" aria-hidden="true">
            <text x="300" y="34">
              THAILAND
            </text>
            <text x={WIDTH - 12} y="250" fontStyle="italic" textAnchor="end">
              South China Sea
            </text>
            <text x="12" y="560" fontStyle="italic">
              Strait of
            </text>
            <text x="12" y="584" fontStyle="italic">
              Malacca
            </text>
            <text x="12" y={HEIGHT - 12} fontSize="16">
              Simplified outline, for picking a location only
            </text>
          </g>
          {outside && (
            <g aria-hidden="true" transform={`translate(${outside.x} ${outside.y})`}>
              <path
                d="M0,-26 c-9,0 -14,7 -14,13 c0,9 14,22 14,22 c0,0 14,-13 14,-22 c0,-6 -5,-13 -14,-13z"
                transform="translate(0 4)"
                fill="#B42318"
                stroke="#fff"
                strokeWidth="2"
              />
              <circle cy="-9" r="4.5" fill="#fff" />
            </g>
          )}
        </svg>

        <ul aria-label="Locations on the map">
          {locations.map((l) => {
            const { x, y } = project(l.coordinates);
            const isSelected = l.id === value;
            const side = labelSide(l.id);
            const anchor = PIN_ANCHOR[side];
            return (
              <li key={l.id}>
                <button
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => {
                    setTapped({ kind: "pin", id: l.id });
                    onChange(l.id);
                  }}
                  className="group absolute size-11 rounded-md focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-teal"
                  style={{
                    left: `calc(${(x / WIDTH) * 100}% - ${anchor}px)`,
                    top: `calc(${(y / HEIGHT) * 100}% - ${anchor}px)`,
                    zIndex: isSelected ? 2 : 1,
                  }}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "absolute flex -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-[3px] border-white shadow",
                      isSelected ? "size-5 bg-teal" : "size-4 bg-navy group-hover:bg-teal",
                    )}
                    style={{ left: anchor, top: anchor }}
                  >
                    {isSelected && <span className="size-1.5 rounded-full bg-white" />}
                  </span>
                  {/* The name is part of the button, so tapping it picks the pin too. */}
                  <span
                    className={cn(
                      "absolute whitespace-nowrap px-0.5 py-1 text-[13px] text-navy [text-shadow:0_0_3px_#fff,0_0_3px_#fff,0_0_3px_#fff] sm:text-[15px]",
                      isSelected ? "font-bold" : "font-semibold",
                      side === "above-left" && "-translate-x-full -translate-y-full",
                      side === "left" && "-translate-x-full -translate-y-1/2",
                      side === "right" && "-translate-y-1/2",
                    )}
                    style={{
                      left: side === "right" ? anchor + 10 : side === "below" ? anchor + 4 : anchor - 6,
                      top: side === "below" ? anchor + 4 : side === "above-left" ? anchor - 2 : anchor,
                    }}
                  >
                    {l.name}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      {/* Live regions stay in the page and only their content changes, so screen readers announce it. */}
      <div role="alert">
        {outside && (
          <div className="flex gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <div>
              <strong className="block">No data for this location</strong>
              ClimateShield has synthetic data for {locations.length} locations only:{" "}
              {locations.map((l) => l.name).join(", ")}. Pick one of the pins, or choose from the list. No scores are
              shown until a supported location is chosen.
            </div>
          </div>
        )}
      </div>
      <div role="status">
        {confirmed && (
          <div className="flex gap-2 rounded-md border border-teal/40 bg-teal/5 p-3 text-sm text-teal-950">
            <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <div>
              <strong className="block">
                {confirmed.name}, {confirmed.state}
              </strong>
              Scores now use {confirmed.name}&apos;s synthetic climate and exposure values.
            </div>
          </div>
        )}
      </div>
      <button
        type="button"
        onClick={onDone}
        className="inline-flex min-h-11 items-center justify-center rounded-md bg-teal px-4 text-sm font-semibold text-white"
      >
        {selected ? "Use this location" : "Close the map"}
      </button>
    </div>
  );
}
