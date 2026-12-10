import contract from '../tables-contract.json' with { type: 'json' };

export const TABLES_CONTRACT = contract;

export const BASE_TABLE_COUNT =
  contract.legacyTableCount + contract.extraTables.length + contract.dungeonTables.length;

export const PLAN_B_TOTAL_TABLES =
  BASE_TABLE_COUNT + contract.planB.overlayTables.length + contract.planB.tables.length;

export const TOTAL_TABLE_COUNT = PLAN_B_TOTAL_TABLES + contract.worldExt.tables.length;

export const NEW_TABLE_NAMES: readonly string[] = [
  ...contract.extraTables,
  ...contract.dungeonTables,
  ...contract.planB.overlayTables,
  ...contract.planB.tables,
  ...contract.worldExt.tables,
].sort();
