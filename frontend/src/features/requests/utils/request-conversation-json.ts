export interface JsonDocument {
  lines: string[];
  endings: Map<number, number>;
}

// Working on JSON.stringify's physical lines avoids recursing through a large
// tree in React. Literal newlines and quotes inside strings are escaped.
export function jsonDocument(value: unknown): JsonDocument {
  const lines = (JSON.stringify(value, null, 2) ?? '').split('\n');
  const endings = new Map<number, number>();
  const stack: number[] = [];
  for (const [i, line] of lines.entries()) {
    if (line.endsWith('{') || line.endsWith('[')) stack.push(i);
    else if (/^\s*[\]}],?$/.test(line)) {
      const opening = stack.pop();
      if (opening != null) endings.set(opening, i);
    }
  }
  return { lines, endings };
}

export function jsonLineNumbers(doc: JsonDocument, folded: Set<number>) {
  const rows: number[] = [];
  for (let i = 0; i < doc.lines.length; i++) {
    rows.push(i);
    if (folded.has(i)) i = doc.endings.get(i) ?? i;
  }
  return rows;
}

export function matchingJsonLines(doc: JsonDocument, query: string) {
  const matches: number[] = [];
  if (!query) return matches;
  for (const [i, line] of doc.lines.entries()) {
    if (line.toLowerCase().includes(query)) matches.push(i);
  }
  return matches;
}

// Scan a single key. A key may contain escaped quotes and colons, and a
// multi-megabyte string literal need not be passed through a regexp stack.
export function jsonKeyPrefix(line: string) {
  const first = line.search(/\S/);
  if (line[first] !== '"') return '';
  for (let i = first + 1; i < line.length; i++) {
    if (line[i] === '\\') i++;
    else if (line[i] === '"') return line.startsWith(': ', i + 1) ? line.slice(0, i + 3) : '';
  }
  return '';
}

export function jsonValueAt(doc: JsonDocument, line: number) {
  const ending = doc.endings.get(line) ?? line;
  const prefix = jsonKeyPrefix(doc.lines[line]);
  return doc.lines.slice(line, ending + 1).join('\n').slice(prefix.length).trimStart().replace(/,$/, '');
}

export function jsonLinePreview(line: string, query: string, expanded: boolean) {
  const hit = query ? line.toLowerCase().indexOf(query) : -1;
  const start = expanded ? 0 : Math.max(0, hit - 160);
  const end = expanded ? line.length : Math.min(line.length, start + Math.max(1400, query.length + 320));
  return {
    prefix: start > 0 ? '…' : '',
    body: line.slice(start, end),
    suffix: end < line.length ? '…' : '',
    position: hit === -1 ? -1 : hit - start,
  };
}
