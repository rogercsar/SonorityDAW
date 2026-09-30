import { useEffect, useRef } from 'react';

type EscapeEntry = { id: number; handler: () => void };

const escapeEntries: EscapeEntry[] = [];
let nextEntryId = 0;
let listenerAttached = false;

function dispatchEscape(event: KeyboardEvent): void {
  if (event.key !== 'Escape' || event.defaultPrevented) return;
  const entry = escapeEntries[escapeEntries.length - 1];
  if (!entry) return;
  event.preventDefault();
  event.stopPropagation();
  entry.handler();
}

export function useEscapeKey(handler: () => void, enabled = true): void {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    if (!enabled || typeof document === 'undefined') return;
    const entry: EscapeEntry = { id: ++nextEntryId, handler: () => handlerRef.current() };
    escapeEntries.push(entry);

    if (!listenerAttached) {
      document.addEventListener('keydown', dispatchEscape, true);
      listenerAttached = true;
    }

    return () => {
      const index = escapeEntries.findIndex((candidate) => candidate.id === entry.id);
      if (index !== -1) escapeEntries.splice(index, 1);
      if (escapeEntries.length === 0 && listenerAttached) {
        document.removeEventListener('keydown', dispatchEscape, true);
        listenerAttached = false;
      }
    };
  }, [enabled]);
}