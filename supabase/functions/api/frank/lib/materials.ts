export type MaterialTask = {
  id: string;
  trade: string;
  description: string;
  room?: string;
  quantity?: number | null;
  unit?: string;
  sourceType?: string;
};
export type MaterialRow = {
  key: string;
  trade: string;
  material: string;
  estimateQuantity: number;
  estimateUnit: string;
  adjustedQuantity: number;
  adjustedUnit: string;
  purchaseQuantity: number;
  purchaseUnit: string;
  assumption: string;
  sourceItems: number;
  stockLengths?: number[];
};

const WASTE = 1.1;
const MINOR =
  /\b(?:nails?|screws?|fasteners?|staples?|caulk(?:ing)?|sealants?|adhesives?|tapes?|shims?|clips?|anchors?|washers?|bolts?)\b/i;
const ceil = (value: number) => Math.ceil(Math.max(0, value) - 1e-7);
const safeNumber = (value?: number | null) =>
  Number.isFinite(value) ? Math.max(0, Number(value)) : 0;
const squareFeet = (quantity: number, unit: string) =>
  unit === "SY"
    ? quantity * 9
    : unit === "SQ"
      ? quantity * 100
      : unit === "SF"
        ? quantity
        : 0;
function coatCount(description: string, primer = false) {
  const match = description.match(
    /\b(one|two|three|four|1|2|3|4)\s*(?:finish\s*)?coats?\b/i,
  );
  if (match) {
    const words: { [key: string]: number } = {
      one: 1,
      two: 2,
      three: 3,
      four: 4,
    };
    return words[match[1].toLowerCase()] || Number(match[1]) || 1;
  }
  return primer ? 1 : 2;
}
const rValue = (description: string) =>
  Number(description.match(/\bR[- ]?(\d{2})\b/i)?.[1]) || 0;
const drywallSpec = (description: string) =>
  /\b5\s*\/\s*8\b|\b5\/8\b/i.test(description) ? "5/8 in." : "1/2 in.";
const materialKey = (description: string) =>
  description
    .toLowerCase()
    .replace(/\b(?:remove|replace|install|supply|and|with)\b/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 55);
const purchaseName = (description: string) =>
  description
    .replace(
      /\b(?:remove\s*(?:&|and)\s*replace|R\s*&\s*R|replace|install|supply(?:\s*&\s*install)?)\b/gi,
      "",
    )
    .replace(/^\s*[-–—:]+\s*/, "")
    .replace(/\s+/g, " ")
    .trim();
const isResetWork = (description: string) => {
  const value = description
    .toLowerCase()
    .replace(/[._-]+/g, " ")
    .replace(/\s+/g, " ");
  return (
    /\bdetach\b/.test(value) ||
    /\breset\b/.test(value) ||
    /\bd\s*[&/]\s*r\b/.test(value)
  );
};
function paintArea(description: string, quantity: number, unit: string) {
  if (unit === "SF") return quantity;
  if (unit === "SY") return quantity * 9;
  if (unit === "LF") return quantity * 0.5;
  if (unit === "GL") return quantity * 350;
  if (unit === "EA") {
    if (/\bdoor\b/i.test(description)) return quantity * 40;
    if (/\b(?:window|sill|shutter|jamb)\b/i.test(description))
      return quantity * 25;
    return quantity * 20;
  }
  return 0;
}
function paintSurfaces(description: string, room = "") {
  const value = `${description} ${room}`;
  if (
    /\b(?:trim|baseboard|casing|crown|mould|molding|door|jamb|sill|window|shutter|cabinet)\b/i.test(
      value,
    )
  )
    return [{ key: "trim-door", label: "Trim & door", share: 1 }];
  const wall = /\bwall/i.test(value),
    ceiling = /\bceiling/i.test(value);
  if (wall && ceiling)
    return [
      { key: "wall", label: "Wall", share: 0.5 },
      { key: "ceiling", label: "Ceiling", share: 0.5 },
    ];
  if (ceiling) return [{ key: "ceiling", label: "Ceiling", share: 1 }];
  return [{ key: "wall", label: "Wall", share: 1 }];
}

function stockMix(target: number, lengths: number[]) {
  const ordered = [...lengths].sort((a, b) => b - a),
    longest = ordered[0],
    middle = ordered.length === 3 ? ordered[1] : 0,
    shortest = ordered.at(-1)!;
  let best: { counts: number[]; waste: number; sticks: number } | null = null;
  const consider = (counts: number[]) => {
    const total = counts.reduce(
      (sum, count, index) => sum + count * ordered[index],
      0,
    );
    if (total < target) return;
    const candidate = {
      counts,
      waste: total - target,
      sticks: counts.reduce((sum, count) => sum + count, 0),
    };
    if (
      !best ||
      candidate.waste < best.waste ||
      (candidate.waste === best.waste && candidate.sticks < best.sticks) ||
      (candidate.waste === best.waste &&
        candidate.sticks === best.sticks &&
        candidate.counts[0] > best.counts[0])
    )
      best = candidate;
  };
  for (
    let longCount = 0;
    longCount <= Math.ceil(target / longest) + 1;
    longCount++
  ) {
    if (middle) {
      const middleLimit =
        Math.ceil(Math.max(0, target - longCount * longest) / middle) + 1;
      for (let middleCount = 0; middleCount <= middleLimit; middleCount++) {
        const remaining = Math.max(
            0,
            target - longCount * longest - middleCount * middle,
          ),
          shortCount = Math.ceil(remaining / shortest);
        consider([longCount, middleCount, shortCount]);
      }
    } else {
      const remaining = Math.max(0, target - longCount * longest),
        shortCount = Math.ceil(remaining / shortest);
      consider([longCount, shortCount]);
    }
  }
  const result = best as {
    counts: number[];
    waste: number;
    sticks: number;
  } | null;
  if (!result) return { sticks: 0, label: "" };
  const parts = result.counts
    .map((count, index) => (count ? `${count}×${ordered[index]}'` : ""))
    .filter(Boolean);
  return { sticks: result.sticks, label: parts.join(" + ") };
}

export function buildMaterialTakeoff(tasks: MaterialTask[]): MaterialRow[] {
  const rows = new Map<string, MaterialRow>();
  const add = (row: Omit<MaterialRow, "sourceItems">) => {
    const current = rows.get(row.key);
    if (current) {
      current.estimateQuantity += row.estimateQuantity;
      current.adjustedQuantity += row.adjustedQuantity;
      current.purchaseQuantity += row.purchaseQuantity;
      current.sourceItems += 1;
    } else rows.set(row.key, { ...row, sourceItems: 1 });
  };
  for (const task of tasks) {
    if (task.sourceType === "Custom") continue;
    const description = (task.description || "").trim(),
      quantity = safeNumber(task.quantity),
      unit = (task.unit || "").toUpperCase();
    if (!description || !quantity || MINOR.test(description)) continue;
    if (isResetWork(description)) continue;
    const removal = /\b(?:remove|tear out|demolish|dispose)\b/i.test(
        description,
      ),
      replacement =
        /\breplace\b|\bR\s*&\s*R\b|\bremove\s*(?:&|and)\s*replace\b/i.test(
          description,
        );
    if (removal && !replacement) continue;
    const area = squareFeet(quantity, unit),
      paintRelated =
        /\b(?:paint|painting|finish coat|prime|primer|seal|stain)\b/i.test(
          description,
        );
    if (paintRelated) {
      const coverage = paintArea(description, quantity, unit),
        hasPrimer = /\b(?:prime|primer|seal)\b/i.test(description),
        hasFinish = /\b(?:paint|painting|finish coat|stain)\b/i.test(
          description,
        );
      if (coverage) {
        for (const surface of paintSurfaces(description, task.room)) {
          const surfaceArea = coverage * surface.share,
            adjusted = surfaceArea * WASTE;
          if (hasFinish) {
            const coats = coatCount(description, false);
            add({
              key: `paint-${surface.key}`,
              trade: "Painting",
              material: `${surface.label} paint`,
              estimateQuantity: surfaceArea,
              estimateUnit: "SF",
              adjustedQuantity: adjusted,
              adjustedUnit: "SF",
              purchaseQuantity: (adjusted * coats) / 350,
              purchaseUnit: "gallons",
              assumption: `${coats} coat${coats === 1 ? "" : "s"} · 350 SF/gallon · 10% waste`,
            });
          }
          if (hasPrimer) {
            const coats = coatCount(description, true);
            add({
              key: `primer-${surface.key}`,
              trade: "Painting",
              material: `${surface.label} primer`,
              estimateQuantity: surfaceArea,
              estimateUnit: "SF",
              adjustedQuantity: adjusted,
              adjustedUnit: "SF",
              purchaseQuantity: (adjusted * coats) / 350,
              purchaseUnit: "gallons",
              assumption: `${coats} coat${coats === 1 ? "" : "s"} · 350 SF/gallon · 10% waste`,
            });
          }
        }
      }
      continue;
    }
    if (/\b(?:drywall|gypsum|sheetrock)\b/i.test(description) && area) {
      const spec = drywallSpec(description),
        adjusted = area * WASTE;
      add({
        key: `drywall-${spec}`,
        trade: "Drywall",
        material: `${spec} drywall`,
        estimateQuantity: area,
        estimateUnit: "SF",
        adjustedQuantity: adjusted,
        adjustedUnit: "SF",
        purchaseQuantity: adjusted / 32,
        purchaseUnit: "4×8 sheets",
        assumption: "32 SF/sheet · 10% waste",
      });
      continue;
    }
    if (/\binsulat/i.test(description) && area) {
      const r = rValue(description),
        blown = /\b(?:blown|blow-in|loose fill|cellulose|atticat)\b/i.test(
          description,
        );
      let coverage = 106.56,
        purchaseUnit = "bags",
        packaging = "R-13/R-15 batt bag";
      if (blown) {
        coverage = /cellulose/i.test(description)
          ? 48.8
          : r >= 49
            ? 39.5
            : r >= 30
              ? 68.5
              : 110.7;
        packaging = /cellulose/i.test(description)
          ? "25 lb cellulose bag"
          : "blown fiberglass bag";
      } else if (r >= 30) {
        coverage = 31.25;
        purchaseUnit = "rolls";
        packaging = "15 in. × 25 ft. roll";
      } else if (r >= 19) {
        coverage = 87.18;
        packaging = "R-19 batt bag";
      }
      const adjusted = area * WASTE;
      add({
        key: `insulation-${r || "general"}-${blown ? "blown" : "batt"}`,
        trade: "Insulation",
        material: `${r ? `R-${r} ` : ""}${blown ? "blown-in" : "batt/roll"} insulation`,
        estimateQuantity: area,
        estimateUnit: "SF",
        adjustedQuantity: adjusted,
        adjustedUnit: "SF",
        purchaseQuantity: adjusted / coverage,
        purchaseUnit,
        assumption: `${packaging} · ${coverage} SF/package · 10% waste`,
      });
      continue;
    }
    if (/\b(?:plywood|osb|sheathing)\b/i.test(description) && area) {
      const adjusted = area * WASTE;
      add({
        key: "sheet-goods",
        trade: task.trade || "Framing",
        material: "4×8 sheet goods / sheathing",
        estimateQuantity: area,
        estimateUnit: "SF",
        adjustedQuantity: adjusted,
        adjustedUnit: "SF",
        purchaseQuantity: adjusted / 32,
        purchaseUnit: "4×8 sheets",
        assumption: "32 SF/sheet · 10% waste",
      });
      continue;
    }
    if (/\b(?:shingle|roofing)\b/i.test(description) && area) {
      const adjusted = area * WASTE;
      add({
        key: "roofing-shingles",
        trade: "Roofing",
        material: "Roofing shingles",
        estimateQuantity: area,
        estimateUnit: "SF",
        adjustedQuantity: adjusted,
        adjustedUnit: "SF",
        purchaseQuantity: (adjusted / 100) * 3,
        purchaseUnit: "bundles",
        assumption: "3 bundles/roofing square · 10% waste",
      });
      continue;
    }
    if (
      /\b(?:tile|carpet|flooring|hardwood|laminate|vinyl plank|lvp)\b/i.test(
        description,
      ) &&
      area
    ) {
      const kind = /tile/i.test(description)
          ? "Tile"
          : /carpet/i.test(description)
            ? "Carpet"
            : /hardwood/i.test(description)
              ? "Hardwood flooring"
              : /laminate/i.test(description)
                ? "Laminate flooring"
                : /vinyl|lvp/i.test(description)
                  ? "Vinyl plank flooring"
                  : "Flooring",
        adjusted = area * WASTE;
      add({
        key: `floor-${kind}`,
        trade: task.trade || "Flooring",
        material: kind,
        estimateQuantity: area,
        estimateUnit: "SF",
        adjustedQuantity: adjusted,
        adjustedUnit: "SF",
        purchaseQuantity: adjusted,
        purchaseUnit: "SF",
        assumption: "Purchase coverage · 10% cut/waste",
      });
      continue;
    }
    if (
      /\b(?:baseboard|base mould|base molding)\b/i.test(description) &&
      unit === "LF"
    ) {
      const adjusted = quantity * WASTE;
      add({
        key: "baseboard",
        trade: "Trim",
        material: "Baseboard",
        estimateQuantity: quantity,
        estimateUnit: "LF",
        adjustedQuantity: adjusted,
        adjustedUnit: "LF",
        purchaseQuantity: adjusted,
        purchaseUnit: "sticks",
        assumption: "Optimized from 8', 12', and 16' stock · 10% waste",
        stockLengths: [8, 12, 16],
      });
      continue;
    }
    if (/\b(?:door casing|casing)\b/i.test(description) && unit === "LF") {
      const adjusted = quantity * WASTE;
      add({
        key: "door-casing",
        trade: "Trim",
        material: "Door casing",
        estimateQuantity: quantity,
        estimateUnit: "LF",
        adjustedQuantity: adjusted,
        adjustedUnit: "LF",
        purchaseQuantity: adjusted,
        purchaseUnit: "sticks",
        assumption: "Optimized from 8' and 10' stock · 10% waste",
        stockLengths: [8, 10],
      });
      continue;
    }
    if (
      /\b(?:trim|crown mould|crown molding)\b/i.test(description) &&
      unit === "LF"
    ) {
      const adjusted = quantity * WASTE;
      add({
        key: `trim-${materialKey(description)}`,
        trade: "Trim",
        material: description,
        estimateQuantity: quantity,
        estimateUnit: "LF",
        adjustedQuantity: adjusted,
        adjustedUnit: "LF",
        purchaseQuantity: adjusted,
        purchaseUnit: "LF",
        assumption: "Linear footage · 10% cut/waste",
      });
      continue;
    }
    const major =
      /\b(?:door|window|cabinet|countertop|vanity|toilet|sink|faucet|tub|shower|water heater|light fixture|chandelier|ceiling fan|appliance|dishwasher|range|refrigerator|microwave|lumber|stud)\b/i.test(
        description,
      );
    if (major && ["EA", "LF", "SF", "SY"].includes(unit)) {
      const areaQuantity = squareFeet(quantity, unit),
        adjusted = areaQuantity
          ? areaQuantity * WASTE
          : unit === "LF"
            ? quantity * WASTE
            : ceil(quantity),
        material = purchaseName(description) || description;
      add({
        key: `major-${materialKey(material)}`,
        trade: task.trade || "General",
        material,
        estimateQuantity: quantity,
        estimateUnit: unit,
        adjustedQuantity: adjusted,
        adjustedUnit: areaQuantity ? "SF" : unit,
        purchaseQuantity: adjusted,
        purchaseUnit: areaQuantity ? "SF" : unit,
        assumption:
          areaQuantity || unit === "LF"
            ? "10% cut/waste"
            : "Whole-unit purchase quantity",
      });
    }
  }
  return [...rows.values()]
    .map((row) => {
      const result = {
        ...row,
        estimateQuantity: Math.round(row.estimateQuantity * 100) / 100,
        adjustedQuantity: ceil(row.adjustedQuantity),
        purchaseQuantity: ceil(row.purchaseQuantity),
      };
      if (row.stockLengths) {
        const mix = stockMix(result.adjustedQuantity, row.stockLengths);
        result.purchaseQuantity = mix.sticks;
        result.purchaseUnit = `sticks (${mix.label})`;
      }
      return result;
    })
    .sort(
      (a, b) =>
        a.trade.localeCompare(b.trade) || a.material.localeCompare(b.material),
    );
}

export const materialQuantityLabel = (value: number, unit: string) =>
  `${value.toLocaleString("en-US", { maximumFractionDigits: 2 })} ${unit}`;
