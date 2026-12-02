/**
 * Resaltador léxico ligero para BianScript en el editor integrado.
 */

const KEYWORDS = new Set([
  'let',
  'fn',
  'return',
  'if',
  'elif',
  'else',
  'while',
  'for',
  'do',
  'end',
  'break',
  'continue',
  'new',
  'and',
  'or',
  'not',
  'true',
  'false',
]);

const TYPES = new Set(['int', 'float', 'bool', 'str', 'void']);

const SYSCALLS = new Set([
  'cls',
  'pset',
  'pget',
  'rect',
  'rectfill',
  'circ',
  'circfill',
  'line',
  'spr',
  'print',
  'btn',
  'btnp',
  'rnd',
  'flr',
  'abs',
  'min',
  'max',
  'tostr',
  'len',
]);

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function highlightBianScript(source: string): string {
  const out: string[] = [];
  let i = 0;
  const len = source.length;

  while (i < len) {
    const ch = source[i];

    // Comentario --
    if (ch === '-' && i + 1 < len && source[i + 1] === '-') {
      let end = i + 2;
      while (end < len && source[end] !== '\n') end++;
      out.push(`<span class="tok-com">${escapeHtml(source.slice(i, end))}</span>`);
      i = end;
      continue;
    }

    // Cadena "..."
    if (ch === '"') {
      let end = i + 1;
      while (end < len && source[end] !== '\n') {
        if (source[end] === '\\' && end + 1 < len) {
          end += 2;
        } else if (source[end] === '"') {
          end++;
          break;
        } else {
          end++;
        }
      }
      out.push(`<span class="tok-str">${escapeHtml(source.slice(i, end))}</span>`);
      i = end;
      continue;
    }

    // Números
    if (ch >= '0' && ch <= '9') {
      let end = i;
      while (end < len && source[end] >= '0' && source[end] <= '9') end++;
      if (end < len && source[end] === '.' && end + 1 < len && source[end + 1] >= '0' && source[end + 1] <= '9') {
        end++;
        while (end < len && source[end] >= '0' && source[end] <= '9') end++;
      }
      out.push(`<span class="tok-num">${escapeHtml(source.slice(i, end))}</span>`);
      i = end;
      continue;
    }

    // Identificadores / palabras reservadas
    if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_') {
      let end = i;
      while (
        end < len &&
        ((source[end] >= 'a' && source[end] <= 'z') ||
          (source[end] >= 'A' && source[end] <= 'Z') ||
          (source[end] >= '0' && source[end] <= '9') ||
          source[end] === '_')
      ) {
        end++;
      }
      const word = source.slice(i, end);
      if (KEYWORDS.has(word)) {
        out.push(`<span class="tok-kw">${word}</span>`);
      } else if (TYPES.has(word)) {
        out.push(`<span class="tok-type">${word}</span>`);
      } else if (SYSCALLS.has(word)) {
        out.push(`<span class="tok-sys">${word}</span>`);
      } else {
        out.push(escapeHtml(word));
      }
      i = end;
      continue;
    }

    // Operadores comunes
    if ('+-*/%=<>!()[].,:'.includes(ch)) {
      out.push(`<span class="tok-op">${escapeHtml(ch)}</span>`);
      i++;
      continue;
    }

    out.push(escapeHtml(ch));
    i++;
  }

  // Trailing newline para mantener sincronía exacta con textarea
  if (source.endsWith('\n')) {
    out.push(' ');
  }

  return out.join('');
}
