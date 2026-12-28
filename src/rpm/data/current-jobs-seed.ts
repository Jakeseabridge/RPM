/**
 * Import shape retained for the Current Jobs workbook parser.
 *
 * Production customer records intentionally do not live in source control.
 * They are created through the dashboard or imported from an authorized
 * workbook and remain in the hosted database.
 */
export type SeedCurrentJob = {
  projectManagers: string[];
  superintendentId: string;
  clientName: string;
  valuation: number;
  progress: number;
  jobUpdate: string;
  lod: string;
  supplementNeeded: string;
  changeOrder: string;
  paymentType: string;
  location: string;
  priority: string;
  sourceKey: string;
};
