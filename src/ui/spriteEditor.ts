/**
 * Editor de Sprites 8x8 integrado para la sección `__gfx__` de los cartuchos `.shu`.
 */

import { createEmptySprite, SPRITE_SIZE } from '../cartridge/shuParser.ts';
import { BIANYI_PALETTE, COLOR_FORMAT, PALETTE_RGB565 } from '../console/hardware.ts';

export class SpriteEditorPanel {
  private readonly container: HTMLElement;
  private sprites: number[][];
  private activeSpriteId = 0;
  private activeColor = 7;
  private isPainting = false;
  private paintColor = 7;
  private clipboard: number[] | null = null;
  private readonly onChange: (sprites: number[][]) => void;
  private readonly onActiveSpriteChange?: () => void;

  constructor(
    container: HTMLElement,
    sprites: number[][],
    onChange: (sprites: number[][]) => void,
    onActiveSpriteChange?: () => void,
  ) {
    this.container = container;
    this.sprites = sprites;
    this.onChange = onChange;
    this.onActiveSpriteChange = onActiveSpriteChange;
    this.bindGlobalPointerUp();
    this.render();
  }

  setSprites(sprites: number[][]): void {
    this.sprites = sprites;
    if (this.activeSpriteId >= sprites.length) {
      this.activeSpriteId = 0;
    }
    this.render();
  }

  getActiveSprite(): number[] {
    return [...this.getCurrentSprite()];
  }

  moveActiveSprite(delta: number): void {
    const bankCount = Math.min(32, Math.max(16, this.sprites.length));
    this.activeSpriteId = (this.activeSpriteId + delta + bankCount) % bankCount;
    this.render();
    this.onActiveSpriteChange?.();
  }

  private bindGlobalPointerUp(): void {
    window.addEventListener('pointerup', () => {
      this.isPainting = false;
    });
  }

  private getCurrentSprite(): number[] {
    if (!this.sprites[this.activeSpriteId]) {
      this.sprites[this.activeSpriteId] = createEmptySprite();
    }
    return this.sprites[this.activeSpriteId];
  }

  private setPixel(index: number, color: number): void {
    const sprite = this.getCurrentSprite();
    if (sprite[index] === color) return;
    sprite[index] = color;
    this.onChange(this.sprites);
    this.updateCanvasPreviewOnly();
  }

  private updateCanvasPreviewOnly(): void {
    const cells = this.container.querySelectorAll<HTMLElement>('.sprite-cell');
    const sprite = this.getCurrentSprite();
    cells.forEach((cell, idx) => {
      const c = sprite[idx] ?? 0;
      if (c === 0) {
        cell.classList.add('zero-bg');
        cell.style.backgroundColor = '';
      } else {
        cell.classList.remove('zero-bg');
        cell.style.backgroundColor = BIANYI_PALETTE[c];
      }
    });

    const thumb = this.container.querySelector<HTMLCanvasElement>(
      `.bank-thumb[data-id="${this.activeSpriteId}"]`,
    );
    if (thumb) {
      this.drawThumb(thumb, sprite);
    }

    const hexEl = this.container.querySelector<HTMLElement>('#sprite-hex-preview');
    if (hexEl) {
      hexEl.textContent = this.formatSpriteHex(sprite);
    }
  }

  private drawThumb(canvas: HTMLCanvasElement, sprite: number[]): void {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const img = ctx.createImageData(SPRITE_SIZE, SPRITE_SIZE);
    for (let i = 0; i < 64; i++) {
      const c = (sprite[i] ?? 0) & 0x0f;
      const [r, g, b] = PALETTE_RGB565[c];
      const off = i * 4;
      img.data[off] = r;
      img.data[off + 1] = g;
      img.data[off + 2] = b;
      img.data[off + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }

  private formatSpriteHex(sprite: number[]): string {
    const rows: string[] = [`-- sprite ${this.activeSpriteId}`];
    for (let r = 0; r < SPRITE_SIZE; r++) {
      let line = '';
      for (let c = 0; c < SPRITE_SIZE; c++) {
        line += ((sprite[r * SPRITE_SIZE + c] ?? 0) & 0x0f).toString(16);
      }
      rows.push(line);
    }
    return rows.join('\n');
  }

  render(): void {
    const sprite = this.getCurrentSprite();
    const bankCount = Math.min(32, Math.max(16, this.sprites.length));

    this.container.innerHTML = `
      <div class="panel-card">
        <div class="card-title">
          <span>Editor de Sprites 8×8 — Slot #${this.activeSpriteId} (sección <code>__gfx__</code>)</span>
          <div class="toolbar-controls">
            <button class="btn" id="sp-clear">Limpiar</button>
            <button class="btn" id="sp-fliph">Voltear H</button>
            <button class="btn" id="sp-flipv">Voltear V</button>
            <button class="btn" id="sp-copy">Copiar</button>
            <button class="btn" id="sp-paste" ${this.clipboard ? '' : 'disabled'}>Pegar</button>
          </div>
        </div>

        <div class="sprite-layout">
          <div>
            <div class="sprite-grid" id="sprite-pixel-grid">
              ${sprite
                .map((px, idx) => {
                  const bg = px === 0 ? '' : `style="background:${BIANYI_PALETTE[px]}"`;
                  const zeroCls = px === 0 ? 'zero-bg' : '';
                  return `<div class="sprite-cell ${zeroCls}" data-px="${idx}" ${bg} title="(${idx % 8}, ${Math.floor(idx / 8)})"></div>`;
                })
                .join('')}
            </div>
            <div style="margin-top:8px;font-size:11px;color:var(--text-muted)">
              Clic izq: pintar con color <b>${this.activeColor.toString(16).toUpperCase()}</b> · Clic der: borrar a <b>0</b> (transparente en <code>spr()</code>)
            </div>
          </div>

          <div class="panel-card" style="background:var(--bg-surface-2)">
            <div class="card-title">Paleta 16 Colores (0–F) · salida ${COLOR_FORMAT}</div>
            <div class="palette-grid">
              ${BIANYI_PALETTE.map((hex, idx) => {
                const darkText = idx === 7 || idx === 10 || idx === 15 || idx === 6;
                return `<button class="palette-swatch ${idx === this.activeColor ? 'active' : ''}" data-color="${idx}" style="background:${hex};color:${darkText ? '#000' : '#fff'}" title="Color ${idx} (${hex})">${idx.toString(16).toUpperCase()}</button>`;
              }).join('')}
            </div>
            <div style="margin-top:8px;">
              <div style="font-size:11px;color:var(--text-muted);margin-bottom:4px;">Hex en <code>__gfx__</code>:</div>
              <pre class="code-pre" id="sprite-hex-preview" style="max-height:170px">${this.formatSpriteHex(sprite)}</pre>
            </div>
          </div>

          <div class="panel-card" style="background:var(--bg-surface-2)">
            <div class="card-title">Banco de Sprites (0–${bankCount - 1})</div>
            <div class="sprite-bank">
              ${Array.from({ length: bankCount }, (_, id) => `
                <button class="bank-item ${id === this.activeSpriteId ? 'active' : ''}" data-sprite-id="${id}">
                  <canvas class="bank-thumb" width="8" height="8" data-id="${id}"></canvas>
                  <span>#${id}</span>
                </button>
              `).join('')}
            </div>
          </div>
        </div>
      </div>
    `;

    // Renderizar miniaturas del banco
    this.container.querySelectorAll<HTMLCanvasElement>('.bank-thumb').forEach((cv) => {
      const id = Number(cv.dataset.id);
      this.drawThumb(cv, this.sprites[id] ?? createEmptySprite());
    });

    // Eventos de celda 8x8
    const grid = this.container.querySelector<HTMLElement>('#sprite-pixel-grid');
    grid?.addEventListener('contextmenu', (e) => e.preventDefault());
    grid?.querySelectorAll<HTMLElement>('.sprite-cell').forEach((cell) => {
      const pxIdx = Number(cell.dataset.px);
      cell.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.isPainting = true;
        this.paintColor = e.button === 2 ? 0 : this.activeColor;
        this.setPixel(pxIdx, this.paintColor);
      });
      cell.addEventListener('pointerenter', () => {
        if (this.isPainting) {
          this.setPixel(pxIdx, this.paintColor);
        }
      });
    });

    // Eventos de paleta
    this.container.querySelectorAll<HTMLElement>('.palette-swatch').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeColor = Number(btn.dataset.color);
        this.render();
      });
    });

    // Eventos de banco de sprites
    this.container.querySelectorAll<HTMLElement>('.bank-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeSpriteId = Number(btn.dataset.spriteId);
        this.render();
        this.onActiveSpriteChange?.();
      });
    });

    // Herramientas de sprite
    this.container.querySelector('#sp-clear')?.addEventListener('click', () => {
      this.sprites[this.activeSpriteId] = createEmptySprite();
      this.onChange(this.sprites);
      this.render();
    });

    this.container.querySelector('#sp-fliph')?.addEventListener('click', () => {
      const sp = this.getCurrentSprite();
      const next = createEmptySprite();
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          next[r * 8 + (7 - c)] = sp[r * 8 + c];
        }
      }
      this.sprites[this.activeSpriteId] = next;
      this.onChange(this.sprites);
      this.render();
    });

    this.container.querySelector('#sp-flipv')?.addEventListener('click', () => {
      const sp = this.getCurrentSprite();
      const next = createEmptySprite();
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          next[(7 - r) * 8 + c] = sp[r * 8 + c];
        }
      }
      this.sprites[this.activeSpriteId] = next;
      this.onChange(this.sprites);
      this.render();
    });

    this.container.querySelector('#sp-copy')?.addEventListener('click', () => {
      this.clipboard = [...this.getCurrentSprite()];
      this.render();
    });

    this.container.querySelector('#sp-paste')?.addEventListener('click', () => {
      if (!this.clipboard) return;
      this.sprites[this.activeSpriteId] = [...this.clipboard];
      this.onChange(this.sprites);
      this.render();
    });
  }
}
