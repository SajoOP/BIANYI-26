/**
 * Hardware Virtual de BIANYI 26:
 * - Framebuffer de 128x128 píxeles (16 colores fijos).
 * - Sprites 8x8 cargados desde la sección __gfx__ del cartucho `.shu`.
 * - Fuente bitmap 4x6 para syscall `print`.
 * - Controlador de entrada de 6 botones (0: Izq, 1: Der, 2: Arr, 3: Abj, 4: Z, 5: X).
 * - PRNG configurable para `rnd`.
 */

import { createEmptySprites, SPRITE_SIZE } from '../cartridge/shuParser.ts';

export const SCREEN_WIDTH = 128;
export const SCREEN_HEIGHT = 128;

export const BIANYI_PALETTE: readonly string[] = [
  '#000000', // 0: Negro
  '#1D2B53', // 1: Azul oscuro
  '#7E2553', // 2: Púrpura oscuro
  '#008751', // 3: Verde oscuro
  '#AB5236', // 4: Marrón
  '#5F574F', // 5: Gris oscuro
  '#C2C3C7', // 6: Gris claro
  '#FFF1E8', // 7: Blanco cálido
  '#FF004D', // 8: Rojo vibrante
  '#FFA300', // 9: Naranja
  '#FFEC27', // 10: Amarillo
  '#00E436', // 11: Verde brillante
  '#29ADFF', // 12: Azul cielo
  '#83769C', // 13: Lavanda
  '#FF77A8', // 14: Rosa
  '#FFCCAA', // 15: Durazno
];

export const PALETTE_RGB: ReadonlyArray<readonly [number, number, number]> = BIANYI_PALETTE.map((hex) => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
]);

/** Profundidad de salida de la consola virtual: color de 16 bits RGB565. */
export const COLOR_DEPTH_BITS = 16;
export const COLOR_FORMAT = 'RGB565' as const;

function encodeRgb565([r, g, b]: readonly [number, number, number]): number {
  return ((Math.round(r * 31 / 255) << 11) |
    (Math.round(g * 63 / 255) << 5) |
    Math.round(b * 31 / 255)) & 0xffff;
}

function decodeRgb565(value: number): readonly [number, number, number] {
  const r = (value >> 11) & 0x1f;
  const g = (value >> 5) & 0x3f;
  const b = value & 0x1f;
  return [Math.round(r * 255 / 31), Math.round(g * 255 / 63), Math.round(b * 255 / 31)];
}

/** La paleta se presenta cuantizada al formato real de salida de 16 bits. */
export const PALETTE_RGB565: ReadonlyArray<readonly [number, number, number]> = PALETTE_RGB.map((rgb) =>
  decodeRgb565(encodeRgb565(rgb)),
);

export const BUTTON_LABELS = ['LEFT', 'RIGHT', 'UP', 'DOWN', 'Z', 'X'] as const;

/**
 * Fuente bitmap 3x5 dentro de celdas de 4x6 píxeles (ASCII 32..126).
 * Cada carácter se define como 5 filas de 3 bits (ej. '###' = 7).
 */
const GLYPHS_3X5: Record<string, string[]> = {
  ' ': ['...', '...', '...', '...', '...'],
  '!': ['.#.', '.#.', '.#.', '...', '.#.'],
  '"': ['#.#', '#.#', '...', '...', '...'],
  '#': ['#.#', '###', '#.#', '###', '#.#'],
  '$': ['.##', '#..', '.#.', '..#', '##.'],
  '%': ['#.#', '..#', '.#.', '#..', '#.#'],
  '&': ['.#.', '#.#', '.#.', '#.#', '.##'],
  "'": ['.#.', '.#.', '...', '...', '...'],
  '(': ['..#', '.#.', '.#.', '.#.', '..#'],
  ')': ['#..', '.#.', '.#.', '.#.', '#..'],
  '*': ['#.#', '.#.', '###', '.#.', '#.#'],
  '+': ['...', '.#.', '###', '.#.', '...'],
  ',': ['...', '...', '...', '.#.', '#..'],
  '-': ['...', '...', '###', '...', '...'],
  '.': ['...', '...', '...', '...', '.#.'],
  '/': ['..#', '..#', '.#.', '#..', '#..'],
  '0': ['###', '#.#', '#.#', '#.#', '###'],
  '1': ['.#.', '##.', '.#.', '.#.', '###'],
  '2': ['###', '..#', '###', '#..', '###'],
  '3': ['###', '..#', '.##', '..#', '###'],
  '4': ['#.#', '#.#', '###', '..#', '..#'],
  '5': ['###', '#..', '###', '..#', '###'],
  '6': ['###', '#..', '###', '#.#', '###'],
  '7': ['###', '..#', '..#', '.#.', '.#.'],
  '8': ['###', '#.#', '###', '#.#', '###'],
  '9': ['###', '#.#', '###', '..#', '###'],
  ':': ['...', '.#.', '...', '.#.', '...'],
  ';': ['...', '.#.', '...', '.#.', '#..'],
  '<': ['..#', '.#.', '#..', '.#.', '..#'],
  '=': ['...', '###', '...', '###', '...'],
  '>': ['#..', '.#.', '..#', '.#.', '#..'],
  '?': ['###', '..#', '.##', '...', '.#.'],
  '@': ['###', '#.#', '#.#', '#..', '###'],
  A: ['.#.', '#.#', '###', '#.#', '#.#'],
  B: ['##.', '#.#', '##.', '#.#', '##.'],
  C: ['.###'.slice(1), '#..', '#..', '#..', '###'],
  D: ['##.', '#.#', '#.#', '#.#', '##.'],
  E: ['###', '#..', '##.', '#..', '###'],
  F: ['###', '#..', '##.', '#..', '#..'],
  G: ['###', '#..', '#.#', '#.#', '###'],
  H: ['#.#', '#.#', '###', '#.#', '#.#'],
  I: ['###', '.#.', '.#.', '.#.', '###'],
  J: ['..#', '..#', '..#', '#.#', '###'],
  K: ['#.#', '#.#', '##.', '#.#', '#.#'],
  L: ['#..', '#..', '#..', '#..', '###'],
  M: ['#.#', '###', '###', '#.#', '#.#'],
  N: ['#.#', '###', '###', '###', '#.#'],
  O: ['###', '#.#', '#.#', '#.#', '###'],
  P: ['###', '#.#', '###', '#..', '#..'],
  Q: ['###', '#.#', '#.#', '###', '..#'],
  R: ['##.', '#.#', '##.', '#.#', '#.#'],
  S: ['###', '#..', '###', '..#', '###'],
  T: ['###', '.#.', '.#.', '.#.', '.#.'],
  U: ['#.#', '#.#', '#.#', '#.#', '###'],
  V: ['#.#', '#.#', '#.#', '.#.', '.#.'],
  W: ['#.#', '#.#', '###', '###', '#.#'],
  X: ['#.#', '#.#', '.#.', '#.#', '#.#'],
  Y: ['#.#', '#.#', '.#.', '.#.', '.#.'],
  Z: ['###', '..#', '.#.', '#..', '###'],
  '[': ['###', '#..', '#..', '#..', '###'],
  '\\': ['#..', '#..', '.#.', '..#', '..#'],
  ']': ['###', '..#', '..#', '..#', '###'],
  '^': ['.#.', '#.#', '...', '...', '...'],
  _: ['...', '...', '...', '...', '###'],
  '`': ['#..', '.#.', '...', '...', '...'],
  '{': ['.##', '.#.', '#..', '.#.', '.##'],
  '|': ['.#.', '.#.', '.#.', '.#.', '.#.'],
  '}': ['##.', '.#.', '..#', '.#.', '##.'],
  '~': ['...', '.##', '##.', '...', '...'],
};

export class VirtualHardware {
  readonly width = SCREEN_WIDTH;
  readonly height = SCREEN_HEIGHT;
  readonly framebuffer = new Uint8Array(SCREEN_WIDTH * SCREEN_HEIGHT);
  sprites: number[][] = createEmptySprites();

  private currButtons = new Uint8Array(6);
  private prevButtons = new Uint8Array(6);
  private latchedPresses = new Uint8Array(6);
  private rngState = 0x1337beef;
  private useDeterministicRng = false;

  readonly printHistory: string[] = [];

  constructor(seed?: number) {
    if (seed !== undefined) {
      this.rngState = seed >>> 0 || 1;
      this.useDeterministicRng = true;
    }
    this.cls(0);
  }

  reset(sprites?: number[][]): void {
    this.framebuffer.fill(0);
    this.currButtons.fill(0);
    this.prevButtons.fill(0);
    this.latchedPresses.fill(0);
    this.printHistory.length = 0;
    if (sprites) {
      this.sprites = sprites.map((s) => [...s]);
    }
  }

  setSprites(sprites: number[][]): void {
    this.sprites = sprites.map((s) => [...s]);
  }

  setButton(id: number, pressed: boolean): void {
    if (id < 0 || id >= 6) return;
    const val = pressed ? 1 : 0;
    if (val === 1 && this.currButtons[id] === 0) {
      this.latchedPresses[id] = 1;
    }
    this.currButtons[id] = val;
  }

  clearButtons(): void {
    this.currButtons.fill(0);
    this.prevButtons.fill(0);
    this.latchedPresses.fill(0);
  }

  /** Llamado al finalizar cada tick de `_update` para preparar el estado `btnp` del siguiente cuadro. */
  endInputFrame(): void {
    this.prevButtons.set(this.currButtons);
    this.latchedPresses.fill(0);
  }

  btn(id: number): boolean {
    const idx = Math.trunc(id);
    if (idx < 0 || idx >= 6) return false;
    return this.currButtons[idx] === 1;
  }

  btnp(id: number): boolean {
    const idx = Math.trunc(id);
    if (idx < 0 || idx >= 6) return false;
    return this.latchedPresses[idx] === 1 || (this.currButtons[idx] === 1 && this.prevButtons[idx] === 0);
  }

  cls(col: number): void {
    const c = ((Math.trunc(col) % 16) + 16) % 16;
    this.framebuffer.fill(c);
  }

  pset(x: number, y: number, col: number): void {
    const ix = Math.trunc(x);
    const iy = Math.trunc(y);
    if (ix < 0 || ix >= SCREEN_WIDTH || iy < 0 || iy >= SCREEN_HEIGHT) return;
    const c = ((Math.trunc(col) % 16) + 16) % 16;
    this.framebuffer[iy * SCREEN_WIDTH + ix] = c;
  }

  pget(x: number, y: number): number {
    const ix = Math.trunc(x);
    const iy = Math.trunc(y);
    if (ix < 0 || ix >= SCREEN_WIDTH || iy < 0 || iy >= SCREEN_HEIGHT) return 0;
    return this.framebuffer[iy * SCREEN_WIDTH + ix];
  }

  rect(x: number, y: number, w: number, h: number, col: number): void {
    const ix = Math.trunc(x);
    const iy = Math.trunc(y);
    const iw = Math.trunc(w);
    const ih = Math.trunc(h);
    if (iw <= 0 || ih <= 0) return;

    const x1 = ix + iw - 1;
    const y1 = iy + ih - 1;
    for (let px = ix; px <= x1; px++) {
      this.pset(px, iy, col);
      this.pset(px, y1, col);
    }
    for (let py = iy; py <= y1; py++) {
      this.pset(ix, py, col);
      this.pset(x1, py, col);
    }
  }

  rectfill(x: number, y: number, w: number, h: number, col: number): void {
    const ix = Math.trunc(x);
    const iy = Math.trunc(y);
    const iw = Math.trunc(w);
    const ih = Math.trunc(h);
    if (iw <= 0 || ih <= 0) return;
    const c = ((Math.trunc(col) % 16) + 16) % 16;

    const xStart = Math.max(0, ix);
    const xEnd = Math.min(SCREEN_WIDTH - 1, ix + iw - 1);
    const yStart = Math.max(0, iy);
    const yEnd = Math.min(SCREEN_HEIGHT - 1, iy + ih - 1);

    for (let py = yStart; py <= yEnd; py++) {
      const rowOff = py * SCREEN_WIDTH;
      for (let px = xStart; px <= xEnd; px++) {
        this.framebuffer[rowOff + px] = c;
      }
    }
  }

  circ(cx: number, cy: number, r: number, col: number): void {
    const ix = Math.trunc(cx);
    const iy = Math.trunc(cy);
    let ir = Math.trunc(r);
    if (ir < 0) return;
    if (ir === 0) {
      this.pset(ix, iy, col);
      return;
    }
    let x = ir;
    let y = 0;
    let err = 1 - x;
    while (x >= y) {
      this.pset(ix + x, iy + y, col);
      this.pset(ix + y, iy + x, col);
      this.pset(ix - y, iy + x, col);
      this.pset(ix - x, iy + y, col);
      this.pset(ix - x, iy - y, col);
      this.pset(ix - y, iy - x, col);
      this.pset(ix + y, iy - x, col);
      this.pset(ix + x, iy - y, col);
      y++;
      if (err < 0) {
        err += 2 * y + 1;
      } else {
        x--;
        err += 2 * (y - x) + 1;
      }
    }
  }

  circfill(cx: number, cy: number, r: number, col: number): void {
    const ix = Math.trunc(cx);
    const iy = Math.trunc(cy);
    const ir = Math.trunc(r);
    if (ir < 0) return;
    const hLine = (x0: number, x1: number, py: number) => {
      for (let px = x0; px <= x1; px++) this.pset(px, py, col);
    };
    let x = ir;
    let y = 0;
    let err = 1 - x;
    while (x >= y) {
      hLine(ix - x, ix + x, iy + y);
      hLine(ix - x, ix + x, iy - y);
      hLine(ix - y, ix + y, iy + x);
      hLine(ix - y, ix + y, iy - x);
      y++;
      if (err < 0) {
        err += 2 * y + 1;
      } else {
        x--;
        err += 2 * (y - x) + 1;
      }
    }
  }

  line(x0: number, y0: number, x1: number, y1: number, col: number): void {
    let ix0 = Math.trunc(x0);
    let iy0 = Math.trunc(y0);
    const ix1 = Math.trunc(x1);
    const iy1 = Math.trunc(y1);

    const dx = Math.abs(ix1 - ix0);
    const sx = ix0 < ix1 ? 1 : -1;
    const dy = -Math.abs(iy1 - iy0);
    const sy = iy0 < iy1 ? 1 : -1;
    let err = dx + dy;

    while (true) {
      this.pset(ix0, iy0, col);
      if (ix0 === ix1 && iy0 === iy1) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        ix0 += sx;
      }
      if (e2 <= dx) {
        err += dx;
        iy0 += sy;
      }
    }
  }

  spr(id: number, x: number, y: number): void {
    const sid = Math.trunc(id);
    if (sid < 0 || sid >= this.sprites.length) return;
    const sprite = this.sprites[sid];
    const ix = Math.trunc(x);
    const iy = Math.trunc(y);

    for (let row = 0; row < SPRITE_SIZE; row++) {
      for (let col = 0; col < SPRITE_SIZE; col++) {
        const pxColor = sprite[row * SPRITE_SIZE + col];
        if (pxColor !== 0) {
          this.pset(ix + col, iy + row, pxColor);
        }
      }
    }
  }

  print(text: string, x: number, y: number, col: number): void {
    this.printHistory.push(text);
    if (this.printHistory.length > 64) {
      this.printHistory.shift();
    }
    let cursorX = Math.trunc(x);
    let cursorY = Math.trunc(y);
    const startX = cursorX;

    for (let i = 0; i < text.length; i++) {
      const rawCh = text[i];
      if (rawCh === '\n') {
        cursorX = startX;
        cursorY += 6;
        continue;
      }
      const key = GLYPHS_3X5[rawCh] ? rawCh : rawCh.toUpperCase();
      const glyph = GLYPHS_3X5[key] ?? GLYPHS_3X5[' '];
      for (let r = 0; r < 5; r++) {
        const rowPattern = glyph[r];
        for (let c = 0; c < 3; c++) {
          if (rowPattern[c] === '#') {
            this.pset(cursorX + c, cursorY + r, col);
          }
        }
      }
      cursorX += 4;
    }
  }

  rnd(max: number): number {
    if (max <= 0) return 0;
    let u: number;
    if (this.useDeterministicRng) {
      // xorshift32 determinista
      let x = this.rngState;
      x ^= x << 13;
      x ^= x >>> 17;
      x ^= x << 5;
      this.rngState = x >>> 0;
      u = this.rngState / 0x100000000;
    } else {
      u = Math.random();
    }
    return u * max;
  }

  renderToRgba(rgbaBuffer: Uint8ClampedArray): void {
    for (let i = 0; i < this.framebuffer.length; i++) {
      const colorIdx = this.framebuffer[i] & 0x0f;
      const [r, g, b] = PALETTE_RGB565[colorIdx];
      const off = i * 4;
      rgbaBuffer[off] = r;
      rgbaBuffer[off + 1] = g;
      rgbaBuffer[off + 2] = b;
      rgbaBuffer[off + 3] = 255;
    }
  }
}
