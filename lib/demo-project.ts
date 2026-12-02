import type { ProjectInput } from "@/lib/types";

/** Prefilled demonstration project (fictional). Restored by the reset button. */
export const DEMO_PROJECT: ProjectInput = {
  projectName: "Demonstration: District Health Clinic",
  location: "shah-alam",
  buildingType: "healthcare-facility",
  designLifespan: 50,
  horizon: "2050",
  characteristics: {
    floorElevation: "at",
    drainageAdequacy: "typical",
    roofWindResistance: "typical",
    thermalEnvelope: "below-typical",
    moistureResistance: "typical",
  },
};
