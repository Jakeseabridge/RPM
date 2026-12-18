export const SUPERINTENDENTS = [
  { id: "sergio-olivas", name: "Sergio Olivas" },
  { id: "edgar-vasquez", name: "Edgar Vasquez" },
  { id: "jose-castro", name: "Jose Castro" },
  { id: "joe-aguilera", name: "Joe Aguilera" },
] as const;

export function superintendentName(id?: string | null) {
  return SUPERINTENDENTS.find(superintendent => superintendent.id === id)?.name ?? "Unassigned";
}

export function superintendentIdForDisplayName(displayName?: string | null) {
  const normalized = displayName?.trim().toLowerCase();
  return SUPERINTENDENTS.find(superintendent => superintendent.name.toLowerCase() === normalized)?.id ?? "";
}

export function isSuperintendentId(id?: string | null) {
  return SUPERINTENDENTS.some(superintendent => superintendent.id === id);
}
