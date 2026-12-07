import { describe, it, expect } from 'vitest';
import {
  computeSelectionMetrics,
  dedupeSelectionKeys,
  mergeSelectionKeys,
  removeSelectionKeys,
  toggleSelectionKey,
} from '../src/utils/qrSelection';

describe('Bulk QR Selection Utilities', () => {
  it('prevents duplicate UIDs while preserving insertion order', () => {
    const deduped = dedupeSelectionKeys([
      'PRT-2026-000001',
      'PRT-2026-000002',
      'PRT-2026-000001',
      '  PRT-2026-000002  ',
      '',
      '   ',
      'PRT-2026-000003',
    ]);
    expect(deduped).toEqual([
      'PRT-2026-000001',
      'PRT-2026-000002',
      'PRT-2026-000003',
    ]);
  });

  it('toggles single keys cleanly without adding duplicates', () => {
    let selected = toggleSelectionKey([], 'UID-1', true);
    selected = toggleSelectionKey(selected, 'UID-1', true);
    selected = toggleSelectionKey(selected, 'UID-2', true);
    expect(selected).toEqual(['UID-1', 'UID-2']);

    selected = toggleSelectionKey(selected, 'UID-1', false);
    expect(selected).toEqual(['UID-2']);
  });

  it('preserves prior page selections when selecting or deselecting another page', () => {
    const page1 = ['UID-01', 'UID-02', 'UID-03'];
    const page2 = ['UID-04', 'UID-05'];

    // User selects UID-01 on page 1, navigates to page 2 and selects all on page 2
    let selected = toggleSelectionKey([], 'UID-01', true);
    selected = mergeSelectionKeys(selected, page2);
    expect(selected).toEqual(['UID-01', 'UID-04', 'UID-05']);

    // Selecting all results across both pages merges without duplicates
    const allResults = mergeSelectionKeys(selected, [...page1, ...page2]);
    expect(allResults).toEqual(['UID-01', 'UID-04', 'UID-05', 'UID-02', 'UID-03']);

    // Deselecting only page 2 preserves page 1 items
    const afterPage2Clear = removeSelectionKeys(allResults, page2);
    expect(afterPage2Clear).toEqual(['UID-01', 'UID-02', 'UID-03']);
  });

  it('computes master checkbox checked and indeterminate states accurately', () => {
    const pageScope = ['UID-1', 'UID-2', 'UID-3'];

    expect(computeSelectionMetrics(pageScope, [])).toEqual({
      selectedCountOnScope: 0,
      allSelectedOnScope: false,
      someSelectedOnScope: false,
    });

    expect(computeSelectionMetrics(pageScope, ['UID-2', 'UID-99'])).toEqual({
      selectedCountOnScope: 1,
      allSelectedOnScope: false,
      someSelectedOnScope: true,
    });

    expect(computeSelectionMetrics(pageScope, ['UID-1', 'UID-2', 'UID-3', 'UID-99'])).toEqual({
      selectedCountOnScope: 3,
      allSelectedOnScope: true,
      someSelectedOnScope: false,
    });
  });
});
