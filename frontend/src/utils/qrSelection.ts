/**
 * Pure, duplicate-free selection helpers for multi-page bulk QR/label selection.
 */

export function dedupeSelectionKeys(keys: readonly string[]): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  for (const raw of keys) {
    const key = String(raw || '').trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(key);
  }
  return result;
}

export function toggleSelectionKey(
  selectedKeys: readonly string[],
  targetKey: string,
  checked?: boolean,
): string[] {
  const key = String(targetKey || '').trim();
  if (!key) return dedupeSelectionKeys(selectedKeys);
  const current = dedupeSelectionKeys(selectedKeys);
  const exists = current.includes(key);
  const shouldSelect = checked !== undefined ? checked : !exists;
  if (shouldSelect) {
    return exists ? current : [...current, key];
  }
  return current.filter((k) => k !== key);
}

export function mergeSelectionKeys(
  selectedKeys: readonly string[],
  keysToAdd: readonly string[],
): string[] {
  return dedupeSelectionKeys([...selectedKeys, ...keysToAdd]);
}

export function removeSelectionKeys(
  selectedKeys: readonly string[],
  keysToRemove: readonly string[],
): string[] {
  const removeSet = new Set(dedupeSelectionKeys(keysToRemove));
  return dedupeSelectionKeys(selectedKeys).filter((k) => !removeSet.has(k));
}

export interface SelectionPageMetrics {
  selectedCountOnScope: number;
  allSelectedOnScope: boolean;
  someSelectedOnScope: boolean;
}

export function computeSelectionMetrics(
  eligibleScopeKeys: readonly string[],
  selectedKeys: readonly string[],
): SelectionPageMetrics {
  const scope = dedupeSelectionKeys(eligibleScopeKeys);
  if (scope.length === 0) {
    return { selectedCountOnScope: 0, allSelectedOnScope: false, someSelectedOnScope: false };
  }
  const selectedSet = new Set(dedupeSelectionKeys(selectedKeys));
  let selectedCountOnScope = 0;
  for (const k of scope) {
    if (selectedSet.has(k)) selectedCountOnScope += 1;
  }
  return {
    selectedCountOnScope,
    allSelectedOnScope: selectedCountOnScope === scope.length,
    someSelectedOnScope: selectedCountOnScope > 0 && selectedCountOnScope < scope.length,
  };
}
