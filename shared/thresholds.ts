/**
 * Screening thresholds used by the deterministic rules engine.
 * These are product heuristics grounded in public guidance — not medical advice.
 *
 * Sources (verified Dec 29, 2026):
 * - FDA Daily Values (added sugars 50 g, sodium 2,300 mg, carbs 275 g, fiber 28 g,
 *   protein 50 g, fat 78 g, saturated fat 20 g; 5% DV low / 20% DV high per serving):
 *   https://www.fda.gov/food/nutrition-facts-label/daily-value-nutrition-and-supplement-facts-labels
 * - NIDDK lactose intolerance (~12 g lactose tolerated by many people, ~1 cup milk):
 *   https://www.niddk.nih.gov/health-information/digestive-diseases/lactose-intolerance/eating-diet-nutrition
 * - ADA carb counting (15 g carbohydrate = 1 carb choice; no single per-meal target):
 *   https://diabetes.org/food-nutrition/understanding-carbs/carb-counting-and-diabetes
 * - USDA FNS Thrifty Food Plan Oct 2026 ($236.50/week family of 4) and SNAP averages:
 *   https://fns-prod.azureedge.us/sites/default/files/resource-files/CostofFoodOct2026Thrifty.pdf
 *   https://fns-prod.azureedge.us/sites/default/files/resource-files/snap-4fymonthly-5.pdf
 */
export const THRESHOLDS = {
  sodiumDvMg: 2300,
  highSodiumPctDv: 20,
  addedSugarsDvG: 50,
  highAddedSugarsPctDv: 20,
  carbChoiceG: 15,
  highCarbChoices: 3,
  lactoseToleratedG: 12,
  lactoseNegligibleG: 1,
  lowConfidence: 0.7,
  requireConfirmConfidence: 0.5,
  dvs: {
    fatG: 78,
    saturatedFatG: 20,
    carbsG: 275,
    fiberG: 28,
    proteinG: 50,
    sodiumMg: 2300,
    addedSugarsG: 50,
  },
  budgetPresetsUsd: {
    snapPersonWeekly: 44,
    snapHouseholdWeekly: 82,
    thriftyFamily4Weekly: 237,
  },
} as const

/** 20% DV of 2,300 mg = 460 mg sodium per serving (FDA "high" threshold). */
export const HIGH_SODIUM_MG =
  (THRESHOLDS.sodiumDvMg * THRESHOLDS.highSodiumPctDv) / 100

/** 20% DV of 50 g = 10 g added sugars per serving (FDA "high" threshold). */
export const HIGH_ADDED_SUGARS_G =
  (THRESHOLDS.addedSugarsDvG * THRESHOLDS.highAddedSugarsPctDv) / 100

/** 3 carb choices × 15 g = 45 g carbs per serving (labeled heuristic). */
export const HIGH_CARBS_G = THRESHOLDS.carbChoiceG * THRESHOLDS.highCarbChoices

export const EPSILON = 1e-9
