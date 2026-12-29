import { useEffect, useState, type SetStateAction } from 'react';

// Display live query data until this field is edited. A refetch may update
// untouched fields while an unsaved value stays in place.
export function useSettingDraft<T>(saved: T, equal: (a: T, b: T) => boolean = Object.is) {
  const [draft, setDraft] = useState<{ value: T }>();
  const changed = draft !== undefined && !equal(draft.value, saved);
  useEffect(() => {
    if (draft && !changed) setDraft(undefined);
  }, [draft, changed]);
  function change(action: SetStateAction<T>) {
    setDraft(previous => {
      const value = typeof action === 'function'
        ? (action as (old: T) => T)(previous ? previous.value : saved)
        : action;
      return equal(value, saved) ? undefined : { value };
    });
  }
  return [draft ? draft.value : saved, change, changed, () => setDraft(undefined)] as const;
}
