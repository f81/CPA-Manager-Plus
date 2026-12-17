import type { ProviderKind, ProviderRow } from './rowData';

export type ProviderSortOption = 'priority' | 'name' | 'recent-success';
export type ProviderSortDirection = 'asc' | 'desc';
export type ProviderKindFilter = ProviderKind | 'all';

export interface FilterSortProviderRowsOptions {
  kind?: ProviderKindFilter;
  searchText?: string;
  selectedModels?: ReadonlySet<string>;
  sortOption?: ProviderSortOption;
  sortDirection?: ProviderSortDirection;
}

const getPriority = (row: ProviderRow) =>
  typeof row.priority === 'number' && Number.isFinite(row.priority) ? row.priority : 0;

const applyDirection = (value: number, direction: ProviderSortDirection) =>
  direction === 'desc' ? -value : value;

const matchesKind = (row: ProviderRow, kind: ProviderKindFilter) =>
  kind === 'all' || row.kind === kind;

const matchesSearch = (row: ProviderRow, searchText: string) =>
  !searchText || row.haystack.includes(searchText);

const matchesSelectedModels = (row: ProviderRow, selectedModels: ReadonlySet<string>) => {
  if (selectedModels.size === 0) return true;
  return row.modelNames.some((name) => selectedModels.has(name));
};

const getUsageStatsCoverageRank = (row: ProviderRow): number => {
  switch (row.usageStatsCoverage) {
    case 'full':
      return 0;
    case 'partial':
      return 1;
    case 'unavailable':
    default:
      return 2;
  }
};

const compareRows = (
  left: ProviderRow,
  right: ProviderRow,
  sortOption: ProviderSortOption,
  sortDirection: ProviderSortDirection
): number => {
  switch (sortOption) {
    case 'name': {
      const diff = left.sortName.localeCompare(right.sortName);
      if (diff !== 0) return applyDirection(diff, sortDirection);
      break;
    }
    case 'recent-success': {
      // Keep complete statistics ahead of partial/unknown statistics regardless
      // of sort direction. A keyless provider with unavailable accounting must
      // never be treated as a real numeric zero.
      const coverageDiff = getUsageStatsCoverageRank(left) - getUsageStatsCoverageRank(right);
      if (coverageDiff !== 0) return coverageDiff;
      const diff = left.recentSuccess - right.recentSuccess;
      if (diff !== 0) return applyDirection(diff, sortDirection);
      const nameDiff = left.sortName.localeCompare(right.sortName);
      if (nameDiff !== 0) return applyDirection(nameDiff, sortDirection);
      break;
    }
    case 'priority':
    default: {
      const diff = getPriority(left) - getPriority(right);
      if (diff !== 0) return applyDirection(diff, sortDirection);
      break;
    }
  }
  return 0;
};

/**
 * Filter and sort the row set uniformly.
 * Disabled configs always sort after enabled configs; each group uses the same sort rules
 * (unlike the old Codex section where the disabled group preserved source order, disabled rows are sorted here too for consistency).
 * Ties keep original order (the kind dimension is stable in buildProviderRows concatenation order).
 */
export function filterAndSortProviderRows(
  rows: ProviderRow[],
  {
    kind = 'all',
    searchText = '',
    selectedModels = new Set<string>(),
    sortOption = 'priority',
    sortDirection = 'desc',
  }: FilterSortProviderRowsOptions = {}
): ProviderRow[] {
  const normalizedSearch = searchText.trim().toLowerCase();
  const filtered = rows.filter(
    (row) =>
      matchesKind(row, kind) &&
      matchesSearch(row, normalizedSearch) &&
      matchesSelectedModels(row, selectedModels)
  );

  const sourceOrder = new Map(filtered.map((row, index) => [row.key, index]));
  const byStableOrder = (left: ProviderRow, right: ProviderRow) =>
    (sourceOrder.get(left.key) ?? 0) - (sourceOrder.get(right.key) ?? 0);

  const sortGroup = (group: ProviderRow[]) =>
    [...group].sort((left, right) => {
      const diff = compareRows(left, right, sortOption, sortDirection);
      if (diff !== 0) return diff;
      return byStableOrder(left, right);
    });

  const enabled = filtered.filter((row) => row.enabled);
  const disabled = filtered.filter((row) => !row.enabled);

  return [...sortGroup(enabled), ...sortGroup(disabled)];
}
