/**
 * Lightweight fuzzy scorer tuned for tab titles, URLs, domains, and commands.
 * Higher score = better match. Returns -1 when there is no match.
 */
export function fuzzyScore(query: string, text: string): number {
  const q = query.trim().toLowerCase();
  if (!q) return 0;

  const target = text.toLowerCase();
  if (!target) return -1;

  // Exact substring match gets a strong boost
  const exactIndex = target.indexOf(q);
  if (exactIndex >= 0) {
    const startsWithBonus = exactIndex === 0 ? 40 : 0;
    const wordBoundaryBonus =
      exactIndex > 0 && /[\s\-_/.:]/.test(target[exactIndex - 1] ?? '') ? 20 : 0;
    return 100 + startsWithBonus + wordBoundaryBonus - exactIndex * 0.25;
  }

  // Subsequence match fallback
  let qi = 0;
  let score = 0;
  let consecutive = 0;
  let lastMatchIndex = -1;

  for (let ti = 0; ti < target.length && qi < q.length; ti++) {
    if (target[ti] === q[qi]) {
      qi++;
      consecutive = ti === lastMatchIndex + 1 ? consecutive + 1 : 1;
      const isBoundary = ti === 0 || /[\s\-_/.:]/.test(target[ti - 1] ?? '');
      score += 5 + consecutive * 3 + (isBoundary ? 6 : 0);
      lastMatchIndex = ti;
    }
  }

  return qi === q.length ? score : -1;
}

export function parseLauncherPrefix(rawQuery: string): {
  filterKind: 'all' | 'tab' | 'group' | 'bookmark' | 'history' | 'intent' | 'command';
  cleanQuery: string;
} {
  const trimmed = rawQuery.trimStart();
  if (trimmed.startsWith('>')) {
    return { filterKind: 'command', cleanQuery: trimmed.slice(1).trimStart() };
  }
  const match = /^\/([tgbhic])\s*(.*)$/i.exec(trimmed);
  if (!match) {
    return { filterKind: 'all', cleanQuery: trimmed };
  }
  const code = (match[1] ?? '').toLowerCase();
  const rest = match[2] ?? '';
  switch (code) {
    case 't':
      return { filterKind: 'tab', cleanQuery: rest };
    case 'g':
      return { filterKind: 'group', cleanQuery: rest };
    case 'b':
      return { filterKind: 'bookmark', cleanQuery: rest };
    case 'h':
      return { filterKind: 'history', cleanQuery: rest };
    case 'i':
      return { filterKind: 'intent', cleanQuery: rest };
    case 'c':
      return { filterKind: 'command', cleanQuery: rest };
    default:
      return { filterKind: 'all', cleanQuery: trimmed };
  }
}
