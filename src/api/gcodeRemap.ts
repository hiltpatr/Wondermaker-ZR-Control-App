export interface RemapResult {
  text: string;
  changedLines: number;
  /** True when the file had no tool commands and a tool select line was added. */
  inserted: boolean;
}

export type ToolMap = Record<number, number>;

export function isIdentity(map: ToolMap): boolean {
  return Object.entries(map).every(([k, v]) => Number(k) === v);
}

/**
 * Rewrites tool numbers in a sliced G-code file so that slicer tool N prints on physical toolhead map[N].
 * Handles: bare `Tn` lines, `M104/M109 ... Tn`, `SELECT_TOOL T=n`, and the START_PRINT style params
 * `INITIAL_TOOL=n` and `REFERENCED_TOOLS=a,b,c`. Single pass per line, so swaps (0<->1) work.
 */
export function remapGcode(input: string, map: ToolMap): RemapResult {
  const m = (n: number) => (n in map ? map[n] : n);
  const eol = input.includes('\r\n') ? '\r\n' : '\n';
  const lines = input.split(/\r?\n/);
  let changed = 0;
  let sawToolCommand = false;
  let startIdx = -1;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const semi = line.indexOf(';');
    const code = semi >= 0 ? line.slice(0, semi) : line;
    const comment = semi >= 0 ? line.slice(semi) : '';
    if (!code.trim()) continue;
    let next = code;

    const bare = code.match(/^(\s*)T(\d+)(\s*)$/i);
    if (bare) {
      sawToolCommand = true;
      next = `${bare[1]}T${m(parseInt(bare[2], 10))}${bare[3]}`;
    } else if (/^\s*M10[49]\b/i.test(code)) {
      next = code.replace(/\bT(\d+)\b/i, (_, n) => {
        sawToolCommand = true;
        return `T${m(parseInt(n, 10))}`;
      });
    } else if (/^\s*SELECT_TOOL\b/i.test(code)) {
      next = code.replace(/\b(TOOL|T)=(\d+)/i, (_, k, n) => {
        sawToolCommand = true;
        return `${k}=${m(parseInt(n, 10))}`;
      });
    } else if (/\b(INITIAL_TOOL|REFERENCED_TOOLS)=/i.test(code)) {
      if (startIdx < 0) startIdx = i;
      next = code
        .replace(/\bINITIAL_TOOL=(\d+)/i, (_, n) => `INITIAL_TOOL=${m(parseInt(n, 10))}`)
        .replace(/\bREFERENCED_TOOLS=([\d,]+)/i, (_, list: string) =>
          `REFERENCED_TOOLS=${list
            .split(',')
            .filter(Boolean)
            .map((x) => m(parseInt(x, 10)))
            .join(',')}`,
        );
    } else if (startIdx < 0 && /^\s*(START_PRINT|PRINT_START)\b/i.test(code)) {
      startIdx = i;
    }

    if (next !== code) {
      lines[i] = next + comment;
      changed++;
    }
  }

  let inserted = false;
  const target = m(0);
  if (!sawToolCommand && changed === 0 && target !== 0) {
    // Single-tool file with no tool commands: select the requested head right after the start macro.
    const at = startIdx >= 0 ? startIdx + 1 : 0;
    lines.splice(at, 0, `T${target} ; added by ZR Control`);
    inserted = true;
    changed++;
  }
  return { text: lines.join(eol), changedLines: changed, inserted };
}
