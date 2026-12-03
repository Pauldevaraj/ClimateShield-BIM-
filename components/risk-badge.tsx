import { useReferenceData } from "@/components/reference-data-provider";
import type { RiskBand } from "@/lib/types";
import { cn } from "@/lib/utils";

const BAND_LEVEL: Record<RiskBand, number> = { low: 1, moderate: 2, high: 3, "very-high": 4 };

const BAND_CLASS: Record<RiskBand, string> = {
  low: "border-risk-low text-risk-low",
  moderate: "border-risk-moderate text-risk-moderate",
  high: "border-risk-high text-risk-high",
  "very-high": "border-risk-very-high text-risk-very-high",
};

export const BAND_FILL: Record<RiskBand, string> = {
  low: "var(--risk-low)",
  moderate: "var(--risk-moderate)",
  high: "var(--risk-high)",
  "very-high": "var(--risk-very-high)",
};

/**
 * Risk band indicator that does not rely on colour alone:
 * it always shows the text label and a 1–4 level marker.
 */
export function RiskBadge({
  band,
  className,
  label,
}: {
  band: RiskBand | null;
  className?: string;
  /** Optional text shown instead of the band name, e.g. "Flooding 64"; the band is still announced. */
  label?: string;
}) {
  const { bandLabel } = useReferenceData();
  if (band === null) {
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full border border-dashed border-risk-unavailable px-2.5 py-0.5 text-xs font-semibold text-risk-unavailable",
          className,
        )}
      >
        <span aria-hidden="true">—</span> Unavailable
      </span>
    );
  }
  const level = BAND_LEVEL[band];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border bg-white px-2.5 py-0.5 text-xs font-semibold",
        BAND_CLASS[band],
        className,
      )}
    >
      <span aria-hidden="true" className="flex items-end gap-0.5">
        {[1, 2, 3, 4].map((i) => (
          <span
            key={i}
            className={cn("w-1 rounded-sm", i <= level ? "bg-current" : "bg-current opacity-20")}
            style={{ height: `${4 + i * 2}px` }}
          />
        ))}
      </span>
      {label ?? bandLabel(band)}
      <span className="sr-only">
        {label ? `, ${bandLabel(band)}` : ""} risk band (level {level} of 4)
      </span>
    </span>
  );
}
