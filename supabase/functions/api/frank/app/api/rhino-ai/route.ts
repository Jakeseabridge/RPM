import { desc } from "drizzle-orm";
import { getD1, getDb } from "../../../db/index.ts";
import { projects } from "../../../db/schema.ts";
import { isManagerRole } from "../../../lib/access-policy.ts";
import {
  PROJECT_MANAGERS,
  projectManagerNames,
} from "../../../lib/project-managers.ts";
import { accessibleProjectIds, requireAppUser } from "../../../lib/server-auth.ts";
import { SUPERINTENDENTS, superintendentName } from "../../../lib/superintendents.ts";
import {
  carrierGuidelineAnswer,
  carrierOfficialReferences,
  type CarrierReference,
} from "../../../lib/carrier-estimating-guidelines.ts";
import {
  isNationwideContractorGuidelineQuestion,
  nationwideGuidelineFallback,
  retrieveNationwideGuidelines,
  type NationwideGuidelineMatch,
} from "../../../lib/nationwide-contractor-guidelines.ts";

type Target = {
  screen:
    | "dashboard"
    | "my-projects"
    | "statistics"
    | "ar"
    | "lookahead"
    | "project"
    | "daily";
  projectId?: string;
  tab?:
    | "milestones"
    | "scope"
    | "materials"
    | "schedule"
    | "budget"
    | "costs"
    | "billing"
    | "changeorders"
    | "reports"
    | "documents";
};

type KnowledgeRecord = {
  id: string;
  kind: string;
  title: string;
  detail: string;
  search: string;
  target: Target;
};

type Source = Target & {
  recordId: string;
  label: string;
  detail: string;
};

type Answer = {
  answer: string;
  sources: Source[];
  references?: CarrierReference[];
  liveLookupRecommended?: boolean;
  mode: "ai" | "data";
  exact: boolean;
};

type ConversationMessage = {
  role: "user" | "assistant";
  text: string;
};

const STOP_WORDS = new Set([
  "a",
  "about",
  "all",
  "and",
  "are",
  "for",
  "from",
  "how",
  "i",
  "in",
  "is",
  "it",
  "me",
  "of",
  "on",
  "show",
  "the",
  "this",
  "to",
  "what",
  "which",
  "who",
  "with",
]);

function money(value: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(value || 0);
}

function clean(value: unknown) {
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .trim();
}

function number(value: unknown) {
  return Number(value) || 0;
}

function jsonObject(value: unknown) {
  try {
    const parsed = JSON.parse(clean(value));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function searchableRow(row: Record<string, unknown>) {
  const values = Object.entries(row)
    .filter(([key]) => !/storageKey|token|hash/i.test(key))
    .flatMap(([key, value]) => {
      if (key === "dataJson") {
        return Object.entries(jsonObject(value)).flatMap(([dataKey, dataValue]) => [
          dataKey.replace(/_/g, " "),
          clean(dataValue),
        ]);
      }
      return [key.replace(/([a-z])([A-Z])/g, "$1 $2"), clean(value)];
    });
  return values.join(" ");
}

function normalized(value: unknown) {
  return clean(value).toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function asksForNavigation(question: string) {
  return /\b(?:take me|open|navigate|go to|show me where|where (?:can|do) i find|locate (?:it|that|the page|the screen|the tab)|view (?:the )?(?:page|screen|tab))\b/i.test(
    question,
  );
}

function contextualCarrierQuestion(
  question: string,
  history: ConversationMessage[],
) {
  if (/\b(?:nationwide|aaa|mercury|state\s*farm)\b/i.test(question))
    return question;
  if (
    !/\b(?:allow|approval|approve|bids?|codes?|contractor|documents?|estimates?|estimating|guidelines?|instructions?|labor|line items?|minimum|o\s*&\s*p|overhead|paint(?:ing)?|photos?|price|profit|program|require|rules?|scope|start|begin|supplements?|tax|waste|xactimate|roof(?:ing)?|mitigation|contents|board up|tree removal|dry cleaning|drywall|baseboards?|trim)\b/i.test(
      question,
    )
  )
    return question;
  const priorCarrier = [...history]
    .reverse()
    .find((message) =>
      /\b(?:nationwide|aaa|mercury|state\s*farm)\b/i.test(message.text),
    );
  if (!priorCarrier) return question;
  const carrier = priorCarrier.text.match(
    /\b(?:nationwide|aaa|mercury|state\s*farm)\b/i,
  )?.[0];
  return carrier ? `${carrier} follow-up question: ${question}` : question;
}

function projectManagerIds(value: unknown) {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value !== "string") return [];
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) return parsed.map(String);
  } catch {
    // Older records may store a comma-separated value.
  }
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function managerFromQuestion(question: string) {
  const value = normalized(question);
  if (
    value.includes("jakeseabridge") ||
    value.includes("jake") ||
    value.includes("jacobseabridge") ||
    value.includes("jacob")
  )
    return PROJECT_MANAGERS.find((manager) => manager.id === "jacob-seabridge");
  return PROJECT_MANAGERS.find((manager) => {
    const name = normalized(manager.name);
    const [first, last] = manager.name.split(/\s+/).map(normalized);
    return (
      value.includes(normalized(manager.id)) ||
      value.includes(name) ||
      (Boolean(first) && value.includes(first)) ||
      (Boolean(last) && value.includes(last))
    );
  });
}

function superintendentFromQuestion(question: string) {
  const value = normalized(question);
  return SUPERINTENDENTS.find((superintendent) => {
    const [first, last] = superintendent.name.split(/\s+/).map(normalized);
    return (
      value.includes(normalized(superintendent.id)) ||
      value.includes(normalized(superintendent.name)) ||
      (Boolean(first) && value.includes(first)) ||
      (Boolean(last) && value.includes(last))
    );
  });
}

function projectHasManager(
  project: typeof projects.$inferSelect,
  manager: (typeof PROJECT_MANAGERS)[number],
) {
  const managerValues = projectManagerIds(project.projectManagers).map(normalized);
  const names = normalized(projectManagerNames(project.projectManagers));
  return (
    managerValues.includes(normalized(manager.id)) ||
    managerValues.includes(normalized(manager.name)) ||
    names.includes(normalized(manager.name))
  );
}

function projectLabel(project: typeof projects.$inferSelect) {
  return `${project.jobNumber ? `${project.jobNumber} · ` : ""}${project.name}`;
}

function bestProject(
  question: string,
  projectRows: Array<typeof projects.$inferSelect>,
  activeProjectId?: string,
) {
  const questionValue = normalized(question);
  const generic = new Set([
    "job",
    "project",
    "residence",
    "restoration",
    "restore",
    "claim",
  ]);
  const scored = projectRows
    .map((project) => {
      let score = project.id === activeProjectId ? 1 : 0;
      const identifiers = [
        [project.jobNumber, 80],
        [project.claimNumber, 70],
        [project.name, 50],
        [project.address, 35],
      ] as const;
      for (const [value, points] of identifiers) {
        const candidate = normalized(value);
        if (candidate.length >= 3 && questionValue.includes(candidate))
          score += points;
      }
      const nameWords = clean(project.name)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, " ")
        .split(/\s+/)
        .filter((word) => word.length >= 3 && !generic.has(word));
      score += nameWords.reduce(
        (sum, word) => sum + (questionValue.includes(normalized(word)) ? 8 : 0),
        0,
      );
      const identifierWords = [
        project.address,
        project.jobNumber,
        project.claimNumber,
      ]
        .flatMap((value) =>
          clean(value)
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, " ")
            .split(/\s+/),
        )
        .filter(
          (word) =>
            (word.length >= 3 || /^\d{2,}$/.test(word)) && !generic.has(word),
        );
      score += identifierWords.reduce(
        (sum, word) => sum + (questionValue.includes(normalized(word)) ? 5 : 0),
        0,
      );
      return { project, score };
    })
    .sort((a, b) => b.score - a.score);
  return scored[0]?.score > 0 ? scored[0].project : undefined;
}

function conversationProjectId(
  history: ConversationMessage[],
  projectRows: Array<typeof projects.$inferSelect>,
) {
  for (const message of [...history].reverse()) {
    const match = bestProject(message.text, projectRows);
    if (match) return match.id;
  }
  return undefined;
}

function isoDate(value: unknown) {
  const match = clean(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${match[1]}-${match[2]}-${match[3]}` : "";
}

function addDays(date: string, days: number) {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function displayDate(value: string) {
  if (!value) return "no due date";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value}T12:00:00Z`));
}

function currentPacificDate() {
  const parts = new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "America/Los_Angeles",
  }).formatToParts(new Date());
  const value = Object.fromEntries(
    parts
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value]),
  );
  return `${value.year}-${value.month}-${value.day}`;
}

function tokens(value: string) {
  return [
    ...new Set(
      value
        .toLowerCase()
        .replace(/[^a-z0-9$.-]+/g, " ")
        .split(/\s+/)
        .filter((token) => token.length > 1 && !STOP_WORDS.has(token)),
    ),
  ];
}

const TRADE_QUESTION_ALIASES = [
  {
    label: "Prime / Paint",
    question: /\b(?:paint|painting|painter|prime|primer)\b/i,
    trade: /\b(?:paint|prime)\b/i,
  },
  {
    label: "Drywall",
    question: /\b(?:drywall|sheetrock|gypsum|wallboard|texture)\b/i,
    trade: /\b(?:drywall|sheetrock|gypsum|texture)\b/i,
  },
  {
    label: "Flooring",
    question: /\b(?:floor|flooring|carpet|lvp|vinyl|hardwood|laminate)\b/i,
    trade: /\b(?:floor|flooring|carpet|lvp|vinyl|hardwood|laminate)\b/i,
  },
  {
    label: "Tile",
    question: /\b(?:tile|tiling)\b/i,
    trade: /\b(?:tile|tiling)\b/i,
  },
  {
    label: "Roofing / Exterior",
    question: /\b(?:roof|roofing|siding|exterior)\b/i,
    trade: /\b(?:roof|roofing|siding|exterior)\b/i,
  },
  {
    label: "Framing / Structural",
    question: /\b(?:frame|framing|structural|carpentry)\b/i,
    trade: /\b(?:frame|framing|structural|carpentry)\b/i,
  },
  {
    label: "Insulation",
    question: /\b(?:insulate|insulation)\b/i,
    trade: /\b(?:insulate|insulation)\b/i,
  },
  {
    label: "Plumbing",
    question: /\b(?:plumb|plumber|plumbing)\b/i,
    trade: /\b(?:plumb|plumbing)\b/i,
  },
  {
    label: "Electrical",
    question: /\b(?:electric|electrical|electrician)\b/i,
    trade: /\b(?:electric|electrical)\b/i,
  },
  {
    label: "HVAC",
    question: /\b(?:hvac|mechanical|heating|cooling)\b/i,
    trade: /\b(?:hvac|mechanical|heating|cooling)\b/i,
  },
  {
    label: "Cabinets",
    question: /\b(?:cabinet|cabinets|cabinetry)\b/i,
    trade: /\b(?:cabinet|cabinetry)\b/i,
  },
  {
    label: "Countertops",
    question: /\b(?:counter|countertop|countertops)\b/i,
    trade: /\b(?:counter|countertop)\b/i,
  },
  {
    label: "Trim",
    question: /\b(?:trim|baseboard|casing|finish carpentry)\b/i,
    trade: /\b(?:trim|baseboard|casing|finish carpentry)\b/i,
  },
  {
    label: "Demolition",
    question: /\b(?:demo|demolition|tear.?out)\b/i,
    trade: /\b(?:demo|demolition)\b/i,
  },
  {
    label: "Cleaning",
    question: /\b(?:clean|cleaning|final clean)\b/i,
    trade: /\b(?:clean|cleaning)\b/i,
  },
];

function tradeFromQuestion(question: string) {
  return TRADE_QUESTION_ALIASES.find((item) => item.question.test(question));
}

function allocateTradeAmounts(
  taskRows: Record<string, unknown>[],
  total: number,
) {
  const grouped = new Map<string, number>();
  for (const row of taskRows) {
    const trade = clean(row.trade) || "General / Unassigned";
    grouped.set(trade, (grouped.get(trade) || 0) + number(row.budget));
  }
  const ordered = [...grouped.entries()].sort(([a], [b]) =>
    a.localeCompare(b),
  );
  const cents = Math.max(0, Math.round(total * 100));
  const positiveWeight = ordered.reduce(
    (sum, [, value]) => sum + Math.max(0, value),
    0,
  );
  const weight = positiveWeight || ordered.length;
  let used = 0;
  const result = new Map<string, number>();
  ordered.forEach(([trade, value], index) => {
    const groupWeight = positiveWeight ? Math.max(0, value) : 1;
    const amount =
      index === ordered.length - 1
        ? cents - used
        : Math.min(cents - used, Math.round((cents * groupWeight) / weight));
    used += amount;
    result.set(trade, amount / 100);
  });
  return result;
}

function source(record: KnowledgeRecord): Source {
  return {
    recordId: record.id,
    label: record.title,
    detail: record.detail,
    ...record.target,
  };
}

function rankRecords(
  records: KnowledgeRecord[],
  question: string,
  activeProjectId?: string,
) {
  const words = tokens(question);
  return records
    .map((record) => {
      const haystack =
        `${record.kind} ${record.title} ${record.detail} ${record.search}`.toLowerCase();
      let score = words.reduce(
        (sum, word) => sum + (haystack.includes(word) ? 4 : 0),
        0,
      );
      if (record.target.projectId === activeProjectId) score += 2;
      if (
        /\b(project|job|address|claim|carrier)\b/i.test(question) &&
        record.kind === "project"
      )
        score += 3;
      if (
        /\b(schedule|trade|task|look.?ahead|start|finish)\b/i.test(question) &&
        record.kind === "schedule"
      )
        score += 4;
      if (
        /\b(ar|aging|owed|receivable|invoice)\b/i.test(question) &&
        record.kind === "ar"
      )
        score += 5;
      if (
        /\b(bill|billing|paid|payment)\b/i.test(question) &&
        record.kind === "billing"
      )
        score += 5;
      if (
        /\b(cost|budget|spent|remaining)\b/i.test(question) &&
        record.kind === "cost"
      )
        score += 4;
      if (
        /\b(document|pdf|estimate|change order|sow)\b/i.test(question) &&
        record.kind === "document"
      )
        score += 4;
      if (
        /\b(report|daily|crew|safety|issue)\b/i.test(question) &&
        record.kind === "report"
      )
        score += 4;
      if (
        /\b(milestone|progress|complete)\b/i.test(question) &&
        record.kind === "milestone"
      )
        score += 4;
      return { record, score };
    })
    .filter((item) => item.score > 0)
    .sort(
      (a, b) =>
        b.score - a.score || a.record.title.localeCompare(b.record.title),
    );
}

const DATA_QUERY_WORDS = new Set([
  "address",
  "aged",
  "aging",
  "amount",
  "ar",
  "balance",
  "bill",
  "billed",
  "billing",
  "claim",
  "cost",
  "date",
  "document",
  "due",
  "invoice",
  "job",
  "manager",
  "owed",
  "paid",
  "payment",
  "project",
  "report",
  "schedule",
  "status",
  "superintendent",
  "total",
  "value",
]);

const AR_ENTITY_IGNORED_WORDS = new Set([
  ...DATA_QUERY_WORDS,
  "account",
  "accounts",
  "any",
  "change",
  "client",
  "clients",
  "company",
  "count",
  "current",
  "currently",
  "days",
  "does",
  "dollars",
  "entries",
  "entry",
  "every",
  "family",
  "give",
  "has",
  "have",
  "invoices",
  "jobs",
  "many",
  "money",
  "mitigation",
  "much",
  "next",
  "number",
  "now",
  "open",
  "order",
  "out",
  "outstanding",
  "pack",
  "owe",
  "owed",
  "owes",
  "owing",
  "please",
  "reconstruction",
  "projects",
  "receivable",
  "receivables",
  "records",
  "remain",
  "remaining",
  "remains",
  "residence",
  "restoration",
  "restore",
  "revenue",
  "right",
  "rpm",
  "still",
  "tell",
  "today",
  "customer",
  "customers",
  "find",
  "lookup",
  "named",
  "our",
  "person",
  "search",
  "their",
  "us",
  "we",
  "within",
]);

function adjacentTypo(left: string, right: string) {
  if (left === right) return true;
  if (left.length !== right.length || left.length < 5) return false;
  const differences: number[] = [];
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] !== right[index]) differences.push(index);
    if (differences.length > 2) return false;
  }
  return (
    differences.length === 2 &&
    differences[1] === differences[0] + 1 &&
    left[differences[0]] === right[differences[1]] &&
    left[differences[1]] === right[differences[0]]
  );
}

function oneEditApart(left: string, right: string) {
  if (left === right) return true;
  if (Math.abs(left.length - right.length) > 1 || Math.min(left.length, right.length) < 5)
    return false;
  if (left.length === right.length) {
    let differences = 0;
    for (let index = 0; index < left.length; index += 1) {
      if (left[index] !== right[index]) differences += 1;
      if (differences > 1) return adjacentTypo(left, right);
    }
    return true;
  }
  const [shorter, longer] = left.length < right.length ? [left, right] : [right, left];
  let shortIndex = 0;
  let longIndex = 0;
  let skipped = false;
  while (shortIndex < shorter.length && longIndex < longer.length) {
    if (shorter[shortIndex] === longer[longIndex]) {
      shortIndex += 1;
      longIndex += 1;
    } else if (skipped) {
      return false;
    } else {
      skipped = true;
      longIndex += 1;
    }
  }
  return true;
}

function arEntityTerms(question: string) {
  return tokens(question)
    .map(normalized)
    .filter((word) => word.length >= 3 && !AR_ENTITY_IGNORED_WORDS.has(word));
}

function matchArCustomerRows(
  rows: Record<string, unknown>[],
  question: string,
) {
  const questionValue = normalized(question);
  const queryTerms = arEntityTerms(question);
  const scored = rows.map((row) => {
    const data = jsonObject(row.dataJson);
    const identities = [
      clean(row.customer),
      clean(row.project),
      clean(data.customer_name),
      clean(data.customer),
      clean(data.client_name),
      clean(data.insured_name),
      clean(data.job_name),
      clean(data.project_name),
    ].filter(Boolean);
    const identityTokens = [
      ...new Set(
        identities.flatMap((identity) =>
          identity
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, " ")
            .trim()
            .split(/\s+/)
            .map(normalized)
            .filter((word) => word.length >= 3),
        ),
      ),
    ];
    const fullIdentityMatch = identities.some((identity) => {
      const candidate = normalized(identity);
      return candidate.length >= 4 && questionValue.includes(candidate);
    });
    let score = fullIdentityMatch ? 100 : 0;
    let matchedTerms = 0;
    for (const queryTerm of queryTerms) {
      let termScore = 0;
      for (const identityToken of identityTokens) {
        if (queryTerm === identityToken) termScore = Math.max(termScore, 45);
        else if (
          queryTerm.length >= 4 &&
          identityToken.length > queryTerm.length &&
          identityToken.includes(queryTerm)
        )
          termScore = Math.max(termScore, 35);
        else if (oneEditApart(queryTerm, identityToken))
          termScore = Math.max(termScore, 30);
      }
      if (termScore > 0) matchedTerms += 1;
      score += termScore;
    }
    return {
      row,
      score,
      identityTokens,
      confident:
        fullIdentityMatch ||
        (queryTerms.length > 0 && matchedTerms === queryTerms.length),
    };
  });
  const anchorQuery = queryTerms.at(-1) || "";
  const confidentTokens = scored
    .filter((item) => item.confident && item.score >= 30)
    .flatMap((item) => item.identityTokens);
  const familyAnchor =
    confidentTokens.find((token) => token === anchorQuery) ||
    confidentTokens.find((token) => oneEditApart(anchorQuery, token)) ||
    confidentTokens.find(
      (token) =>
        anchorQuery.length >= 4 &&
        (token.includes(anchorQuery) || anchorQuery.includes(token)),
    ) ||
    "";
  return scored
    .filter(
      (item) =>
        (item.confident && item.score >= 30) ||
        (familyAnchor.length >= 4 &&
          item.identityTokens.some(
            (token) =>
              token.includes(familyAnchor) || familyAnchor.includes(token),
          )),
    )
    .map((item) => item.row);
}

function matchArProjectRows(
  rows: Record<string, unknown>[],
  project: typeof projects.$inferSelect | undefined,
) {
  if (!project) return [];
  const generic = new Set([
    "claim",
    "job",
    "project",
    "residence",
    "restore",
    "restoration",
  ]);
  const identifiers = [
    clean(project.jobNumber),
    clean(project.claimNumber),
    clean(project.address),
    clean(project.name),
  ]
    .map(normalized)
    .filter((value) => value.length >= 4);
  const nameTerms = clean(project.name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(/\s+/)
    .map(normalized)
    .filter((value) => value.length >= 4 && !generic.has(value));
  return rows.filter((row) => {
    const haystack = normalized(searchableRow(row));
    return (
      identifiers.some((identifier) => haystack.includes(identifier)) ||
      nameTerms.some((term) => haystack.includes(term))
    );
  });
}

function filterArRowsByQuestion(
  rows: Record<string, unknown>[],
  question: string,
) {
  const requestedWorkType = [
    { pattern: /\bchange orders?\b/i, value: "changeorder" },
    { pattern: /\bmitigation\b/i, value: "mitigation" },
    { pattern: /\bpack[ -]?out\b/i, value: "packout" },
    { pattern: /\breconstruction\b/i, value: "reconstruction" },
  ].find((item) => item.pattern.test(question));
  if (!requestedWorkType) return rows;
  const filtered = rows.filter((row) => {
    const data = jsonObject(row.dataJson);
    const workType = normalized(data.work_type || data.billing_type);
    return workType.includes(requestedWorkType.value);
  });
  return filtered.length ? filtered : rows;
}

function arCustomerLabel(row: Record<string, unknown>) {
  const data = jsonObject(row.dataJson);
  return (
    clean(row.customer) ||
    clean(data.customer_name) ||
    clean(data.customer) ||
    clean(data.client_name) ||
    clean(data.insured_name) ||
    clean(row.project) ||
    clean(data.job_name) ||
    clean(data.project_name)
  );
}

function rankDataRows(
  rows: Record<string, unknown>[],
  question: string,
  fields: string[],
) {
  const questionValue = normalized(question);
  const words = tokens(question).filter(
    (word) => word.length > 2 && !DATA_QUERY_WORDS.has(word),
  );
  return rows
    .map((row) => {
      const values = fields.map((field) => clean(row[field])).filter(Boolean);
      const haystack = `${values.join(" ")} ${searchableRow(row)}`.toLowerCase();
      let score = words.reduce(
        (sum, word) => sum + (haystack.includes(word) ? 3 : 0),
        0,
      );
      for (const value of values) {
        const candidate = normalized(value);
        if (candidate.length >= 3 && questionValue.includes(candidate)) score += 25;
      }
      return { row, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score);
}

async function optionalRows(
  tableNames: Set<string>,
  table: string,
  sql: string,
) {
  if (!tableNames.has(table)) return [] as Record<string, unknown>[];
  const d1 = await getD1();
  const result = await d1.prepare(sql).all();
  return (result.results ?? []) as unknown as Record<string, unknown>[];
}

async function buildKnowledge(
  allowedProjects: Array<typeof projects.$inferSelect>,
  manager: boolean,
) {
  const d1 = await getD1();
  const tableResult = await d1
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
    .all();
  const tableNames = new Set(
    (tableResult.results ?? []).map((row) => clean(row.name)),
  );
  const allowedIds = new Set(allowedProjects.map((project) => project.id));
  const [
    taskRows,
    documentRows,
    costRows,
    billingRows,
    milestoneRows,
    reportRows,
    arRows,
    currentJobRows,
    scopeImportRows,
  ] = await Promise.all([
    optionalRows(
      tableNames,
      "tasks",
      `SELECT id, project_id AS projectId, source_type AS sourceType,
        source_line_item AS sourceLineItem, trade, description, room, quantity,
        unit, unit_price AS unitPrice, tax, overhead_profit AS overheadProfit,
        budget, depreciation, actual_cash_value AS actualCashValue, status,
        priority, assigned_to AS assignedTo, planned_start AS plannedStart,
        planned_finish AS plannedFinish, updated_at AS updatedAt FROM tasks`,
    ),
    optionalRows(
      tableNames,
      "documents",
      `SELECT id, project_id AS projectId, category, title, file_name AS fileName,
        content_type AS contentType, size, uploaded_by AS uploadedBy,
        uploaded_at AS uploadedAt FROM documents`,
    ),
    optionalRows(
      tableNames,
      "project_costs",
      `SELECT id, project_id AS projectId, cost_type AS costType, trade, vendor,
        description, amount, cost_date AS costDate, status,
        contract_applied AS contractApplied, created_by AS createdBy,
        created_at AS createdAt FROM project_costs`,
    ),
    optionalRows(
      tableNames,
      "project_billing",
      `SELECT id, project_id AS projectId, entry_type AS entryType, reference,
        description, billed_amount AS billedAmount, paid_amount AS paidAmount,
        issue_date AS issueDate, due_date AS dueDate, paid_date AS paidDate,
        document_id AS documentId, created_by AS createdBy,
        created_at AS createdAt, updated_at AS updatedAt FROM project_billing`,
    ),
    optionalRows(
      tableNames,
      "project_milestones",
      `SELECT id, project_id AS projectId, title, trade, target_date AS targetDate,
        status, notes, sort_order AS sortOrder, updated_at AS updatedAt
        FROM project_milestones`,
    ),
    optionalRows(
      tableNames,
      "daily_reports",
      `SELECT id, project_id AS projectId, report_date AS reportDate,
        crew_count AS crewCount, work_performed AS workPerformed, deliveries,
        issues, safety_clear AS safetyClear, submitted_by AS submittedBy,
        submitted_at AS submittedAt FROM daily_reports`,
    ),
    manager
      ? optionalRows(
          tableNames,
          "ar_records",
          `SELECT id, customer, invoice_number AS invoiceNumber, project,
            project_manager_id AS projectManagerId, invoice_date AS invoiceDate,
            due_date AS dueDate, original_amount AS originalAmount, balance,
            paid_amount AS paidAmount, status, aging_bucket AS agingBucket,
            data_json AS dataJson, updated_at AS updatedAt FROM ar_records`,
        )
      : Promise.resolve([] as Record<string, unknown>[]),
    optionalRows(
      tableNames,
      "current_jobs",
      `SELECT id, project_id AS projectId, project_managers AS projectManagers,
        superintendent_id AS superintendentId, client_name AS clientName,
        valuation, progress, job_update AS jobUpdate, lod,
        supplement_needed AS supplementNeeded, change_order AS changeOrder,
        payment_type AS paymentType, location, priority,
        updated_at AS updatedAt FROM current_jobs`,
    ),
    optionalRows(
      tableNames,
      "scope_imports",
      `SELECT id, project_id AS projectId, document_id AS documentId,
        import_type AS importType, replacement_cost AS replacementCost,
        actual_cash_value AS actualCashValue, item_count AS itemCount,
        imported_by AS importedBy, imported_at AS importedAt
        FROM scope_imports`,
    ),
  ]);

  const byProject = new Map(
    allowedProjects.map((project) => [project.id, project]),
  );
  const allowed = (rows: Record<string, unknown>[]) =>
    rows.filter((row) => allowedIds.has(clean(row.projectId)));
  const authorizedCurrentJobs = manager ? currentJobRows : allowed(currentJobRows);
  const authorizedScopeImports = allowed(scopeImportRows);
  const records: KnowledgeRecord[] = [];
  const totalValue = allowedProjects.reduce(
    (sum, project) => sum + project.replacementCost,
    0,
  );

  records.push({
    id: "company:projects",
    kind: "company",
    title: "Company project dashboard",
    detail: `${allowedProjects.length} accessible projects · ${money(totalValue)} total contract value`,
    search: "company dashboard projects jobs total value contract value",
    target: { screen: "dashboard" },
  });
  records.push({
    id: "company:statistics",
    kind: "company",
    title: "Statistics & Reports",
    detail:
      "Company financial, production, field, schedule, and project metrics",
    search: "statistics reports metrics charts totals performance",
    target: { screen: "statistics" },
  });

  for (const project of allowedProjects) {
    const projectTasks = allowed(taskRows).filter(
      (row) => clean(row.projectId) === project.id,
    );
    const complete = projectTasks.filter(
      (row) => clean(row.status) === "Complete",
    ).length;
    const managers = projectManagerNames(project.projectManagers);
    const superintendent = superintendentName(project.superintendentId);
    records.push({
      id: `project:${project.id}`,
      kind: "project",
      title: `${project.jobNumber ? `${project.jobNumber} · ` : ""}${project.name}`,
      detail: `${project.address || "No address"} · ${project.status} · ${money(project.replacementCost)} · PM: ${managers} · Superintendent: ${superintendent}`,
      search: [
        project.name,
        project.jobNumber,
        project.claimNumber,
        project.carrier,
        project.address,
        project.lossType,
        managers,
        superintendent,
      ].join(" "),
      target: { screen: "project", projectId: project.id, tab: "milestones" },
    });
    records.push({
      id: `scope:${project.id}`,
      kind: "scope",
      title: `${project.name} scope`,
      detail: `${projectTasks.length} scope items · ${complete} complete · ${money(projectTasks.reduce((sum, row) => sum + number(row.budget), 0))}`,
      search: projectTasks
        .map(
          (row) =>
            `${clean(row.trade)} ${clean(row.description)} ${clean(row.room)}`,
        )
        .join(" "),
      target: { screen: "project", projectId: project.id, tab: "scope" },
    });
  }

  for (const row of authorizedCurrentJobs) {
    const project = byProject.get(clean(row.projectId));
    records.push({
      id: `current-job:${clean(row.id)}`,
      kind: "current-job",
      title: `${clean(row.clientName) || project?.name || "Current job"} dashboard record`,
      detail: `${money(number(row.valuation))} valuation · ${Math.round(number(row.progress) * 100)}% progress · ${clean(row.jobUpdate) || "No current update"} · ${clean(row.location) || project?.address || "No location"}`,
      search: searchableRow(row),
      target: project
        ? { screen: "project", projectId: project.id, tab: "milestones" }
        : { screen: "dashboard" },
    });
  }

  for (const row of allowed(taskRows)) {
    const project = byProject.get(clean(row.projectId));
    if (!project) continue;
    records.push({
      id: `task:${clean(row.id)}`,
      kind: "task",
      title: `${project.name} · ${clean(row.trade) || "General"} · ${clean(row.description) || "Schedule item"}`,
      detail: `${number(row.quantity) || 0} ${clean(row.unit) || "unit"} · ${money(number(row.budget))} estimate value · ${clean(row.plannedStart) || "No start"}–${clean(row.plannedFinish) || "No finish"} · ${clean(row.status) || "No status"} · ${clean(row.assignedTo) || "Unassigned"}`,
      search: `${projectLabel(project)} ${project.address} ${searchableRow(row)}`,
      target: { screen: "project", projectId: project.id, tab: "schedule" },
    });
  }

  for (const row of authorizedScopeImports) {
    const project = byProject.get(clean(row.projectId));
    if (!project) continue;
    records.push({
      id: `scope-import:${clean(row.id)}`,
      kind: "scope-import",
      title: `${project.name} · ${clean(row.importType) || "Scope"} import`,
      detail: `${number(row.itemCount)} imported items · ${money(number(row.replacementCost))} RCV · ${money(number(row.actualCashValue))} ACV · imported ${clean(row.importedAt) || "date unavailable"}`,
      search: `${projectLabel(project)} ${project.address} ${searchableRow(row)}`,
      target: {
        screen: "project",
        projectId: project.id,
        tab: clean(row.importType).toLowerCase().includes("change")
          ? "changeorders"
          : "scope",
      },
    });
  }

  const scheduleGroups = new Map<
    string,
    {
      projectId: string;
      trade: string;
      start: string;
      finish: string;
      assigned: Set<string>;
      statuses: string[];
      descriptions: string[];
      value: number;
    }
  >();
  for (const row of allowed(taskRows)) {
    const projectId = clean(row.projectId);
    const trade = clean(row.trade) || "General";
    const key = `${projectId}:${trade}`;
    const group = scheduleGroups.get(key) || {
      projectId,
      trade,
      start: clean(row.plannedStart),
      finish: clean(row.plannedFinish),
      assigned: new Set<string>(),
      statuses: [],
      descriptions: [],
      value: 0,
    };
    if (clean(row.plannedStart) < group.start)
      group.start = clean(row.plannedStart);
    if (clean(row.plannedFinish) > group.finish)
      group.finish = clean(row.plannedFinish);
    if (clean(row.assignedTo)) group.assigned.add(clean(row.assignedTo));
    group.statuses.push(clean(row.status));
    group.descriptions.push(clean(row.description));
    group.value += number(row.budget);
    scheduleGroups.set(key, group);
  }
  for (const group of scheduleGroups.values()) {
    const project = byProject.get(group.projectId);
    if (!project) continue;
    const completed = group.statuses.filter(
      (status) => status === "Complete",
    ).length;
    records.push({
      id: `schedule:${group.projectId}:${group.trade}`,
      kind: "schedule",
      title: `${project.name} · ${group.trade}`,
      detail: `${group.start || "No start"}–${group.finish || "No finish"} · ${completed}/${group.statuses.length} complete · ${[...group.assigned].join(", ") || "Unassigned"}`,
      search: `${group.trade} ${group.descriptions.join(" ")} ${[...group.assigned].join(" ")} ${group.statuses.join(" ")} ${money(group.value)}`,
      target: {
        screen: "project",
        projectId: group.projectId,
        tab: "schedule",
      },
    });
  }

  const groupedRecords = [
    {
      kind: "document",
      rows: allowed(documentRows),
      tab: "documents" as const,
      title: (project: typeof projects.$inferSelect) =>
        `${project.name} documents`,
      detail: (rows: Record<string, unknown>[]) =>
        `${rows.length} files · ${[...new Set(rows.map((row) => clean(row.category)))].filter(Boolean).join(", ") || "No categories"}`,
      search: (rows: Record<string, unknown>[]) =>
        rows
          .map(
            (row) =>
              `${clean(row.category)} ${clean(row.title)} ${clean(row.fileName)}`,
          )
          .join(" "),
    },
    {
      kind: "cost",
      rows: allowed(costRows),
      tab: "costs" as const,
      title: (project: typeof projects.$inferSelect) => `${project.name} costs`,
      detail: (rows: Record<string, unknown>[]) =>
        `${rows.length} entries · ${money(rows.reduce((sum, row) => sum + number(row.amount), 0))} net recorded costs`,
      search: (rows: Record<string, unknown>[]) =>
        rows
          .map(
            (row) =>
              `${clean(row.costType)} ${clean(row.trade)} ${clean(row.vendor)} ${clean(row.description)} ${clean(row.status)}`,
          )
          .join(" "),
    },
    {
      kind: "billing",
      rows: allowed(billingRows),
      tab: "billing" as const,
      title: (project: typeof projects.$inferSelect) =>
        `${project.name} billing & payments`,
      detail: (rows: Record<string, unknown>[]) => {
        const billed = rows.reduce(
          (sum, row) => sum + number(row.billedAmount),
          0,
        );
        const paid = rows.reduce((sum, row) => sum + number(row.paidAmount), 0);
        return `${money(billed)} billed · ${money(paid)} paid · ${money(Math.max(0, billed - paid))} outstanding`;
      },
      search: (rows: Record<string, unknown>[]) =>
        rows
          .map(
            (row) =>
              `${clean(row.entryType)} ${clean(row.reference)} ${clean(row.description)} ${clean(row.issueDate)} ${clean(row.dueDate)}`,
          )
          .join(" "),
    },
    {
      kind: "milestone",
      rows: allowed(milestoneRows),
      tab: "milestones" as const,
      title: (project: typeof projects.$inferSelect) =>
        `${project.name} milestones`,
      detail: (rows: Record<string, unknown>[]) =>
        `${rows.length} milestones · ${rows.filter((row) => clean(row.status) === "Complete").length} complete`,
      search: (rows: Record<string, unknown>[]) =>
        rows
          .map(
            (row) =>
              `${clean(row.title)} ${clean(row.trade)} ${clean(row.status)} ${clean(row.targetDate)} ${clean(row.notes)}`,
          )
          .join(" "),
    },
    {
      kind: "report",
      rows: allowed(reportRows),
      tab: "reports" as const,
      title: (project: typeof projects.$inferSelect) =>
        `${project.name} daily reports`,
      detail: (rows: Record<string, unknown>[]) =>
        `${rows.length} submitted reports · ${rows.reduce((sum, row) => sum + number(row.crewCount), 0)} recorded crew-days`,
      search: (rows: Record<string, unknown>[]) =>
        rows
          .map(
            (row) =>
              `${clean(row.reportDate)} ${clean(row.workPerformed)} ${clean(row.deliveries)} ${clean(row.issues)}`,
          )
          .join(" "),
    },
  ];

  for (const group of groupedRecords) {
    for (const project of allowedProjects) {
      const rows = group.rows.filter(
        (row) => clean(row.projectId) === project.id,
      );
      records.push({
        id: `${group.kind}:${project.id}`,
        kind: group.kind,
        title: group.title(project),
        detail: group.detail(rows),
        search: group.search(rows),
        target: { screen: "project", projectId: project.id, tab: group.tab },
      });
    }
  }

  for (const row of allowed(documentRows)) {
    const project = byProject.get(clean(row.projectId));
    if (!project) continue;
    records.push({
      id: `document-item:${clean(row.id)}`,
      kind: "document",
      title: `${project.name} · ${clean(row.title) || clean(row.fileName) || "Document"}`,
      detail: `${clean(row.category) || "Other"} · ${clean(row.fileName) || "Unnamed file"} · uploaded ${clean(row.uploadedAt) || "date unavailable"} by ${clean(row.uploadedBy) || "unknown user"}`,
      search: `${projectLabel(project)} ${project.address} ${searchableRow(row)}`,
      target: { screen: "project", projectId: project.id, tab: "documents" },
    });
  }
  for (const row of allowed(costRows)) {
    const project = byProject.get(clean(row.projectId));
    if (!project) continue;
    records.push({
      id: `cost-item:${clean(row.id)}`,
      kind: "cost",
      title: `${project.name} · ${clean(row.description) || clean(row.costType) || "Cost"}`,
      detail: `${clean(row.costType) || "Cost"} · ${money(number(row.amount))} · ${clean(row.trade) || "No trade"} · ${clean(row.vendor) || "No vendor"} · ${clean(row.costDate) || "No date"} · ${clean(row.status) || "No status"}`,
      search: `${projectLabel(project)} ${project.address} ${searchableRow(row)}`,
      target: { screen: "project", projectId: project.id, tab: "costs" },
    });
  }
  for (const row of allowed(billingRows)) {
    const project = byProject.get(clean(row.projectId));
    if (!project) continue;
    const remaining = Math.max(
      0,
      number(row.billedAmount) - number(row.paidAmount),
    );
    records.push({
      id: `billing-item:${clean(row.id)}`,
      kind: "billing",
      title: `${project.name} · ${clean(row.description) || clean(row.reference) || "Billing"}`,
      detail: `${clean(row.entryType) || "Billing"} · ${money(number(row.billedAmount))} billed · ${money(number(row.paidAmount))} paid · ${money(remaining)} remaining · issued ${clean(row.issueDate) || "date unavailable"} · due ${clean(row.dueDate) || "date unavailable"}`,
      search: `${projectLabel(project)} ${project.address} ${searchableRow(row)}`,
      target: { screen: "project", projectId: project.id, tab: "billing" },
    });
  }
  for (const row of allowed(milestoneRows)) {
    const project = byProject.get(clean(row.projectId));
    if (!project) continue;
    records.push({
      id: `milestone-item:${clean(row.id)}`,
      kind: "milestone",
      title: `${project.name} · ${clean(row.title) || clean(row.trade) || "Milestone"}`,
      detail: `${clean(row.status) || "No status"} · target ${clean(row.targetDate) || "date unavailable"} · ${clean(row.notes) || "No notes"}`,
      search: `${projectLabel(project)} ${project.address} ${searchableRow(row)}`,
      target: { screen: "project", projectId: project.id, tab: "milestones" },
    });
  }
  for (const row of allowed(reportRows)) {
    const project = byProject.get(clean(row.projectId));
    if (!project) continue;
    records.push({
      id: `report-item:${clean(row.id)}`,
      kind: "report",
      title: `${project.name} · Daily report ${clean(row.reportDate) || "undated"}`,
      detail: `${number(row.crewCount)} crew · ${clean(row.workPerformed) || "No work description"} · deliveries: ${clean(row.deliveries) || "none"} · issues: ${clean(row.issues) || "none"} · safety ${number(row.safetyClear) ? "clear" : "flagged"}`,
      search: `${projectLabel(project)} ${project.address} ${searchableRow(row)}`,
      target: { screen: "project", projectId: project.id, tab: "reports" },
    });
  }

  if (manager) {
    const outstanding = arRows.reduce(
      (sum, row) => sum + number(row.balance),
      0,
    );
    records.push({
      id: "company:ar",
      kind: "ar",
      title: "Aging Revenue",
      detail: `${arRows.length} receivables · ${money(outstanding)} outstanding`,
      search: arRows
        .map(
          (row) =>
            `${clean(row.customer)} ${clean(row.invoiceNumber)} ${clean(row.project)} ${clean(row.projectManagerId)} ${clean(row.invoiceDate)} ${clean(row.dueDate)} ${clean(row.agingBucket)} ${clean(row.status)} ${money(number(row.balance))}`,
        )
        .join(" "),
      target: { screen: "ar" },
    });
    for (const row of arRows) {
      records.push({
        id: `ar-item:${clean(row.id)}`,
        kind: "ar",
        title: `${clean(row.customer) || clean(row.project) || "AR customer"} · ${clean(row.invoiceNumber) || "No document number"}`,
        detail: `${money(number(row.originalAmount))} billed · ${money(number(row.paidAmount))} paid · ${money(number(row.balance))} outstanding · invoice ${clean(row.invoiceDate) || "date unavailable"} · due ${clean(row.dueDate) || "date unavailable"} · ${clean(row.agingBucket) || "No aging bucket"} · PM ${projectManagerNames([clean(row.projectManagerId)]) || "Unassigned"}`,
        search: searchableRow(row),
        target: { screen: "ar" },
      });
    }
  }

  return {
    records,
    arRows,
    taskRows: allowed(taskRows),
    documentRows: allowed(documentRows),
    costRows: allowed(costRows),
    billingRows: allowed(billingRows),
    milestoneRows: allowed(milestoneRows),
    reportRows: allowed(reportRows),
    currentJobRows: authorizedCurrentJobs,
    scopeImportRows: authorizedScopeImports,
  };
}

function dataAnswer(
  question: string,
  records: KnowledgeRecord[],
  activeProjectId: string | undefined,
  metrics: {
    projects: Array<typeof projects.$inferSelect>;
    arRows: Record<string, unknown>[];
    taskRows: Record<string, unknown>[];
    documentRows: Record<string, unknown>[];
    costRows: Record<string, unknown>[];
    billingRows: Record<string, unknown>[];
    milestoneRows: Record<string, unknown>[];
    reportRows: Record<string, unknown>[];
    currentJobRows: Record<string, unknown>[];
    scopeImportRows: Record<string, unknown>[];
    manager: boolean;
  },
  history: ConversationMessage[] = [],
): Answer {
  const carrierGuidance = carrierGuidelineAnswer(
    contextualCarrierQuestion(question, history),
  );
  if (carrierGuidance)
    return {
      ...carrierGuidance,
      sources: [],
      mode: "data",
      exact: true,
    };
  const ranked = rankRecords(records, question, activeProjectId);
  const navigationRequested = asksForNavigation(question);
  const sources = navigationRequested
    ? ranked.slice(0, 4).map(({ record }) => source(record))
    : [];
  const requestedManager = managerFromQuestion(question);
  const requestedSuperintendent = superintendentFromQuestion(question);
  const matchedProject = bestProject(
    question,
    metrics.projects,
    activeProjectId,
  );
  const totalValue = metrics.projects.reduce(
    (sum, project) => sum + project.replacementCost,
    0,
  );
  let answer = "";
  let exact = true;
  const managerProjects = requestedManager
    ? metrics.projects.filter((project) =>
        projectHasManager(project, requestedManager),
      )
    : [];
  const superintendentProjects = requestedSuperintendent
    ? metrics.projects.filter(
        (project) => project.superintendentId === requestedSuperintendent.id,
      )
    : [];
  const scopedProjects = requestedManager
    ? managerProjects
    : matchedProject
      ? [matchedProject]
      : metrics.projects;
  const scopedIds = new Set(scopedProjects.map((project) => project.id));
  const rankedBillingRows = rankDataRows(metrics.billingRows, question, [
    "reference",
    "description",
    "entryType",
  ]);
  const exactBillingRows =
    (rankedBillingRows[0]?.score ?? 0) >= 25
      ? rankedBillingRows
          .filter(
            (item) => item.score >= Math.max(25, rankedBillingRows[0].score - 3),
          )
          .map((item) => item.row)
      : [];
  const scopedBillings = exactBillingRows.length
    ? exactBillingRows
    : metrics.billingRows.filter((row) => scopedIds.has(clean(row.projectId)));
  const normalizedQuestion = normalized(question);
  const exactArInvoiceRows = metrics.manager
    ? metrics.arRows.filter((row) => {
        const invoiceNumber = normalized(row.invoiceNumber);
        return (
          invoiceNumber.length >= 3 && normalizedQuestion.includes(invoiceNumber)
        );
      })
    : [];
  const customerArRows = metrics.manager
    ? matchArCustomerRows(metrics.arRows, question)
    : [];
  const requestedArTerms = arEntityTerms(question);
  const arMatchedProject = requestedArTerms.length
    ? bestProject(question, metrics.projects)
    : matchedProject;
  const today = currentPacificDate();
  const soonThrough = addDays(today, 30);
  const dueSoon = /\b(?:due soon|upcoming|coming due|due next|due within)\b/i.test(
    question,
  );
  const asksAr =
    /\b(?:ar|aging|receivables?|invoices?|owe|owed|owes|owing|outstanding)\b/i.test(question) ||
    /\b(?:(?:amount|balance|remains?) due|due from)\b/i.test(question) ||
    exactArInvoiceRows.length > 0;
  const asksBilling =
    /\b(?:bills?|billed|billings?|paid|payments?)\b/i.test(question) ||
    exactBillingRows.length > 0;
  const asksLookahead = /\b(?:3|three)[ -]?week|look.?ahead\b/i.test(question);
  const asksSchedule = /\b(?:schedule|scheduled|trade|task|look.?ahead|who (?:is|will be) doing|assigned)\b/i.test(
    question,
  );
  const asksProjectDetails = /\b(?:address|job number|claim number|carrier|insurance|status|project manager|pm|superintendent|loss type|start date|details?|information)\b/i.test(
    question,
  );
  const asksCosts = /\b(?:costs?|expense|spent|vendor|subcontractor|materials?)\b/i.test(question);
  const asksMilestones = /\b(?:milestones?|progress|percent complete|completion)\b/i.test(question);
  const asksReports = /\b(?:daily reports?|crew|work(?:\s+was|\s+were)?\s+performed|deliveries|safety|field reports?)\b/i.test(question);
  const asksDocuments = /\b(?:documents?|files?|pdfs?|estimates?|sows?)\b/i.test(
    question,
  );
  const requestedTrade = tradeFromQuestion(question);
  const asksTradeMoneyNow =
    /\b(?:money|amount|budget|funds?|allocated|allotted|allowance|available|spend|value|worth|estimate)\b/i.test(
      question,
    );
  const followUp =
    /^(?:and\b|also\b|what about\b|how about\b|same (?:for|question)\b)/i.test(
      question.trim(),
    );
  const asksTradeMoney =
    asksTradeMoneyNow ||
    (followUp &&
      history
        .filter((message) => message.role === "user")
        .some((message) =>
          /\b(?:money|amount|budget|funds?|allocated|allotted|allowance|available|spend|value|worth|estimate)\b/i.test(
            message.text,
          ),
        ));
  const projectArRows = matchArProjectRows(metrics.arRows, arMatchedProject);
  const specificArRows = filterArRowsByQuestion(
    exactArInvoiceRows.length
      ? exactArInvoiceRows
      : customerArRows.length
        ? customerArRows
        : projectArRows,
    question,
  );
  const unresolvedArEntity =
    asksAr &&
    metrics.manager &&
    requestedArTerms.length > 0 &&
    !requestedManager &&
    exactArInvoiceRows.length === 0 &&
    specificArRows.length === 0;

  if (
    matchedProject &&
    requestedTrade &&
    asksTradeMoney
  ) {
    const projectTasks = metrics.taskRows.filter(
      (row) => clean(row.projectId) === matchedProject.id,
    );
    const tradeTasks = projectTasks.filter((row) =>
      requestedTrade.trade.test(clean(row.trade)),
    );
    if (!tradeTasks.length) {
      answer = `${projectLabel(matchedProject)} does not currently have any estimate scope classified as ${requestedTrade.label}.`;
    } else {
      const tradeNames = [...new Set(tradeTasks.map((row) => clean(row.trade)))]
        .filter(Boolean)
        .sort();
      const scopeValue = tradeTasks.reduce(
        (sum, row) => sum + number(row.budget),
        0,
      );
      const overheadProfit = tradeTasks.reduce(
        (sum, row) => sum + number(row.overheadProfit),
        0,
      );
      const preOverheadProfit = Math.max(0, scopeValue - overheadProfit);
      const tradeCaps = allocateTradeAmounts(
        projectTasks,
        matchedProject.replacementCost * 0.7,
      );
      const fieldAllowance = tradeNames.reduce(
        (sum, trade) => sum + (tradeCaps.get(trade) || 0),
        0,
      );
      const tradeLabel = tradeNames.join(" + ") || requestedTrade.label;
      const estimateAmount =
        overheadProfit > 0.005
          ? `${money(preOverheadProfit)} before O&P (${money(overheadProfit)} O&P; ${money(scopeValue)} total RCV)`
          : `${money(scopeValue)} of imported estimate scope`;
      answer = `${projectLabel(matchedProject)} has ${estimateAmount} assigned to ${tradeLabel} across ${tradeTasks.length} line item${tradeTasks.length === 1 ? "" : "s"}. Under RPM's 70% production policy, ${money(fieldAllowance)} is allotted to that trade for field production. This is the gross trade allowance before recorded material or subcontractor costs.`;
    }
  } else if (
    matchedProject &&
    asksProjectDetails &&
    !asksSchedule &&
    !asksAr &&
    !asksBilling &&
    !asksCosts &&
    !asksMilestones &&
    !asksReports &&
    !asksDocuments &&
    !requestedTrade
  ) {
    const currentJob = metrics.currentJobRows.find(
      (row) => clean(row.projectId) === matchedProject.id,
    );
    const managers = projectManagerNames(matchedProject.projectManagers);
    const superintendent = superintendentName(matchedProject.superintendentId);
    answer = `${projectLabel(matchedProject)} — address: ${matchedProject.address || "not entered"}; claim number: ${matchedProject.claimNumber || "not entered"}; carrier: ${matchedProject.carrier || "not entered"}; status: ${matchedProject.status || "not entered"}; project manager: ${managers || "unassigned"}; superintendent: ${superintendent || "unassigned"}; loss type: ${matchedProject.lossType || "not entered"}; start date: ${matchedProject.targetStart || "not entered"}; valuation: ${money(matchedProject.replacementCost)}; ACV: ${money(matchedProject.actualCashValue)}.${currentJob ? ` Current dashboard progress is ${Math.round(number(currentJob.progress) * 100)}%${clean(currentJob.jobUpdate) ? ` with this update: ${clean(currentJob.jobUpdate)}` : ""}.` : ""}`;
  } else if (
    matchedProject &&
    /\b(value|valuation|worth|contract|rcv|estimate total|estimate value|job total)\b/i.test(question) &&
    !/\b(all|combined|company|total of all)\b/i.test(question)
  ) {
    answer = `${projectLabel(matchedProject)} has a current total job valuation of ${money(matchedProject.replacementCost)}. Its recorded actual cash value is ${money(matchedProject.actualCashValue)}.`;
  } else if (
    requestedManager &&
    /\b(project|job)s?\b/i.test(question) &&
    (/\b(how many|number of|count|list)\b/i.test(question) ||
      /\b(?:what|which)\b.*\b(?:project|job)s?\b/i.test(question))
  ) {
    const value = managerProjects.reduce(
      (sum, project) => sum + project.replacementCost,
      0,
    );
    const jobs = managerProjects
      .map((project) => `${projectLabel(project)} (${money(project.replacementCost)})`)
      .join("\n");
    answer = managerProjects.length
      ? `${requestedManager.name} has ${managerProjects.length} job${managerProjects.length === 1 ? "" : "s"} in RPM with a combined valuation of ${money(value)}:\n${jobs}`
      : `${requestedManager.name} currently has no jobs assigned in the RPM project list.`;
  } else if (
    requestedSuperintendent &&
    /\b(project|job)s?\b/i.test(question) &&
    (/\b(how many|number of|count|list)\b/i.test(question) ||
      /\b(?:what|which)\b.*\b(?:project|job)s?\b/i.test(question))
  ) {
    const value = superintendentProjects.reduce(
      (sum, project) => sum + project.replacementCost,
      0,
    );
    const jobs = superintendentProjects
      .map((project) => `${projectLabel(project)} (${money(project.replacementCost)})`)
      .join("\n");
    answer = superintendentProjects.length
      ? `${requestedSuperintendent.name} has ${superintendentProjects.length} job${superintendentProjects.length === 1 ? "" : "s"} in RPM with a combined valuation of ${money(value)}:\n${jobs}`
      : `${requestedSuperintendent.name} currently has no jobs assigned in the RPM project list.`;
  } else if (unresolvedArEntity) {
    answer = `I could not find an AR customer, project, or invoice matching “${requestedArTerms.join(" ")}.” Check the spelling or include the customer name, job number, address, or invoice number.`;
    exact = false;
  } else if (asksAr && specificArRows.length && !dueSoon) {
    if (!metrics.manager) {
      answer = "AR information is limited to project managers and office users.";
    } else {
      const total = specificArRows.reduce(
        (sum, row) => sum + number(row.balance),
        0,
      );
      const subject =
        (requestedManager
          ? `${requestedManager.name}'s AR`
          : arCustomerLabel(specificArRows[0])) || "The matched customer";
      const details = specificArRows
        .slice(0, 20)
        .map((row) => {
          const data = jsonObject(row.dataJson);
          const workType = clean(data.work_type || data.billing_type);
          const pm = projectManagerNames([clean(row.projectManagerId)]);
          return `${clean(row.invoiceNumber) || "No document number"}: ${money(number(row.originalAmount))} billed, ${money(number(row.paidAmount))} paid, ${money(number(row.balance))} outstanding; invoice ${clean(row.invoiceDate) || "date unavailable"}; due ${clean(row.dueDate) || "date unavailable"}; ${clean(row.agingBucket) || "no aging bucket"}; PM ${pm || "unassigned"}${workType ? `; ${workType}` : ""}`;
        })
        .join("\n");
      answer = `${subject} currently owes ${money(total)} in AR across ${specificArRows.length} invoice${specificArRows.length === 1 ? "" : "s"}.\n${details}`;
    }
  } else if (dueSoon && asksBilling && !asksAr) {
    const unpaid = scopedBillings
      .map((row) => ({
        ...row,
        due: isoDate(row.dueDate),
        remaining: Math.max(
          0,
          number(row.billedAmount) - number(row.paidAmount),
        ),
      }))
      .filter((row) => row.due && row.remaining > 0.005);
    const upcoming = unpaid
      .filter((row) => row.due >= today && row.due <= soonThrough)
      .sort((a, b) => a.due.localeCompare(b.due));
    const overdue = unpaid.filter((row) => row.due < today);
    const projectById = new Map(
      metrics.projects.map((project) => [project.id, project]),
    );
    const subject = requestedManager
      ? requestedManager.name
      : matchedProject
        ? projectLabel(matchedProject)
        : "your accessible projects";
    if (upcoming.length) {
      const total = upcoming.reduce((sum, row) => sum + row.remaining, 0);
      const detail = upcoming
        .map((row) => {
          const project = projectById.get(clean(row.projectId));
          const description =
            clean(row.description) || clean(row.reference) || "Billing";
          return `${project ? projectLabel(project) : "Unknown job"} — ${description}: ${money(row.remaining)} due ${displayDate(row.due)}`;
        })
        .join("\n");
      answer = `${subject} has ${upcoming.length} unpaid billing${upcoming.length === 1 ? "" : "s"} totaling ${money(total)} due in the next 30 days (${displayDate(today)} through ${displayDate(soonThrough)}):\n${detail}`;
    } else {
      const overdueTotal = overdue.reduce(
        (sum, row) => sum + row.remaining,
        0,
      );
      answer = `${subject} has no unpaid billings due in the next 30 days.`;
      if (overdue.length)
        answer += ` There ${overdue.length === 1 ? "is" : "are"} ${overdue.length} overdue billing${overdue.length === 1 ? "" : "s"} totaling ${money(overdueTotal)}.`;
    }
  } else if (dueSoon && asksAr) {
    if (!metrics.manager) {
      answer =
        "AR information is limited to project managers and office users.";
    } else {
      const managerRows = requestedManager
        ? metrics.arRows.filter((row) => {
            const value = normalized(row.projectManagerId);
            if (!value) return false;
            return (
              value === normalized(requestedManager.id) ||
              value.includes(normalized(requestedManager.name)) ||
              normalized(requestedManager.name).includes(value)
            );
          })
        : specificArRows.length
          ? specificArRows
          : metrics.arRows;
      const upcoming = managerRows
        .map((row) => ({
          ...row,
          due: isoDate(row.dueDate),
          remaining: number(row.balance),
        }))
        .filter(
          (row) =>
            row.due >= today &&
            row.due <= soonThrough &&
            row.remaining > 0.005,
        )
        .sort((a, b) => a.due.localeCompare(b.due));
      const subject = requestedManager
        ? `${requestedManager.name}'s AR`
        : "AR";
      if (upcoming.length) {
        const total = upcoming.reduce((sum, row) => sum + row.remaining, 0);
        answer = `${subject} has ${upcoming.length} receivable${upcoming.length === 1 ? "" : "s"} totaling ${money(total)} due in the next 30 days:\n${upcoming
          .map(
            (row) =>
              `${clean(row.customer) || clean(row.project) || "Unknown customer"} — ${clean(row.invoiceNumber) || "No document number"}: ${money(row.remaining)} due ${displayDate(row.due)}`,
          )
          .join("\n")}`;
      } else {
        answer = `${subject} has no outstanding receivables due in the next 30 days.`;
      }
    }
  } else if (
    matchedProject &&
    !/\bmilestones?\b/i.test(question) &&
    (asksSchedule ||
      (requestedTrade && /\b(?:when|start|finish|date|status|who)\b/i.test(question)))
  ) {
    const projectTasks = metrics.taskRows.filter(
      (row) => clean(row.projectId) === matchedProject.id,
    );
    const windowFinish = addDays(today, 20);
    const relevant = projectTasks.filter((row) => {
      if (requestedTrade && !requestedTrade.trade.test(clean(row.trade)))
        return false;
      if (!asksLookahead) return true;
      const start = isoDate(row.plannedStart);
      const finish = isoDate(row.plannedFinish) || start;
      return Boolean(start && start <= windowFinish && finish >= today);
    });
    const groups = new Map<
      string,
      { start: string; finish: string; statuses: string[]; assigned: Set<string> }
    >();
    for (const row of relevant) {
      const trade = clean(row.trade) || "General";
      const start = isoDate(row.plannedStart);
      const finish = isoDate(row.plannedFinish) || start;
      const group = groups.get(trade) || {
        start,
        finish,
        statuses: [],
        assigned: new Set<string>(),
      };
      if (start && (!group.start || start < group.start)) group.start = start;
      if (finish && (!group.finish || finish > group.finish)) group.finish = finish;
      group.statuses.push(clean(row.status) || "Not Started");
      if (clean(row.assignedTo)) group.assigned.add(clean(row.assignedTo));
      groups.set(trade, group);
    }
    const lines = [...groups.entries()]
      .sort(([, left], [, right]) => left.start.localeCompare(right.start))
      .map(([trade, group]) => {
        const complete = group.statuses.filter((status) => status === "Complete").length;
        return `${trade}: ${group.start || "no start"}–${group.finish || "no finish"}; ${complete}/${group.statuses.length} complete; ${[...group.assigned].join(", ") || "unassigned"}`;
      });
    if (lines.length) {
      answer = `${projectLabel(matchedProject)} ${asksLookahead ? `has ${lines.length} trade${lines.length === 1 ? "" : "s"} in the current 21-day look-ahead (${today} through ${windowFinish})` : `has ${lines.length} matching scheduled trade${lines.length === 1 ? "" : "s"}`}:
${lines.join("\n")}`;
    } else {
      answer = `${projectLabel(matchedProject)} has no ${requestedTrade ? requestedTrade.label : "scheduled work"}${asksLookahead ? ` in the current 21-day look-ahead (${today} through ${windowFinish})` : " matching that request"}.`;
    }
  } else if (
    /\b(how many|number of|count)\b.*\b(project|job)s?\b/i.test(question)
  ) {
    answer = `You can access ${metrics.projects.length} project${metrics.projects.length === 1 ? "" : "s"} with a combined contract value of ${money(totalValue)}.`;
  } else if (
    /\b(total|combined).*\b(value|valuation|contract)\b/i.test(question)
  ) {
    answer = `The combined contract value of your accessible projects is ${money(totalValue)} across ${metrics.projects.length} jobs.`;
  } else if (asksCosts) {
    const rows = matchedProject
      ? metrics.costRows.filter(
          (row) => clean(row.projectId) === matchedProject.id,
        )
      : metrics.costRows;
    const net = rows.reduce((sum, row) => {
      const amount = number(row.amount);
      return sum + (clean(row.costType) === "Credit" ? -Math.abs(amount) : amount);
    }, 0);
    const details = rows
      .slice(0, 15)
      .map(
        (row) =>
          `${clean(row.costType) || "Cost"}: ${money(number(row.amount))} · ${clean(row.trade) || "No trade"} · ${clean(row.vendor) || "No vendor"} · ${clean(row.description) || "No description"} · ${clean(row.costDate) || "No date"}`,
      )
      .join("\n");
    answer = `${matchedProject ? projectLabel(matchedProject) : "Your accessible projects"} ${rows.length === 1 ? "has" : "have"} ${rows.length} recorded cost entr${rows.length === 1 ? "y" : "ies"} with ${money(net)} net cost${details ? `:\n${details}` : "."}`;
  } else if (asksMilestones && !asksBilling) {
    const rows = matchedProject
      ? metrics.milestoneRows.filter(
          (row) => clean(row.projectId) === matchedProject.id,
        )
      : metrics.milestoneRows;
    const details = rows
      .slice(0, 20)
      .map(
        (row) =>
          `${clean(row.title) || clean(row.trade) || "Milestone"}: ${clean(row.status) || "No status"}; target ${clean(row.targetDate) || "not set"}${clean(row.notes) ? `; ${clean(row.notes)}` : ""}`,
      )
      .join("\n");
    answer = `${matchedProject ? projectLabel(matchedProject) : "Your accessible projects"} ${rows.length === 1 ? "has" : "have"} ${rows.length} milestone${rows.length === 1 ? "" : "s"}${details ? `:\n${details}` : "."}`;
  } else if (asksReports) {
    const rows = matchedProject
      ? metrics.reportRows.filter(
          (row) => clean(row.projectId) === matchedProject.id,
        )
      : metrics.reportRows;
    const details = rows
      .slice(0, 12)
      .map(
        (row) =>
          `${clean(row.reportDate) || "Undated"}: ${number(row.crewCount)} crew; ${clean(row.workPerformed) || "No work description"}; issues: ${clean(row.issues) || "none"}; safety ${number(row.safetyClear) ? "clear" : "flagged"}`,
      )
      .join("\n");
    answer = `${matchedProject ? projectLabel(matchedProject) : "Your accessible projects"} ${rows.length === 1 ? "has" : "have"} ${rows.length} daily report${rows.length === 1 ? "" : "s"}${details ? `:\n${details}` : "."}`;
  } else if (/\b(ar|aging|receivables?|owed|outstanding)\b/i.test(question)) {
    if (!metrics.manager) {
      answer =
        "AR information is limited to project managers and office users. I can still help with the jobs assigned to you.";
    } else {
      const rows = requestedManager
        ? metrics.arRows.filter((row) => {
            const value = normalized(row.projectManagerId);
            return (
              value === normalized(requestedManager.id) ||
              value.includes(normalized(requestedManager.name))
            );
          })
        : specificArRows.length
          ? specificArRows
          : metrics.arRows;
      const total = rows.reduce((sum, row) => sum + number(row.balance), 0);
      answer = `${requestedManager ? `${requestedManager.name}'s AR` : "RPM"} currently shows ${money(total)} outstanding across ${rows.length} AR entr${rows.length === 1 ? "y" : "ies"}.`;
    }
  } else if (asksBilling) {
    const billed = scopedBillings.reduce(
      (sum, row) => sum + number(row.billedAmount),
      0,
    );
    const paid = scopedBillings.reduce(
      (sum, row) => sum + number(row.paidAmount),
      0,
    );
    const subject = requestedManager
      ? requestedManager.name
      : matchedProject
        ? projectLabel(matchedProject)
        : "Your accessible jobs";
    const details = scopedBillings
      .slice(0, 20)
      .map(
        (row) =>
          `${clean(row.description) || clean(row.reference) || "Billing"}: ${money(number(row.billedAmount))} billed, ${money(number(row.paidAmount))} paid, ${money(Math.max(0, number(row.billedAmount) - number(row.paidAmount)))} remaining; issued ${clean(row.issueDate) || "date unavailable"}; due ${clean(row.dueDate) || "date unavailable"}`,
      )
      .join("\n");
    answer = `${subject}: ${money(billed)} billed, ${money(paid)} paid, and ${money(Math.max(0, billed - paid))} remaining across ${scopedBillings.length} billing entr${scopedBillings.length === 1 ? "y" : "ies"}${details ? `:\n${details}` : "."}`;
  } else if (asksDocuments) {
    const rows = matchedProject
      ? metrics.documentRows.filter(
          (row) => clean(row.projectId) === matchedProject.id,
        )
      : metrics.documentRows;
    const details = rows
      .slice(0, 20)
      .map(
        (row) =>
          `${clean(row.category) || "Other"}: ${clean(row.title) || clean(row.fileName) || "Unnamed document"} (${clean(row.fileName) || "no filename"}), uploaded ${clean(row.uploadedAt) || "date unavailable"}`,
      )
      .join("\n");
    answer = `${matchedProject ? projectLabel(matchedProject) : "Your accessible projects"} ${rows.length === 1 ? "has" : "have"} ${rows.length} stored document${rows.length === 1 ? "" : "s"}${details ? `:\n${details}` : "."}`;
  } else if (/\b(scope|task|trade|schedule|look.?ahead)\b/i.test(question)) {
    const rows = matchedProject
      ? metrics.taskRows.filter(
          (row) => clean(row.projectId) === matchedProject.id,
        )
      : metrics.taskRows;
    const complete = rows.filter(
      (row) => clean(row.status) === "Complete",
    ).length;
    answer = `${matchedProject ? projectLabel(matchedProject) : "Your accessible schedules"} contain${matchedProject ? "s" : ""} ${rows.length} scope and schedule item${rows.length === 1 ? "" : "s"}, with ${complete} marked complete and ${rows.length - complete} remaining.`;
  } else if (ranked.length) {
    const threshold = Math.max(4, ranked[0].score - 4);
    const directMatches = ranked
      .filter((item) => item.score >= threshold)
      .slice(0, 8)
      .map(({ record }) => {
      const detail = clean(record.detail);
      return detail ? `${record.title}: ${detail}` : record.title;
    });
    answer = `RPM found ${directMatches.length} matching record${directMatches.length === 1 ? "" : "s"}:\n${directMatches.join("\n")}`;
    exact = ranked[0].score >= 4;
  } else {
    answer =
      "I could not find a close match in the RPM data you are authorized to view. Try including a project name, job number, address, trade, invoice, document type, or status.";
    exact = false;
  }
  return { answer, sources, mode: "data", exact };
}

async function aiAnswer(
  apiKey: string,
  question: string,
  ranked: Array<{ record: KnowledgeRecord; score: number }>,
  fallback: Answer,
  navigationRequested: boolean,
) {
  const context = ranked.slice(0, 80).map(({ record }) => ({
    id: record.id,
    kind: record.kind,
    title: record.title,
    detail: record.detail,
    target: record.target,
  }));
  if (!context.length) return fallback;
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      authorization: `Bearer ${apiKey}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: "gpt-5.6",
      store: false,
      max_output_tokens: 900,
      input: [
        {
          role: "system",
          content:
            "You are Hank, the concise internal data assistant for Rhino Project Management (RPM). Give the direct factual answer first. Answer only from the supplied authorized RPM records and never invent a fact. If the records do not support the answer, say so. Return record IDs only when the user explicitly asks to open, navigate to, locate, or show where the information is. Do not expose implementation details.",
        },
        {
          role: "user",
          content: `Question: ${question}\n\nAuthorized RPM records:\n${JSON.stringify(context)}`,
        },
      ],
      text: {
        format: {
          type: "json_schema",
          name: "rhino_ai_answer",
          strict: true,
          schema: {
            type: "object",
            additionalProperties: false,
            properties: {
              answer: { type: "string" },
              recordIds: {
                type: "array",
                maxItems: 4,
                items: { type: "string" },
              },
            },
            required: ["answer", "recordIds"],
          },
        },
      },
    }),
  });
  if (!response.ok) return fallback;
  const payload = (await response.json()) as {
    output_text?: string;
    output?: Array<{ content?: Array<{ type?: string; text?: string }> }>;
  };
  const outputText =
    payload.output_text ||
    payload.output
      ?.flatMap((item) => item.content || [])
      .find((item) => item.type === "output_text")?.text ||
    "";
  if (!outputText) return fallback;
  const parsed = JSON.parse(outputText) as {
    answer?: string;
    recordIds?: string[];
  };
  const byId = new Map(context.map((item) => [item.id, item]));
  const selected = (parsed.recordIds || [])
    .map((id) => byId.get(id))
    .filter(Boolean)
    .map((item) => {
      const record = ranked.find(
        ({ record }) => record.id === item!.id,
      )?.record;
      return record ? source(record) : null;
    })
    .filter((item): item is Source => Boolean(item));
  return {
    answer: clean(parsed.answer) || fallback.answer,
    sources: navigationRequested
      ? selected.length
        ? selected
        : fallback.sources
      : [],
    mode: "ai" as const,
    exact: false,
  };
}

const OFFICIAL_CARRIER_DOMAINS = [
  "statefarm.com",
  "b2b.statefarm.com",
  "nationwide.com",
  "ace.aaa.com",
  "csaa-insurance.aaa.com",
  "mercuryinsurance.com",
];

const officialPageCache = new Map<
  string,
  { checkedAt: number; text: string }
>();

function decodeWebText(value: string) {
  return value
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&ndash;|&#8211;/gi, "–")
    .replace(/&mdash;|&#8212;/gi, "—")
    .replace(/&#(\d+);/g, (_, code: string) =>
      String.fromCharCode(Number(code)),
    )
    .replace(/\s+/g, " ")
    .trim();
}

function officialFetchUrl(url: string) {
  if (
    url.includes("ace.aaa.com/") &&
    url.endsWith(".html")
  )
    return url.replace(/\.html$/, ".model.json");
  return url;
}

async function readOfficialPage(reference: CarrierReference) {
  const url = officialFetchUrl(reference.url);
  if (url.toLowerCase().endsWith(".pdf")) return "";
  const cached = officialPageCache.get(url);
  if (cached && Date.now() - cached.checkedAt < 30 * 60 * 1000)
    return cached.text;
  const response = await fetch(url, {
    headers: {
      accept: "text/html,application/json;q=0.9,text/plain;q=0.8",
      "user-agent": "Rhino-Project-Management/1.0",
    },
    signal: AbortSignal.timeout(4500),
  });
  if (!response.ok) return "";
  const text = decodeWebText((await response.text()).slice(0, 700_000));
  officialPageCache.set(url, { checkedAt: Date.now(), text });
  return text;
}

function relevantOfficialPassages(question: string, text: string) {
  const questionTokens = tokens(question).filter(
    (token) =>
      token.length > 3 &&
      !["nationwide", "mercury", "insurance", "state", "farm"].includes(token),
  );
  return text
    .split(/(?<=[.!?])\s+|\s+(?=[A-Z][A-Za-z ]{2,40}:)/)
    .map((passage) => clean(passage))
    .filter((passage) => passage.length >= 55 && passage.length <= 480)
    .map((passage) => {
      const value = passage.toLowerCase();
      const score = questionTokens.reduce(
        (sum, token) => sum + (value.includes(token) ? 2 : 0),
        0,
      );
      return { passage, score };
    })
    .filter(({ score }) => score >= 2)
    .sort((a, b) => b.score - a.score)
    .slice(0, 2)
    .map(({ passage }) => passage);
}

async function supplementWithOfficialPages(
  question: string,
  fallback: Answer,
) {
  const references = carrierOfficialReferences(question);
  const pages = await Promise.allSettled(
    references.slice(0, 5).map(async (reference) => ({
      reference,
      text: await readOfficialPage(reference),
    })),
  );
  const matches = pages
    .flatMap((result) =>
      result.status === "fulfilled" && result.value.text
        ? relevantOfficialPassages(question, result.value.text).map(
            (passage) => ({
              passage,
              reference: result.value.reference,
            }),
          )
        : [],
    )
    .slice(0, 2);
  if (!matches.length) return fallback;
  const liveText = matches
    .map(
      ({ passage, reference }) =>
        `${reference.label}: ${passage}`,
    )
    .join("\n");
  return {
    ...fallback,
    answer: `${fallback.answer}\n\nLive official-source check\n${liveText}`,
  };
}

async function carrierWebSearchAnswer(
  apiKey: string,
  question: string,
  fallback: Answer,
) {
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      authorization: `Bearer ${apiKey}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: "gpt-5.6",
      store: false,
      max_output_tokens: 1400,
      tools: [
        {
          type: "web_search",
          filters: { allowed_domains: OFFICIAL_CARRIER_DOMAINS },
          external_web_access: true,
        },
      ],
      tool_choice: "required",
      include: ["web_search_call.action.sources"],
      input: [
        {
          role: "system",
          content:
            "You are Hank, Rhino Restores' property-repair estimating assistant. Research only official PROPERTY-claim material from the allowed carrier domains. Never use auto-claim or collision supplement guidance. Give a direct answer first. Identify the specific repair operation, quantities, documentation, and supplement handling the public source actually supports. Clearly distinguish published carrier requirements from estimator support recommendations and claim-specific approval. Never invent an Xactimate code, allowance, coverage decision, or universal approval rule. If no exact public line-item rule exists, say that plainly and explain the evidence an estimator should submit. Keep the answer practical and concise.",
        },
        {
          role: "user",
          content: `Question: ${question}\n\nExisting researched answer to preserve unless official live sources support a more specific statement:\n${fallback.answer}`,
        },
      ],
    }),
  });
  if (!response.ok) return fallback;
  const payload = (await response.json()) as {
    output_text?: string;
    output?: Array<{ content?: Array<{ type?: string; text?: string }> }>;
  };
  const outputText =
    payload.output_text ||
    payload.output
      ?.flatMap((item) => item.content || [])
      .find((item) => item.type === "output_text")?.text ||
    "";
  return outputText
    ? { ...fallback, answer: outputText, mode: "ai" as const }
    : fallback;
}

async function nationwideContractorDocumentAnswer(
  apiKey: string,
  question: string,
  matches: NationwideGuidelineMatch[],
  fallback: Answer,
) {
  if (!matches.length) return fallback;
  const context = matches.map((match) => ({
    documentId: match.documentId,
    program: match.program,
    title: match.title,
    revision: match.revision,
    page: match.page,
    text: match.text,
  }));
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      authorization: `Bearer ${apiKey}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: "gpt-5.6",
      store: false,
      max_output_tokens: 1400,
      input: [
        {
          role: "system",
          content:
            "You are Hank, Rhino Restores' estimating assistant. Answer the user's Nationwide contractor-guideline question from only the supplied private Nationwide contractor-instruction pages. Give the direct, practical answer first. Identify which Nationwide program the rule applies to, because thresholds and estimating rules differ by program. Never invent or infer an Xactimate selector, allowance, coverage decision, or approval. If the pages do not state the requested specific rule or line item, say that plainly; then, only if useful, give a separately labeled estimator recommendation based on the documents without presenting it as Nationwide policy. Do not discuss unrelated RPM project data. Do not quote long passages. Return the source document ID and page for every material claim. The written assignment, issued policy, state law, and handling adjuster's direction control the individual claim.",
        },
        {
          role: "user",
          content: `Question: ${question}\n\nAuthorized Nationwide contractor-instruction pages:\n${JSON.stringify(context)}`,
        },
      ],
      text: {
        format: {
          type: "json_schema",
          name: "nationwide_contractor_guideline_answer",
          strict: true,
          schema: {
            type: "object",
            additionalProperties: false,
            properties: {
              answer: { type: "string" },
              citations: {
                type: "array",
                minItems: 1,
                maxItems: 5,
                items: {
                  type: "object",
                  additionalProperties: false,
                  properties: {
                    documentId: { type: "string" },
                    page: { type: "integer" },
                  },
                  required: ["documentId", "page"],
                },
              },
            },
            required: ["answer", "citations"],
          },
        },
      },
    }),
  });
  if (!response.ok) return fallback;
  const payload = (await response.json()) as {
    output_text?: string;
    output?: Array<{ content?: Array<{ type?: string; text?: string }> }>;
  };
  const outputText =
    payload.output_text ||
    payload.output
      ?.flatMap((item) => item.content || [])
      .find((item) => item.type === "output_text")?.text ||
    "";
  if (!outputText) return fallback;
  const parsed = JSON.parse(outputText) as {
    answer?: string;
    citations?: Array<{ documentId?: string; page?: number }>;
  };
  const bySource = new Map(
    matches.map((match) => [
      `${match.documentId}:${match.page}`,
      match,
    ]),
  );
  const cited = (parsed.citations || [])
    .map((citation) =>
      bySource.get(`${clean(citation.documentId)}:${number(citation.page)}`),
    )
    .filter((match): match is NationwideGuidelineMatch => Boolean(match));
  const sources = (cited.length ? cited : matches.slice(0, 2)).filter(
    (match, index, values) =>
      values.findIndex(
        (candidate) =>
          candidate.documentId === match.documentId &&
          candidate.page === match.page,
      ) === index,
  );
  const sourceText = sources
    .map((match) => `• ${match.citation}`)
    .join("\n");
  return {
    ...fallback,
    answer: `${clean(parsed.answer) || fallback.answer}\n\nNationwide contractor-instruction sources\n${sourceText}`,
    references: [],
    liveLookupRecommended: false,
    mode: "ai" as const,
    exact: true,
  };
}

export async function POST(request: Request) {
  try {
    const access = await requireAppUser();
    if (access.error) return access.error;
    const body = (await request.json()) as {
      question?: string;
      activeProjectId?: string;
      history?: Array<{ role?: string; text?: string }>;
    };
    const question = clean(body.question).slice(0, 700);
    if (!question)
      return Response.json(
        { error: "Ask Hank a question first." },
        { status: 400 },
      );

    const db = await getDb();
    const allProjects = await db
      .select()
      .from(projects)
      .orderBy(desc(projects.importedAt));
    const allowedIds = await accessibleProjectIds(access);
    const allowedProjects = allowedIds
      ? allProjects.filter((project) => allowedIds.has(project.id))
      : allProjects;
    const manager = isManagerRole(access.profile.role);
    const knowledge = await buildKnowledge(allowedProjects, manager);
    const history: ConversationMessage[] = Array.isArray(body.history)
      ? body.history
          .slice(-8)
          .map((message) => ({
            role: message.role === "assistant" ? "assistant" : "user",
            text: clean(message.text).slice(0, 700),
          }))
          .filter((message) => message.text)
      : [];
    const contextualProjectId =
      bestProject(question, allowedProjects)?.id ||
      conversationProjectId(history, allowedProjects) ||
      body.activeProjectId;
    const carrierQuestion = contextualCarrierQuestion(question, history);
    const fallback = dataAnswer(
      question,
      knowledge.records,
      contextualProjectId,
      {
        projects: allowedProjects,
        arRows: knowledge.arRows,
        taskRows: knowledge.taskRows,
        documentRows: knowledge.documentRows,
        costRows: knowledge.costRows,
        billingRows: knowledge.billingRows,
        milestoneRows: knowledge.milestoneRows,
        reportRows: knowledge.reportRows,
        currentJobRows: knowledge.currentJobRows,
        scopeImportRows: knowledge.scopeImportRows,
        manager,
      },
      history,
    );
    const ranked = rankRecords(
      knowledge.records,
      question,
      contextualProjectId,
    );
    const { env } = await import("cloudflare:workers");
    const apiKey = clean(
      (env as unknown as Record<string, unknown>).OPENAI_API_KEY,
    );
    let answer = fallback;
    const nationwideMatches = isNationwideContractorGuidelineQuestion(
      carrierQuestion,
    )
      ? retrieveNationwideGuidelines(carrierQuestion)
      : [];
    if (nationwideMatches.length) {
      const privateFallback = nationwideGuidelineFallback(
        carrierQuestion,
        nationwideMatches,
      );
      const groundedFallback: Answer = privateFallback
        ? {
            ...fallback,
            answer: privateFallback,
            references: [],
            liveLookupRecommended: false,
            exact: true,
          }
        : fallback;
      answer = apiKey
        ? await nationwideContractorDocumentAnswer(
            apiKey,
            carrierQuestion,
            nationwideMatches,
            groundedFallback,
          ).catch(() => groundedFallback)
        : groundedFallback;
    } else if (fallback.liveLookupRecommended) {
      answer = apiKey
        ? await carrierWebSearchAnswer(apiKey, question, fallback).catch(
            () => supplementWithOfficialPages(question, fallback),
          )
        : await supplementWithOfficialPages(question, fallback).catch(
            () => fallback,
          );
    } else if (apiKey && !fallback.exact) {
      answer = await aiAnswer(
        apiKey,
        question,
        ranked,
        fallback,
        asksForNavigation(question),
      ).catch(() => fallback);
    }
    return Response.json({
      answer: answer.answer,
      sources: answer.sources,
      references: answer.references,
      mode: answer.mode,
      exact: answer.exact,
      assistant: "Hank",
      scope: manager ? "All authorized RPM data" : "Assigned projects only",
    });
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Hank could not read RPM data",
      },
      { status: 500 },
    );
  }
}

export const __rhinoAiTest = {
  allocateTradeAmounts,
  arEntityTerms,
  asksForNavigation,
  bestProject,
  conversationProjectId,
  dataAnswer,
  managerFromQuestion,
  matchArCustomerRows,
  rankDataRows,
  superintendentFromQuestion,
  tradeFromQuestion,
};
