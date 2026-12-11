/**
 * Normalizes LLM-written Mermaid flowchart code so it parses.
 *
 * - Node labels are wrapped in double quotes; quotes inside a label become
 *   Mermaid's #quot; entity.
 * - Node shapes are kept: C[("DB")] stays a cylinder, A(["x"]) a stadium, etc.
 * - Edge labels (|...|) are quoted the same way and never scanned for nodes,
 *   so text like |"Polls Jobs[SKIP LOCKED]"| is left intact.
 * - Repairs shapes mangled by the old cleaner, e.g. C["(&quot;DB&quot;)"].
 * - Anything that is not a graph/flowchart diagram is returned unchanged.
 *
 * Keep in sync with api/src/modules/validation/clean-mermaid.ts.
 */

// [open, close] pairs, longest first so "[(" wins over "[".
const SHAPES: ReadonlyArray<readonly [string, string]> = [
  ["(((", ")))"],
  ["((", "))"],
  ["([", "])"],
  ["[[", "]]"],
  ["[(", ")]"],
  ["[/", "/]"],
  ["[\\", "\\]"],
  ["[/", "\\]"],
  ["[\\", "/]"],
  ["(", ")"],
  ["[", "]"],
];

const NODE_START = /^([A-Za-z0-9_][A-Za-z0-9_-]*)\s*([[(])/;
const WORD_CHAR = /[A-Za-z0-9_]/;
const VERBATIM_LINE = /^\s*(%%|classDef\b|class\b|style\b|linkStyle\b|click\b)/;
const LEGACY_SHAPE = /^"([([])(?:&quot;|#quot;)(.*)(?:&quot;|#quot;)([)\]])"$/;

/** Index of the bracket closing the one at `start`, or -1. */
function findClose(line: string, start: number, skipQuotes: boolean): number {
  const open = line[start];
  const close = open === "[" ? "]" : ")";
  let depth = 0;
  for (let j = start; j < line.length; j++) {
    const ch = line[j];
    if (skipQuotes && ch === '"') {
      const end = line.indexOf('"', j + 1);
      if (end === -1) return -1;
      j = end;
      continue;
    }
    if (ch === open) depth++;
    else if (ch === close && --depth === 0) return j;
  }
  return -1;
}

/** Strips one pair of surrounding quotes and escapes the rest. */
function quoteLabel(text: string): string {
  let label = text.trim();
  if (label.length >= 2 && label.startsWith('"') && label.endsWith('"')) {
    label = label.slice(1, -1);
  }
  return `"${label.replace(/&quot;/g, "#quot;").replace(/"/g, "#quot;")}"`;
}

/** Rewrites one node body such as `[("DB")]` or `["(&quot;DB&quot;)"]`. */
function cleanNode(body: string): string {
  let [open, close] = SHAPES.find(
    ([o, c]) => body.length >= o.length + c.length && body.startsWith(o) && body.endsWith(c)
  ) ?? ["[", "]"];
  let text = body.slice(open.length, body.length - close.length).trim();

  if (open === "[" && close === "]") {
    const legacy = text.match(LEGACY_SHAPE);
    const shape = legacy && SHAPES.find(([o, c]) => o === "[" + legacy[1] && c === legacy[3] + "]");
    if (legacy && shape) {
      [open, close] = shape;
      text = legacy[2];
    }
  }
  return `${open}${quoteLabel(text)}${close}`;
}

function cleanLine(line: string): string {
  if (VERBATIM_LINE.test(line)) return line;

  let out = "";
  let i = 0;
  while (i < line.length) {
    const ch = line[i];

    // Edge label: |text| -> |"text"|
    if (ch === "|") {
      const end = line.indexOf("|", i + 1);
      if (end > i + 1) {
        out += `|${quoteLabel(line.slice(i + 1, end))}|`;
        i = end + 1;
        continue;
      }
    }

    // Quoted text outside a node (e.g. A -- "label" --> B): copy as is.
    if (ch === '"') {
      const end = line.indexOf('"', i + 1);
      if (end !== -1) {
        out += line.slice(i, end + 1);
        i = end + 1;
        continue;
      }
    }

    // Node definition: id followed by [ or (, at a word boundary.
    const prev = i > 0 ? line[i - 1] : "";
    const match = WORD_CHAR.test(prev) ? null : line.slice(i).match(NODE_START);
    if (match) {
      const bracket = i + match[0].length - 1;
      let end = findClose(line, bracket, true);
      if (end === -1) end = findClose(line, bracket, false);
      if (end !== -1) {
        out += match[1] + cleanNode(line.slice(bracket, end + 1));
        i = end + 1;
        continue;
      }
    }

    out += ch;
    i++;
  }
  return out;
}

export function cleanMermaidCode(code: string): string {
  const header = code.split("\n").find((l) => l.trim() && !l.trim().startsWith("%%"));
  if (!header || !/^\s*(graph|flowchart)\b/.test(header)) return code;
  return code.split("\n").map(cleanLine).join("\n");
}
