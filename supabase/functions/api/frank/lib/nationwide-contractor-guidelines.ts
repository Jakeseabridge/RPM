import guidelinePages from "../data/nationwide-contractor-guidelines.json" with { type: "json" };

export type NationwideGuidelinePage = {
  documentId: string;
  program: string;
  title: string;
  revision: string;
  page: number;
  text: string;
};

export type NationwideGuidelineMatch = NationwideGuidelinePage & {
  score: number;
  citation: string;
};

const pages = guidelinePages as NationwideGuidelinePage[];

const STOP_WORDS = new Set([
  "a",
  "about",
  "all",
  "an",
  "and",
  "are",
  "at",
  "be",
  "can",
  "do",
  "does",
  "for",
  "from",
  "guideline",
  "guidelines",
  "how",
  "i",
  "in",
  "insurance",
  "is",
  "it",
  "me",
  "my",
  "nationwide",
  "of",
  "on",
  "or",
  "the",
  "this",
  "to",
  "use",
  "what",
  "when",
  "which",
  "with",
]);

const PROGRAM_PATTERNS: Array<{ id: string; pattern: RegExp }> = [
  {
    id: "roofing-exterior",
    pattern:
      /\b(?:roof|roofing|shingle|siding|gutter|exterior|flashing|underlayment|drip edge|ridge cap)\b/i,
  },
  {
    id: "mitigation",
    pattern:
      /\b(?:water mitigation|mitigation|drying|dry out|air mover|dehumidifier|moisture|extraction|antimicrobial|category [123]|wtr)\b/i,
  },
  {
    id: "contents",
    pattern:
      /\b(?:contents|pack out|pack-out|pack back|pack-back|inventory|box(?:es)?|content cleaning|storage)\b/i,
  },
  {
    id: "emergency",
    pattern:
      /\b(?:board up|board-up|tree removal|emergency board|tarping|temporary roof cover)\b/i,
  },
  {
    id: "textile",
    pattern:
      /\b(?:dry cleaning|textile|laundry|garment|clothing|soft goods)\b/i,
  },
  {
    id: "arp",
    pattern: /\b(?:adjuster referral|arp)\b/i,
  },
  {
    id: "mrp",
    pattern:
      /\b(?:managed repair|mrp|reconstruction|structural repair|general repair)\b/i,
  },
];

const QUERY_EXPANSIONS: Array<[RegExp, string[]]> = [
  [/\b(?:o\s*&\s*p|overhead(?: and| &) profit)\b/i, ["overhead", "profit", "general contractor"]],
  [/\b(?:supplement|supplemental)\b/i, ["supplemental estimate", "hidden", "approved", "bold"]],
  [/\b(?:sub bid|subcontractor bid|vendor bid|quote)\b/i, ["subcontractor", "biditm", "letterhead", "itemized"]],
  [/\b(?:start|begin|approval|preapproval|authorization)\b/i, ["begin work", "agreed", "work authorization", "prior authorization"]],
  [/\b(?:labor minimum|minimum charge)\b/i, ["labor minimum", "overlap", "restoration service remodel"]],
  [/\b(?:paint|painting|primer|baseboard|trim|casing)\b/i, ["painting", "baseboard", "casing", "trim", "line item"]],
  [/\b(?:drywall|sheetrock|gypsum)\b/i, ["drywall", "plaster", "wall area", "line item"]],
  [/\b(?:photo|documentation|support)\b/i, ["photos", "supporting documentation", "labeled"]],
  [/\b(?:response|revised estimate|change request|how long|deadline)\b/i, ["revised estimate", "12 hrs", "change request"]],
  [/\b(?:xactimate|line item|selector|code)\b/i, ["xactimate", "line item", "selector code", "pricing database"]],
  [/\b(?:waste|rounding|bundle)\b/i, ["waste", "rounding", "bundle", "actual quantities"]],
  [/\b(?:tax|sales tax)\b/i, ["sales tax", "tax exempt", "tax rate"]],
  [/\b(?:travel|fuel surcharge)\b/i, ["travel charges", "fuel surcharges", "line item note"]],
];

function normalize(value: string) {
  return value
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function stem(value: string) {
  if (value.length > 5 && value.endsWith("ing")) return value.slice(0, -3);
  if (value.length > 4 && value.endsWith("ed")) return value.slice(0, -2);
  if (value.length > 4 && value.endsWith("es")) return value.slice(0, -2);
  if (value.length > 3 && value.endsWith("s")) return value.slice(0, -1);
  return value;
}

function queryTerms(question: string) {
  const terms = normalize(question)
    .split(" ")
    .filter((term) => term.length > 2 && !STOP_WORDS.has(term));
  for (const [pattern, additions] of QUERY_EXPANSIONS) {
    if (pattern.test(question)) terms.push(...additions.flatMap((item) => normalize(item).split(" ")));
  }
  return [...new Set(terms.map(stem).filter((term) => term.length > 2))];
}

function requestedPrograms(question: string) {
  return PROGRAM_PATTERNS.filter(({ pattern }) => pattern.test(question)).map(
    ({ id }) => id,
  );
}

export function isNationwideContractorGuidelineQuestion(question: string) {
  return (
    /\bnationwide\b/i.test(question) &&
    /\b(?:allow|approval|approve|bids?|codes?|contractor|documents?|estimates?|estimating|guidelines?|instructions?|labor|line items?|minimum|o\s*&\s*p|overhead|paint(?:ing)?|photos?|price|profit|program|require|rules?|scope|start|begin|supplements?|tax|waste|xactimate|roof(?:ing)?|mitigation|contents|board up|tree removal|dry cleaning|drywall|baseboards?|trim)\b/i.test(
      question,
    )
  );
}

export function retrieveNationwideGuidelines(
  question: string,
  limit = 6,
): NationwideGuidelineMatch[] {
  if (!isNationwideContractorGuidelineQuestion(question)) return [];
  const terms = queryTerms(question);
  const programs = requestedPrograms(question);
  const questionText = normalize(question);
  const genericRepairQuestion =
    programs.length === 0 &&
    /\b(?:estimate|line item|xactimate|repair|paint|drywall|baseboard|trim|floor|cabinet|framing)\b/i.test(
      question,
    );

  return pages
    .map((page) => {
      const text = normalize(page.text);
      const textTerms = new Set(text.split(" ").map(stem));
      let score = terms.reduce(
        (sum, term) => sum + (textTerms.has(term) ? 5 : text.includes(term) ? 2 : 0),
        0,
      );
      for (const [, additions] of QUERY_EXPANSIONS) {
        for (const phrase of additions) {
          if (questionText.includes(normalize(phrase)) && text.includes(normalize(phrase))) score += 9;
        }
      }
      if (programs.includes(page.documentId)) score += 45;
      if (programs.length && !programs.includes(page.documentId)) score -= 20;
      if (genericRepairQuestion && page.documentId === "mrp") score += 14;
      if (/\b(?:begin|start|approval|authorization)\b/i.test(question) && page.page === 1)
        score += 12;
      if (/\b(?:supplement|supplemental)\b/i.test(question) && /Supplements/i.test(page.text))
        score += 20;
      if (/\b(?:o\s*&\s*p|overhead|profit)\b/i.test(question) && /Overhead\s*(?:&|and)\s*Profit/i.test(page.text))
        score += 20;
      if (/\b(?:line item|xactimate|price|estimate)\b/i.test(question) && /Estimate (?:Expectations|Review Specifications)|Xactimate/i.test(page.text))
        score += 10;
      return {
        ...page,
        score,
        citation: `${page.title} (rev. ${page.revision}), p. ${page.page}`,
      };
    })
    .filter((page) => page.score > 0)
    .sort((a, b) => b.score - a.score || a.page - b.page)
    .filter((page, index, matches) => {
      const first = matches.findIndex(
        (candidate) =>
          candidate.documentId === page.documentId && candidate.page === page.page,
      );
      return first === index;
    })
    .slice(0, Math.max(1, Math.min(limit, 8)));
}

export function nationwideGuidelineFallback(
  question: string,
  matches = retrieveNationwideGuidelines(question),
) {
  if (!matches.length) return null;
  const citations = (sources: NationwideGuidelineMatch[]) =>
    sources
      .filter(
        (source, index, values) =>
          values.findIndex(
            (candidate) =>
              candidate.documentId === source.documentId &&
              candidate.page === source.page,
          ) === index,
      )
      .slice(0, 3)
      .map((source) => `• ${source.citation}`)
      .join("\n");
  const finish = (
    answer: string,
    sourcePages: NationwideGuidelineMatch[] = matches,
  ) =>
    `${answer}\n\nSource\n${citations(sourcePages)}\n\nThis answer applies to the named Nationwide program. The written assignment, policy, state law, and handling adjuster's direction control the claim.`;
  const source = (documentId: string, page: number) =>
    pages.find(
      (pageRecord) =>
        pageRecord.documentId === documentId && pageRecord.page === page,
    );
  const matchSource = (documentId: string, page: number) => {
    const exact = matches.find(
      (match) => match.documentId === documentId && match.page === page,
    );
    const pageRecord = source(documentId, page);
    return exact || (pageRecord
      ? {
          ...pageRecord,
          score: 0,
          citation: `${pageRecord.title} (rev. ${pageRecord.revision}), p. ${pageRecord.page}`,
        }
      : null);
  };
  const selectedPrograms = requestedPrograms(question);
  const primaryProgram = selectedPrograms[0] || matches[0].documentId;

  if (
    /\b(?:paint(?:ing)?|prime|primer|seal)\b/i.test(question) &&
    /\b(?:baseboards?|base boards?|trim|casings?|crown|mouldings?|moldings?)\b/i.test(
      question,
    )
  ) {
    const page15 = matchSource("mrp", 15);
    return finish(
      "Direct answer — Nationwide Managed Repair Program:\n" +
        "• For baseboard or other trim that needs both sealer/primer and paint, use one combined seal-and-paint line item when one is available—not separate sealer and paint lines. The manual specifically gives PNT B1SP for baseboard, PNT C1SP for casing, and PNT CWN1SP for crown molding as examples.\n" +
        "• Nationwide says one finish coat is typically sufficient when repainting the same color. Where repair or staining requires it, use the appropriate sealer/primer followed by paint; color changes requested by the insured do not justify multiple coats.\n" +
        "• Treat baseboard as oversized only at 4½ inches or larger. Common 4¼-inch baseboard does not qualify for the oversized charge.\n" +
        "• MDF trim is typically pre-primed, so an additional seal/prime charge is generally unnecessary.\n" +
        "• Do not separately charge to drop ordinary fixtures or cover plates for painting because that preparation is included in the painting line item. An unusually large fixture may support detach/reset when documented in a line-item note.",
      page15 ? [page15] : matches,
    );
  }

  if (/\b(?:o\s*&\s*p|overhead(?: and| &) profit|overhead|profit)\b/i.test(question)) {
    if (primaryProgram === "mitigation") {
      const page = matchSource("mitigation", 7);
      return finish(
        "Direct answer — Nationwide Mitigation Program: O&P is generally not allowed on mitigation or emergency-service estimates. An estimate containing O&P will be returned for correction.",
        page ? [page] : matches,
      );
    }
    if (primaryProgram === "emergency") {
      const page = matchSource("emergency", 5);
      return finish(
        "Direct answer — Nationwide Emergency Board Up & Tree Removal Program: O&P is generally not allowed. For a subcontracted tree-removal assignment, up to two hours of LAB SUPERR may be allowed when the actual time is documented, but that is not a general O&P allowance.",
        page ? [page] : matches,
      );
    }
    if (primaryProgram === "contents") {
      const page6 = matchSource("contents", 6);
      const page4 = matchSource("contents", 4);
      return finish(
        "Direct answer — Nationwide Contents Program: O&P is not allowed on pack-out, pack-back, or cleaning services. For an approved subcontractor bid, the instructions allow combined O&P up to 20% on the subcontractor-bid amount only, unless the local market rate differs.",
        [page6, page4].filter(
          (page): page is NationwideGuidelineMatch => Boolean(page),
        ),
      );
    }
    if (primaryProgram === "textile") {
      const page = matchSource("textile", 4);
      return finish(
        "Direct answer — Nationwide Textile Restoration/Dry Cleaning Program: O&P does not apply to textile-restoration or dry-cleaning estimates and invoices. Estimates or invoices containing O&P will be returned for correction.",
        page ? [page] : matches,
      );
    }
    if (primaryProgram === "arp") {
      const page = matchSource("arp", 5);
      return finish(
        "Direct answer — Nationwide Adjuster Referral Program: O&P is addressed in the adjuster's estimate. Any deviation requires adjuster approval, and O&P questions must be directed to the handling adjuster.",
        page ? [page] : matches,
      );
    }
    if (primaryProgram === "roofing-exterior") {
      const page = matchSource("roofing-exterior", 9);
      return finish(
        "Direct answer — Nationwide Roofing/Exterior Only Program: O&P is not appropriate in most roofing/exterior-only assignments. When the handling adjuster determines a general contractor is reasonably necessary, qualifying cases generally permit 10% overhead plus 10% profit, calculated non-cumulatively. O&P is not allowed on emergency services, tarping, board-up, licensing fees, or permit fees.",
        page ? [page] : matches,
      );
    }
    const page = matchSource("mrp", 10);
    return finish(
      "Direct answer — Nationwide Managed Repair Program: O&P is determined by the handling adjuster. In most qualifying cases, the instructions permit 10% overhead plus 10% profit, calculated non-cumulatively. It should be included when a general contractor is reasonably necessary because of trade coordination, supervision, or technical complexity—not merely because a general contractor is involved. O&P is not allowed on emergency services, licensing fees, or permit fees.",
      page ? [page] : matches,
    );
  }

  if (/\b(?:supplement|supplemental)\b/i.test(question)) {
    const supplementPage = [...matches].find((match) =>
      /Supplemental Estimates \(Supplements\)/i.test(match.text),
    );
    return finish(
      `Direct answer — ${supplementPage?.program || matches[0].program}: A supplement is acceptable only for work agreed to in advance or damage hidden during the original inspection. Upload the supplement to XactAnalysis and obtain Nationwide adjuster approval before starting the added work. Bold the supplemental line items, keep them in the original estimate, attach labeled photos and supporting documentation, and clearly identify the supplemental rooms or areas. Nationwide may inspect the added scope and may refuse payment for unapproved work or work it was not given adequate time to inspect.`,
      supplementPage ? [supplementPage] : matches,
    );
  }

  if (/\b(?:subcontractor|subcontract|sub bid|vendor bid|quote|biditm)\b/i.test(question)) {
    const bidPage = matches.find((match) =>
      /selector code\s+BIDITM/i.test(match.text),
    );
    return finish(
      `Direct answer — ${bidPage?.program || matches[0].program}: Use Xactimate pricing when an applicable database line item exists. When a subcontractor bid is necessary, document why Xactimate pricing could not be used, obtain adjuster approval, and submit an itemized bid on the subcontractor's letterhead. Upload it under Documents in XactAnalysis, use the correct category with selector BIDITM, notify the adjuster early, and document the communication in XactAnalysis notes. Be prepared to support a high price with multiple quotes. Do not duplicate tax or O&P already included in the quote.`,
      bidPage ? [bidPage] : matches,
    );
  }

  if (/\b(?:revised estimate|change request|requested changes|respond|response|how long|deadline)\b/i.test(question)) {
    const responsePage = matches.find((match) =>
      /revised estimate[\s\S]{0,120}within 12 hrs/i.test(match.text),
    );
    return finish(
      `Direct answer — ${responsePage?.program || matches[0].program}: When Nationwide or Contractor Connection requests an estimate change, the revised estimate or response must be uploaded within 12 hours. Exceptions should be documented in XactAnalysis.`,
      responsePage ? [responsePage] : matches,
    );
  }

  if (/\b(?:start|begin|commence|approval|authorization)\b/i.test(question)) {
    const startRules: Record<string, { answer: string; page: number }> = {
      mrp: {
        answer:
          "For the Managed Repair Program, repairs over $5,000 must be agreed to with the adjuster before work begins. Repairs under $5,000 may begin without estimate approval, but a signed homeowner Work Authorization must be uploaded before work starts. Nationwide may withhold payment for unauthorized repairs.",
        page: 1,
      },
      "roofing-exterior": {
        answer:
          "For the Roofing/Exterior Only Program, repairs over $5,000 require agreement with the adjuster before work begins. Repairs under $5,000 may begin without estimate approval, but a signed homeowner Work Authorization must be uploaded before work starts. Nationwide may withhold payment for unauthorized repairs.",
        page: 1,
      },
      mitigation: {
        answer:
          "For the Mitigation Program, work expected to exceed $5,000 must be agreed to with the adjuster before services begin. Work under $5,000 may be initiated without estimate approval, but a signed Work Authorization must be uploaded before work starts.",
        page: 1,
      },
      emergency: {
        answer:
          "For Emergency Board Up & Tree Removal, estimates over $1,500 must be agreed to with the adjuster before work begins. Work under $1,500 may begin without estimate approval, but a signed homeowner Work Authorization must be uploaded first.",
        page: 1,
      },
      contents: {
        answer:
          "For the Contents Pack Out & Cleaning Program, begin only after adjuster authorization and after obtaining and uploading the signed Work Authorization. Emergency pack-out may begin when the adjuster authorizes it; prepare the estimate after pack-out and before pack-back.",
        page: 1,
      },
      textile: {
        answer:
          "For Textile Restoration/Dry Cleaning, follow the assignment authorization and signed Work Authorization requirements before beginning work. The handling adjuster and program assignment control the authorized scope.",
        page: 1,
      },
      arp: {
        answer:
          "For the Adjuster Referral Program, do not begin repairs until the adjuster gives final approval. The contractor works from the adjuster's scope and estimate, and any agreed supplemental work also requires approval before it begins.",
        page: 6,
      },
    };
    const rule = startRules[primaryProgram] || startRules.mrp;
    const page = matchSource(primaryProgram, rule.page);
    return finish(
      `Direct answer — ${matches[0].program}: ${rule.answer}`,
      page ? [page] : matches,
    );
  }

  if (/\b(?:labor minimum|minimum charge)\b/i.test(question)) {
    const laborPage = matches.find((match) =>
      /Labor minimum charges are intended/i.test(match.text),
    );
    return finish(
      `Direct answer — ${laborPage?.program || matches[0].program}: A labor minimum applies when the labor portion of a necessary, non-overlapping trade is below that trade's local-price-list minimum. Do not combine a system-applied labor minimum with a repair-minimum or manually added labor-minimum line for the same work. Remove overlapping or unnecessary trade minimums. Use Restoration/Service/Remodel labor efficiency with service charges broken out separately, and add an attachment-line explanation when extra material must be added to the Labor Minimum Item Activity screen.`,
      laborPage ? [laborPage] : matches,
    );
  }

  const terms = queryTerms(question);
  const passages = matches
    .flatMap((match) =>
      match.text
        .replace(/\s+/g, " ")
        .split(/(?<=[.!?])\s+(?=(?:[A-Z0-9]|Service Provider|Contractor|Nationwide))/)
        .map((text, index) => ({
          match,
          text: text.trim().replace(/\s+(?:i|ii|iii|iv|v)\.$/i, "."),
          index,
        })),
    )
    .filter(
      ({ text }) =>
        text.length >= 45 &&
        text.length <= 520 &&
        !/^(?:Return to index|Confidential Work Product|Nationwide Contractor Instructions)/i.test(
          text,
        ),
    )
    .map((passage) => {
      const text = normalize(passage.text);
      const textTerms = new Set(text.split(" ").map(stem));
      const score =
        terms.reduce(
          (sum, term) => sum + (textTerms.has(term) ? 4 : text.includes(term) ? 1 : 0),
          0,
        ) +
        (/\b(?:must|should|not allowed|not permitted|required|accepted|appropriate)\b/i.test(
          passage.text,
        )
          ? 4
          : 0) +
        (/\b(?:[A-Z]{2,5}\s+[A-Z0-9-]{2,}|\$[\d,]+|\d+%)\b/.test(
          passage.text,
        )
          ? 3
          : 0);
      return { ...passage, score };
    })
    .filter(({ score }) => score >= 5)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .filter(
      (passage, index, values) =>
        values.findIndex(
          (candidate) => normalize(candidate.text) === normalize(passage.text),
        ) === index,
    )
    .slice(0, 4);
  if (!passages.length)
    return finish(
      `Direct answer — ${matches[0].program}: The uploaded instructions do not state a specific rule for that question. Ask the handling adjuster to confirm the claim-specific direction in writing before relying on an allowance or beginning disputed work.`,
      matches,
    );
  const direct = passages.map(({ text }) => `• ${text}`).join("\n");
  return finish(
    `Direct answer — ${passages[0].match.program}:\n${direct}`,
    passages.map(({ match }) => match),
  );
}

export const __nationwideGuidelinesTest = {
  isNationwideContractorGuidelineQuestion,
  nationwideGuidelineFallback,
  requestedPrograms,
  retrieveNationwideGuidelines,
};
