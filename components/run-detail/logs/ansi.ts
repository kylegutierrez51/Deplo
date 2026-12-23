import type { CSSProperties } from 'react';
import type { LogLine } from '@/lib/data/run-detail';

const palette = [
  '#0d1117', '#ff7b72', '#3fb950', '#e3b341', '#58a6ff', '#bc8cff', '#39c5cf', '#c9d1d9',
  '#8b949e', '#ffa198', '#56d364', '#f2cc60', '#79c0ff', '#d2a8ff', '#56d4dd', '#ffffff',
];

function indexedColor(index: number) {
  if (index < 16) return palette[index];
  if (index > 255) return undefined;
  if (index >= 232) {
    const grey = 8 + (index - 232) * 10;
    return 'rgb(' + [grey, grey, grey].join(',') + ')';
  }
  const levels = [0, 95, 135, 175, 215, 255];
  const rgb = [36, 6, 1].map(step => levels[Math.floor((index - 16) / step) % 6]);
  return 'rgb(' + rgb.join(',') + ')';
}

function applyStyles(previous: CSSProperties, params: string) {
  let style = { ...previous };
  const codes = params.split(';').map(Number);
  for (let i = 0; i < codes.length; i++) {
    const code = codes[i];
    if (code === 0) style = {};
    else if (code === 1) style.fontWeight = 700;
    else if (code === 2) style.opacity = 0.7;
    else if (code === 22) {
      delete style.fontWeight;
      delete style.opacity;
    }
    else if (code === 3) style.fontStyle = 'italic';
    else if (code === 23) delete style.fontStyle;
    else if (code === 4) style.textDecoration = 'underline';
    else if (code === 24) delete style.textDecoration;
    else if (code === 39) delete style.color;
    else if (code === 49) delete style.backgroundColor;
    else if (code >= 30 && code <= 37) style.color = palette[code - 30];
    else if (code >= 40 && code <= 47) style.backgroundColor = palette[code - 40];
    else if (code >= 90 && code <= 97) style.color = palette[code - 90 + 8];
    else if (code >= 100 && code <= 107) style.backgroundColor = palette[code - 100 + 8];
    else if (code === 38 || code === 48) {
      const key = code === 38 ? 'color' : 'backgroundColor';
      const mode = codes[++i];
      if (mode === 5) style[key] = indexedColor(codes[++i]);
      if (mode === 2) {
        const rgb = codes.slice(i + 1, i + 4);
        if (rgb.length === 3 && rgb.every(n => n <= 255)) style[key] = 'rgb(' + rgb.join(',') + ')';
        i += 3;
      }
    }
  }
  return style;
}

// Consume terminal controls (including OSC link targets) without interpreting them as markup.
// A live snapshot can end in the middle of a sequence.
const control = /(?:\x1b\[|\x9b)([0-?]*[ -/]*)([@-~]|$)|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\|$)|[\x00-\x08\x0b-\x1f\x7f]/g;

export type LogSegment = { text: string; style: CSSProperties };


// \x1b[32m✓\x1b[39m money.test.ts \x1b[2m(4 tests)\x1b[22m"
export function formatAnsi(lines: LogLine[]) {
  // Styles persist across newlines, but each job snapshot starts fresh.
  let style: CSSProperties = {};
  return lines.map(({ lineNumber, content }) => {
    const segments: LogSegment[] = [];
    let start = 0;
    for (const match of content.matchAll(control)) {
      if (match.index > start) segments.push({ text: content.slice(start, match.index), style });
      if (match[2] === 'm' && /^[\d;]*$/.test(match[1])) style = applyStyles(style, match[1]);
      start = match.index + match[0].length;
    }
    if (start < content.length) segments.push({ text: content.slice(start), style });
    return { lineNumber, segments };
  });
}
