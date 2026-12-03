"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { BUNDLED_REFERENCE_DATA, createLabels, parseReferenceData, type ReferenceData, type ReferenceLabels } from "@/lib/reference-data";

/**
 * Where the data on screen comes from:
 * - `bundled`: the copy built into the page, while the live data loads;
 * - `live`: the live dataset version from `GET /api/v1/reference-data`;
 * - `offline`: the request failed, so the bundled copy stays in use.
 */
export type ReferenceDataStatus = "bundled" | "live" | "offline";

export interface ReferenceDataContextValue extends ReferenceLabels {
  data: ReferenceData;
  status: ReferenceDataStatus;
}

const REFERENCE_DATA_URL = "/api/v1/reference-data";
/** Long enough for a database cold start; after this the bundled copy stays in use. */
export const REFERENCE_DATA_TIMEOUT_MS = 10_000;

function contextValue(data: ReferenceData, status: ReferenceDataStatus): ReferenceDataContextValue {
  return { data, status, ...createLabels(data) };
}

const ReferenceDataContext = createContext<ReferenceDataContextValue>(contextValue(BUNDLED_REFERENCE_DATA, "bundled"));

/**
 * Loads the live reference data once on page load. The first render (and the
 * prerendered HTML) uses the bundled copy, so the page works offline and
 * renders the same before and after the request.
 *
 * With `version`, loads that dataset version instead of the live one (a saved
 * project shown with the data it was assessed with).
 */
export function ReferenceDataProvider({ children, version }: { children: ReactNode; version?: string }) {
  const [state, setState] = useState<{ data: ReferenceData; status: ReferenceDataStatus }>({
    data: BUNDLED_REFERENCE_DATA,
    status: "bundled",
  });

  useEffect(() => {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, REFERENCE_DATA_TIMEOUT_MS);
    (async () => {
      try {
        const url = version ? `${REFERENCE_DATA_URL}?version=${encodeURIComponent(version)}` : REFERENCE_DATA_URL;
        const res = await fetch(url, { signal: controller.signal, headers: { accept: "application/json" } });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const body: unknown = await res.json();
        const data = parseReferenceData((body as { data?: unknown } | null)?.data);
        setState({ data, status: "live" });
      } catch (error) {
        if (controller.signal.aborted && !timedOut) return; // unmounted
        const reason = timedOut ? `no answer within ${REFERENCE_DATA_TIMEOUT_MS} ms` : error instanceof Error ? error.message : String(error);
        console.warn("[reference-data] using the bundled copy:", reason);
        setState((s) => ({ ...s, status: "offline" }));
      } finally {
        clearTimeout(timer);
      }
    })();
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [version]);

  const value = useMemo(() => contextValue(state.data, state.status), [state]);
  return <ReferenceDataContext.Provider value={value}>{children}</ReferenceDataContext.Provider>;
}

/** The reference data in use, its status and label helpers. */
export function useReferenceData(): ReferenceDataContextValue {
  return useContext(ReferenceDataContext);
}
