import { useCallback, useEffect, useState } from 'react';

const STORAGE_KEY_PREFIX = 'fason:contact-tags:';

function loadTags(deviceId: string): Record<number, string[]> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PREFIX + deviceId);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveTags(deviceId: string, tags: Record<number, string[]>): void {
  try {
    localStorage.setItem(STORAGE_KEY_PREFIX + deviceId, JSON.stringify(tags));
  } catch {}
}

export function useContactTags(deviceId: string) {
  const [tags, setTags] = useState<Record<number, string[]>>(() => loadTags(deviceId));

  useEffect(() => {
    setTags(loadTags(deviceId));
  }, [deviceId]);

  const getTags = useCallback(
    (contactId: number): string[] => {
      return tags[contactId] ?? [];
    },
    [tags],
  );

  const addTag = useCallback(
    (contactId: number, tag: string) => {
      const clean = tag.trim();
      if (!clean) return;
      setTags((prev) => {
        const existing = prev[contactId] ?? [];
        if (existing.includes(clean)) return prev;
        const next = { ...prev, [contactId]: [...existing, clean] };
        saveTags(deviceId, next);
        return next;
      });
    },
    [deviceId],
  );

  const removeTag = useCallback(
    (contactId: number, tag: string) => {
      setTags((prev) => {
        const existing = prev[contactId] ?? [];
        if (!existing.includes(tag)) return prev;
        const next = { ...prev, [contactId]: existing.filter((t) => t !== tag) };

        if (next[contactId].length === 0) delete next[contactId];
        saveTags(deviceId, next);
        return next;
      });
    },
    [deviceId],
  );

  const allTags = useCallback((): string[] => {
    const set = new Set<string>();
    for (const arr of Object.values(tags)) {
      for (const t of arr) set.add(t);
    }
    return Array.from(set).sort();
  }, [tags]);

  const contactsWithTag = useCallback(
    (tag: string): Set<number> => {
      const set = new Set<number>();
      for (const [contactId, arr] of Object.entries(tags)) {
        if (arr.includes(tag)) set.add(Number(contactId));
      }
      return set;
    },
    [tags],
  );

  return { getTags, addTag, removeTag, allTags, contactsWithTag };
}
