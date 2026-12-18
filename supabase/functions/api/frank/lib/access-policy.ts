export const BOOTSTRAP_OWNER_EMAIL = "jacob@haggertybuilds.com";

export const APP_ROLES = [
  "Office Admin",
  "Operations Manager",
  "Project Manager",
  "Superintendent",
  "Field Crew",
] as const;

export type AppRole = (typeof APP_ROLES)[number];

export const MANAGER_ROLES = new Set<AppRole>([
  "Office Admin",
  "Operations Manager",
  "Project Manager",
]);

export function isBootstrapOwner(email: string) {
  return email.trim().toLowerCase() === BOOTSTRAP_OWNER_EMAIL;
}

export function isManagerRole(role: string): role is AppRole {
  return MANAGER_ROLES.has(role as AppRole);
}

export function initialUserState(email: string) {
  return isBootstrapOwner(email)
    ? { role: "Office Admin" as const, active: true }
    : { role: "Field Crew" as const, active: false };
}
