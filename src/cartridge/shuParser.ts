/**
 * Serializador y deserializador del formato nativo de cartuchos `.shu` (书, "libro")
 * para la consola virtual BIANYI 26.
 *
 * Estructura del formato `.shu`:
 * ```
 * __bianyi26__ 1.0
 * __meta__
 * title: ...
 * author: ...
 * description: ...
 * __code__
 * -- Código fuente en BianScript
 * __gfx__
 * -- Matriz hexadecimal de sprites 8x8 (paleta 0-f)
 * ```
 */

export const SPRITE_SIZE = 8;
export const SPRITE_PIXELS = SPRITE_SIZE * SPRITE_SIZE; // 64
export const DEFAULT_SPRITE_SLOTS = 32;

export interface ShuMeta {
  title: string;
  author: string;
  description: string;
  version: string;
  extra?: Record<string, string>;
}

export interface ShuCartridge {
  formatVersion: string;
  meta: ShuMeta;
  code: string;
  /** sprites[id] contiene exactamente 64 valores enteros en el rango 0..15 (8x8 fila por fila). */
  sprites: number[][];
}

export class ShuParseError extends Error {
  readonly line: number;

  constructor(message: string, line = 1) {
    super(`[Error .shu L${line}]: ${message}`);
    this.name = 'ShuParseError';
    this.line = line;
  }
}

export function createEmptySprite(): number[] {
  return new Array<number>(SPRITE_PIXELS).fill(0);
}

export function createEmptySprites(count: number = DEFAULT_SPRITE_SLOTS): number[][] {
  return Array.from({ length: count }, () => createEmptySprite());
}

export function cloneCartridge(cart: ShuCartridge): ShuCartridge {
  return {
    formatVersion: cart.formatVersion,
    meta: {
      ...cart.meta,
      extra: cart.meta.extra ? { ...cart.meta.extra } : undefined,
    },
    code: cart.code,
    sprites: cart.sprites.map((sp) => [...sp]),
  };
}

function isSpriteEmpty(sprite: number[]): boolean {
  return sprite.every((px) => px === 0);
}

function ensureSpriteSlot(sprites: number[][], id: number): void {
  while (sprites.length <= id) {
    sprites.push(createEmptySprite());
  }
}

function parseHexChar(ch: string, lineNo: number): number {
  if (ch === '.') return 0;
  const val = parseInt(ch, 16);
  if (Number.isNaN(val) || !/^[0-9a-fA-F]$/.test(ch)) {
    throw new ShuParseError(`Carácter hexadecimal inválido '${ch}' en sección __gfx__ (se esperaba 0-f)`, lineNo);
  }
  return val;
}

export function parseShu(source: string): ShuCartridge {
  const normalized = source.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = normalized.split('\n');

  let firstNonEmptyIdx = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim() !== '') {
      firstNonEmptyIdx = i;
      break;
    }
  }

  if (firstNonEmptyIdx === -1) {
    throw new ShuParseError('El archivo .shu está vacío', 1);
  }

  const headerLine = lines[firstNonEmptyIdx].trim();
  const headerMatch = /^__bianyi26__\s+([^\s]+)\s*$/.exec(headerLine);
  if (!headerMatch) {
    throw new ShuParseError(
      `Encabezado inválido: se esperaba '__bianyi26__ 1.0', se encontró '${headerLine}'`,
      firstNonEmptyIdx + 1,
    );
  }
  const formatVersion = headerMatch[1];

  let metaStart = -1;
  let codeStart = -1;
  let gfxStart = -1;

  for (let i = firstNonEmptyIdx + 1; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (trimmed === '__meta__' && metaStart === -1) {
      metaStart = i;
    } else if (trimmed === '__code__' && codeStart === -1) {
      codeStart = i;
    } else if (trimmed === '__gfx__' && gfxStart === -1) {
      gfxStart = i;
    }
  }

  if (codeStart === -1) {
    throw new ShuParseError("Falta la sección obligatoria '__code__'", 1);
  }

  // Parse __meta__
  const meta: ShuMeta = {
    title: 'Sin título',
    author: 'Equipo BIANYI',
    description: '',
    version: '1.0',
  };

  if (metaStart !== -1) {
    const metaEnd = codeStart;
    for (let i = metaStart + 1; i < metaEnd; i++) {
      const trimmed = lines[i].trim();
      if (trimmed === '' || trimmed.startsWith('--')) continue;
      if (trimmed === '__gfx__') break;
      const colonIdx = trimmed.indexOf(':');
      if (colonIdx === -1) {
        throw new ShuParseError(`Línea de metadatos inválida '${trimmed}' (se esperaba 'clave: valor')`, i + 1);
      }
      const key = trimmed.slice(0, colonIdx).trim().toLowerCase();
      const value = trimmed.slice(colonIdx + 1).trim();
      if (key === 'title') meta.title = value;
      else if (key === 'author') meta.author = value;
      else if (key === 'description') meta.description = value;
      else if (key === 'version') meta.version = value;
      else {
        if (!meta.extra) meta.extra = {};
        meta.extra[key] = value;
      }
    }
  }

  // Parse __code__
  const codeEnd = gfxStart !== -1 ? gfxStart : lines.length;
  const codeLines = lines.slice(codeStart + 1, codeEnd);
  // Quitar una última línea vacía artificial producida por salto final antes de __gfx__ o EOF
  if (codeLines.length > 0 && codeLines[codeLines.length - 1] === '' && gfxStart === -1) {
    codeLines.pop();
  }
  const code = codeLines.join('\n');

  // Parse __gfx__
  const sprites = createEmptySprites(DEFAULT_SPRITE_SLOTS);

  if (gfxStart !== -1) {
    let currentSpriteId = 0;
    let currentRow = 0;

    for (let i = gfxStart + 1; i < lines.length; i++) {
      const raw = lines[i].trim();
      if (raw === '') continue;

      const spriteTagMatch = /^--\s*sprite\s+(\d+)\s*$/i.exec(raw);
      if (spriteTagMatch) {
        const requestedId = parseInt(spriteTagMatch[1], 10);
        if (currentRow > 0) {
          currentSpriteId++;
          currentRow = 0;
        }
        currentSpriteId = requestedId;
        ensureSpriteSlot(sprites, currentSpriteId);
        continue;
      }

      if (raw.startsWith('--')) continue;

      const clean = raw.split('--')[0].trim();
      if (clean === '') continue;

      if (clean.length === SPRITE_PIXELS) {
        // Fila compacta de 64 nibbles (un sprite completo en una línea)
        if (currentRow > 0) {
          currentSpriteId++;
          currentRow = 0;
        }
        ensureSpriteSlot(sprites, currentSpriteId);
        for (let p = 0; p < SPRITE_PIXELS; p++) {
          sprites[currentSpriteId][p] = parseHexChar(clean[p], i + 1);
        }
        currentSpriteId++;
      } else if (clean.length === SPRITE_SIZE) {
        // Fila de 8 píxeles de un sprite 8x8
        ensureSpriteSlot(sprites, currentSpriteId);
        for (let col = 0; col < SPRITE_SIZE; col++) {
          sprites[currentSpriteId][currentRow * SPRITE_SIZE + col] = parseHexChar(clean[col], i + 1);
        }
        currentRow++;
        if (currentRow === SPRITE_SIZE) {
          currentSpriteId++;
          currentRow = 0;
        }
      } else {
        throw new ShuParseError(
          `Fila de sprite inválida en __gfx__ (longitud ${clean.length}, se esperaba 8 o 64 caracteres hexadecimales)`,
          i + 1,
        );
      }
    }
  }

  return {
    formatVersion,
    meta,
    code,
    sprites,
  };
}

export function serializeShu(cart: ShuCartridge): string {
  const out: string[] = [];
  out.push(`__bianyi26__ ${cart.formatVersion || '1.0'}`);
  out.push('__meta__');
  out.push(`title: ${cart.meta.title}`);
  out.push(`author: ${cart.meta.author}`);
  out.push(`description: ${cart.meta.description}`);
  if (cart.meta.version && cart.meta.version !== '1.0') {
    out.push(`version: ${cart.meta.version}`);
  }
  if (cart.meta.extra) {
    for (const [k, v] of Object.entries(cart.meta.extra)) {
      out.push(`${k}: ${v}`);
    }
  }

  out.push('__code__');
  const normalizedCode = cart.code.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  out.push(normalizedCode);

  out.push('__gfx__');
  out.push('-- Matriz hexadecimal de sprites 8x8 (paleta 0-f)');

  let lastNonEmpty = -1;
  for (let i = 0; i < cart.sprites.length; i++) {
    if (!isSpriteEmpty(cart.sprites[i])) {
      lastNonEmpty = i;
    }
  }

  const limit = Math.max(Math.min(cart.sprites.length - 1, 7), lastNonEmpty);
  for (let id = 0; id <= limit; id++) {
    const sprite = cart.sprites[id] ?? createEmptySprite();
    if (isSpriteEmpty(sprite) && id > 0 && id !== limit) {
      // Omitimos sprites intermedios completamente vacíos gracias a la etiqueta `-- sprite N`
      continue;
    }
    out.push(`-- sprite ${id}`);
    for (let row = 0; row < SPRITE_SIZE; row++) {
      let rowStr = '';
      for (let col = 0; col < SPRITE_SIZE; col++) {
        const px = sprite[row * SPRITE_SIZE + col] & 0x0f;
        rowStr += px.toString(16);
      }
      out.push(rowStr);
    }
  }

  return out.join('\n') + '\n';
}
