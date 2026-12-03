/**
 * Controlador principal de la interfaz de BIANYI 26 (书IANYI).
 * Diseño minimalista fiel al wireframe del usuario:
 * - Cabecera en 3 zonas: Logo `书IANYI 26`, barra compacta de control, y píldoras de navegación.
 * - En Consola: Cartucho físico `.shu` + Salida & Diagnósticos desplegable a la izquierda,
 *   Consola 3D completa al centro, y Metadatos / Telemetría desplegables a la derecha.
 */

import {
  cloneCartridge,
  parseShu,
  serializeShu,
  ShuCartridge,
} from '../cartridge/shuParser.ts';
import { BUILTIN_CARTRIDGES, ERROR_SNIPPET_PRESETS } from '../cartridges/index.ts';
import { compileBianScript, CompileResult } from '../compiler/pipeline.ts';
import { COLOR_DEPTH_BITS, COLOR_FORMAT, SCREEN_HEIGHT, SCREEN_WIDTH, VirtualHardware } from '../console/hardware.ts';
import { BianVM } from '../vm/vm.ts';
import logoUrl from './assets/bianyi-logo.png';
import shuMarkUrl from './assets/shu-mark.png';
import { CompilerInspectorPanel } from './compilerInspector.ts';
import { SpriteEditorPanel } from './spriteEditor.ts';
import { highlightBianScript } from './syntaxHighlight.ts';

type MainTab = 'console' | 'editor' | 'sprites' | 'inspector';

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class BianyiApp {
  private readonly root: HTMLElement;
  private activeTab: MainTab = 'console';
  private selectedCartridgeId = BUILTIN_CARTRIDGES[0].id;
  private activeFilename = BUILTIN_CARTRIDGES[0].filename;
  private isModifiedSnippet = false;
  private cartridge: ShuCartridge;
  private optimizeEnabled = true;
  private targetFps: 30 | 60 = 60;

  private readonly hardware = new VirtualHardware();
  private compileResult: CompileResult;
  private vm: BianVM | null = null;

  private isRunning = false;
  private rafId: number | null = null;
  private lastFrameTime = 0;
  private frameAccumulator = 0;

  private canvasCtx: CanvasRenderingContext2D | null = null;
  private imageData: ImageData | null = null;

  private spriteEditor: SpriteEditorPanel | null = null;
  private inspectorPanel: CompilerInspectorPanel | null = null;

  constructor(root: HTMLElement) {
    this.root = root;
    this.cartridge = parseShu(BUILTIN_CARTRIDGES[0].raw);
    this.compileResult = compileBianScript(this.cartridge.code, this.optimizeEnabled);
    this.buildShell();
    this.loadAndBoot(true);
  }

  private buildShell(): void {
    this.root.innerHTML = `
      <div class="app-shell">
        <header class="workspace-header" id="workspace-header">
          <div class="brand-lockup">
            <img src="${logoUrl}" alt="书IANYI" class="brand-logo-img" />
            <span class="brand-edition-big">26</span>
          </div>

          <div class="control-strip">
            <button class="btn btn-run" id="btn-run">▶ RUN</button>
            <button class="btn btn-stop" id="btn-stop">■ STOP</button>
            <button class="btn btn-step" id="btn-step">⏭ STEP</button>
            <label class="opt-toggle" id="opt-toggle-btn" title="Alternar optimizaciones sobre AST, TAC y CFG">
              <span>Optimizaciones:</span>
              <span class="opt-pill on" id="opt-pill">ON</span>
            </label>
            <select id="fps-select" class="cart-select" title="Frecuencia de cuadro">
              <option value="60" selected>60 FPS</option>
              <option value="30">30 FPS</option>
            </select>
            <button class="btn btn-accent" id="btn-import-shu">Importar .shu</button>
            <button class="btn btn-accent" id="btn-export-shu">Exportar .shu</button>
            <input type="file" id="shu-file-input" accept=".shu" class="hidden" />
          </div>

          <nav class="nav-pills-stack" id="nav-pills">
            <button class="pill-tab-btn active" data-tab="console">Consola</button>
            <button class="pill-tab-btn" data-tab="editor">Editor + Sprites</button>
            <button class="pill-tab-btn" data-tab="inspector">Inspector del compilador</button>
          </nav>
        </header>

        <main>
          <!-- TAB 1: CONSOLA 3D EN 3 COLUMNAS FIEL AL MOCKUP -->
          <section id="tab-console" class="console-workbench">
            <!-- COLUMNA IZQUIERDA: Cartucho físico + Diagnósticos desplegables -->
            <aside class="col-left">
              <div class="shu-cartridge-widget" title="Selecciona un libro .shu">
                <div class="shu-cart-top">
                  <div class="shu-cart-label">
                    <select id="cartridge-select" class="shu-cart-select" aria-label="Cartucho .shu activo">
                      ${BUILTIN_CARTRIDGES.map(
                        (c) => `<option value="${c.id}">${esc(c.filename)}</option>`,
                      ).join('')}
                    </select>
                  </div>
                </div>
                <div class="shu-cart-notch">
                  <div class="shu-cart-pins"></div>
                </div>
                <div class="shu-cart-caption" id="active-cart-label">Snake 26</div>
              </div>

              <details class="minimal-drawer" id="drawer-diagnostics">
                <summary>
                  <span class="drawer-left-title">
                    <span class="drawer-chevron">▶</span>
                    <span>Salida &amp; Diagnósticos</span>
                  </span>
                  <span class="drawer-pill" id="diag-summary-pill">OK</span>
                </summary>
                <div class="drawer-body">
                  <div class="diag-list" id="console-diagnostics"></div>
                </div>
              </details>
            </aside>

            <!-- COLUMNA CENTRAL: Consola 3D completa sin recortes -->
            <div class="col-center">
              <div class="console-3d-wrap">
                <div class="console-front">
                  <span class="console-corner-26">26</span>

                  <div class="screen-frame">
                    <div class="screen-top-strip"></div>
                    <canvas id="console-screen" class="console-canvas" width="128" height="128"></canvas>
                  </div>

                  <img src="${logoUrl}" alt="书IANYI" class="console-logo-ink" />

                  <div class="handheld-controls">
                    <div class="dpad-diamond" aria-label="Cruceta direccional">
                      <button class="dpad-circle dpad-up" data-btn="2" title="Arriba (Flecha Arriba)">
                        <svg viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6"/></svg>
                      </button>
                      <button class="dpad-circle dpad-left" data-btn="0" title="Izquierda (Flecha Izquierda)">
                        <svg viewBox="0 0 24 24"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>
                      </button>
                      <button class="dpad-circle dpad-right" data-btn="1" title="Derecha (Flecha Derecha)">
                        <svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg>
                      </button>
                      <button class="dpad-circle dpad-down" data-btn="3" title="Abajo (Flecha Abajo)">
                        <svg viewBox="0 0 24 24"><path d="M12 5v14M6 13l6 6 6-6"/></svg>
                      </button>
                    </div>

                    <div class="ab-staggered">
                      <div class="ab-unit yi">
                        <button class="ab-btn" data-btn="5" title="Botón yī (Tecla X)">yī</button>
                        <span class="ab-hint">(x)</span>
                      </div>
                      <div class="ab-unit er">
                        <button class="ab-btn" data-btn="4" title="Botón èr (Tecla Z)">èr</button>
                        <span class="ab-hint">(z)</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div class="console-side-right" aria-hidden="true">
                  <div class="side-shu-watermark" style="-webkit-mask-image:url('${shuMarkUrl}');mask-image:url('${shuMarkUrl}');"></div>
                </div>
                <div class="console-side-bottom" aria-hidden="true"></div>
              </div>

              <div class="console-status-strip">
                <div class="led-indicator">
                  <span class="led-dot" id="console-led"></span>
                  <span id="console-status-text">LISTO</span>
                </div>
                <span id="screen-cart-name">snake.shu</span>
                <span id="screen-opt-state">OPT: ON</span>
                <span id="screen-color-depth">${COLOR_DEPTH_BITS}-BIT ${COLOR_FORMAT}</span>
              </div>
            </div>

            <!-- COLUMNA DERECHA: Metadatos y Telemetría desplegables -->
            <aside class="col-right">
              <details class="minimal-drawer" id="drawer-meta">
                <summary>
                  <span class="drawer-left-title">
                    <span class="drawer-chevron">▶</span>
                    <span>Cartucho .shu (libro activo)</span>
                  </span>
                  <span class="drawer-pill" id="meta-summary-pill">1.0</span>
                </summary>
                <div class="drawer-body">
                  <div class="meta-grid">
                    <div class="field-group">
                      <label for="meta-title">Título</label>
                      <input id="meta-title" class="text-input" type="text" />
                    </div>
                    <div class="field-group">
                      <label for="meta-author">Autor</label>
                      <input id="meta-author" class="text-input" type="text" />
                    </div>
                    <div class="field-group">
                      <label for="meta-desc">Descripción</label>
                      <input id="meta-desc" class="text-input" type="text" />
                    </div>
                  </div>
                </div>
              </details>

              <details class="minimal-drawer" id="drawer-telemetry">
                <summary>
                  <span class="drawer-left-title">
                    <span class="drawer-chevron">▶</span>
                    <span>Telemetría del Compilador</span>
                  </span>
                  <span class="drawer-pill" id="telemetry-summary-pill">TAC / CFG</span>
                </summary>
                <div class="drawer-body">
                  <div class="kpi-grid" id="console-kpis"></div>
                  <button class="btn" id="jump-to-ir-btn" style="align-self:flex-end;">Inspeccionar CFG &amp; TAC →</button>
                </div>
              </details>
            </aside>
          </section>

          <!-- TAB 2: EDITOR DE CODIGO -->
          <section id="tab-editor" class="hidden">
            <div class="editor-sprite-workbench">
            <div class="panel-card">
              <div class="editor-toolbar">
                <div class="preset-bar">
                  <span style="font-size:12px;color:var(--text-muted);font-weight:700">Probar errores:</span>
                  ${ERROR_SNIPPET_PRESETS.map(
                    (p, idx) =>
                      `<button class="btn" data-error-preset="${idx}" title="${esc(p.description)}">${esc(p.label)}</button>`,
                  ).join('')}
                  <button class="btn" id="btn-restore-cart">Restaurar cartucho</button>
                </div>
                <div class="toolbar-controls">
                  <span id="editor-cursor-info" style="font-family:var(--font-mono);font-size:12px;color:var(--text-muted)">Ln 1, Col 1</span>
                  <button class="btn btn-run" id="btn-compile-run">Compilar y Ejecutar (Ctrl+Enter)</button>
                </div>
              </div>

              <div class="editor-shell">
                <div class="line-gutter" id="editor-gutter"></div>
                <div class="editor-stack">
                  <pre class="editor-highlight" id="editor-highlight" aria-hidden="true"></pre>
                  <textarea id="code-textarea" class="editor-textarea" spellcheck="false" autocomplete="off" autocapitalize="off"></textarea>
                </div>
              </div>

              <div class="diag-list" id="editor-diagnostics" style="max-height:130px;"></div>
            </div>

            <!-- Editor de sprites integrado en la misma consola de trabajo -->
            <section id="tab-sprites"></section>
            </div>
          </section>

          <!-- TAB 4: INSPECTOR DEL COMPILADOR -->
          <section id="tab-inspector" class="hidden"></section>
        </main>
      </div>
    `;

    const canvas = this.root.querySelector<HTMLCanvasElement>('#console-screen')!;
    this.canvasCtx = canvas.getContext('2d');
    if (this.canvasCtx) {
      this.imageData = this.canvasCtx.createImageData(SCREEN_WIDTH, SCREEN_HEIGHT);
    }

    this.spriteEditor = new SpriteEditorPanel(
      this.root.querySelector<HTMLElement>('#tab-sprites')!,
      this.cartridge.sprites,
      (updatedSprites) => {
        this.cartridge.sprites = updatedSprites;
        this.hardware.setSprites(updatedSprites);
        if (this.activeTab === 'editor' || this.activeTab === 'sprites') {
          this.renderEditorSpritesPreview();
        }
      },
      () => {
        if (this.activeTab === 'editor' || this.activeTab === 'sprites') {
          this.renderEditorSpritesPreview();
        }
      },
    );

    this.inspectorPanel = new CompilerInspectorPanel(
      this.root.querySelector<HTMLElement>('#tab-inspector')!,
      {
        onVmPrepare: (fnName) => {
          this.stopLoop();
          if (this.vm) {
            if (fnName !== '__top__' && this.vm.hasFunction('__top__') && this.vm.getGlobals().every((g) => g === 0)) {
              this.vm.runTopLevel();
            }
            this.vm.prepareCall(fnName);
            this.updateStatusUi('paused', `STEP ${fnName}`);
            this.inspectorPanel?.update(this.compileResult, this.vm);
          }
        },
        onVmStep: () => this.stepOnce(),
        onVmRun: () => this.startLoop(),
        onVmReset: () => this.loadAndBoot(false),
      },
    );

    this.bindUiEvents();
    this.syncMetaInputs();
    this.syncCodeEditor();
  }

  private bindUiEvents(): void {
    this.root.querySelectorAll<HTMLElement>('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.switchTab(btn.dataset.tab as MainTab);
      });
    });

    this.root.querySelector('#jump-to-ir-btn')?.addEventListener('click', () => {
      this.switchTab('inspector');
      this.inspectorPanel?.setSubtab('ir');
    });

    const cartSelect = this.root.querySelector<HTMLSelectElement>('#cartridge-select')!;
    cartSelect.addEventListener('change', () => {
      const entry = BUILTIN_CARTRIDGES.find((c) => c.id === cartSelect.value);
      if (!entry) return;
      this.selectedCartridgeId = entry.id;
      this.activeFilename = entry.filename;
      this.isModifiedSnippet = false;
      this.cartridge = parseShu(entry.raw);
      this.syncMetaInputs();
      this.syncCodeEditor();
      this.spriteEditor?.setSprites(this.cartridge.sprites);
      this.loadAndBoot(true);
    });

    this.root.querySelector('#btn-run')?.addEventListener('click', () => {
      this.loadAndBoot(true);
    });
    this.root.querySelector('#btn-stop')?.addEventListener('click', () => {
      this.stopLoop();
      this.updateStatusUi('paused', 'DETENIDO');
    });
    this.root.querySelector('#btn-step')?.addEventListener('click', () => {
      this.stepOnce();
    });

    this.root.querySelector('#opt-toggle-btn')?.addEventListener('click', () => {
      this.optimizeEnabled = !this.optimizeEnabled;
      const pill = this.root.querySelector('#opt-pill')!;
      pill.textContent = this.optimizeEnabled ? 'ON' : 'OFF';
      pill.className = `opt-pill ${this.optimizeEnabled ? 'on' : 'off'}`;
      // Al cambiar de bytecode el framebuffer se reinicia; siempre arrancamos
      // de nuevo para que la consola vuelva a dibujar y no quede en negro si
      // estaba pausada o detenida antes del cambio.
      this.loadAndBoot(true);
    });

    const fpsSelect = this.root.querySelector<HTMLSelectElement>('#fps-select')!;
    fpsSelect.addEventListener('change', () => {
      this.targetFps = Number(fpsSelect.value) === 30 ? 30 : 60;
    });

    const fileInput = this.root.querySelector<HTMLInputElement>('#shu-file-input')!;
    this.root.querySelector('#btn-import-shu')?.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', async () => {
      const file = fileInput.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        this.cartridge = parseShu(text);
        this.activeFilename = file.name;
        this.isModifiedSnippet = false;
        this.syncMetaInputs();
        this.syncCodeEditor();
        this.spriteEditor?.setSprites(this.cartridge.sprites);
        this.loadAndBoot(true);
      } catch (err) {
        this.stopLoop();
        this.updateStatusUi('error', 'ERROR .SHU');
        const msg = err instanceof Error ? err.message : String(err);
        const diagEl = this.root.querySelector('#console-diagnostics');
        if (diagEl) {
          diagEl.innerHTML = `<div class="diag-item error">${esc(msg)}</div>`;
        }
        const drawer = this.root.querySelector<HTMLDetailsElement>('#drawer-diagnostics');
        if (drawer) drawer.open = true;
      } finally {
        fileInput.value = '';
      }
    });

    this.root.querySelector('#btn-export-shu')?.addEventListener('click', () => {
      const shuText = serializeShu(this.cartridge);
      const blob = new Blob([shuText], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const slug = (this.cartridge.meta.title || 'cartucho')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '');
      a.href = url;
      a.download = `${slug || 'cartucho'}.shu`;
      a.click();
      URL.revokeObjectURL(url);
    });

    const titleIn = this.root.querySelector<HTMLInputElement>('#meta-title')!;
    const authorIn = this.root.querySelector<HTMLInputElement>('#meta-author')!;
    const descIn = this.root.querySelector<HTMLInputElement>('#meta-desc')!;
    titleIn.addEventListener('input', () => {
      this.cartridge.meta.title = titleIn.value;
      this.updateCartridgeBadge();
    });
    authorIn.addEventListener('input', () => {
      this.cartridge.meta.author = authorIn.value;
    });
    descIn.addEventListener('input', () => {
      this.cartridge.meta.description = descIn.value;
    });

    const textarea = this.root.querySelector<HTMLTextAreaElement>('#code-textarea')!;
    const highlight = this.root.querySelector<HTMLElement>('#editor-highlight')!;
    const gutter = this.root.querySelector<HTMLElement>('#editor-gutter')!;

    textarea.addEventListener('input', () => {
      this.cartridge.code = textarea.value;
      this.isModifiedSnippet = true;
      this.updateCartridgeBadge();
      this.updateEditorHighlight();
      this.updateCursorInfo();
      if (this.activeTab === 'editor' || this.activeTab === 'sprites') {
        this.renderEditorSpritesPreview();
      }
    });
    textarea.addEventListener('scroll', () => {
      highlight.scrollTop = textarea.scrollTop;
      highlight.scrollLeft = textarea.scrollLeft;
      gutter.scrollTop = textarea.scrollTop;
    });
    textarea.addEventListener('click', () => this.updateCursorInfo());
    textarea.addEventListener('keyup', () => this.updateCursorInfo());
    textarea.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        this.loadAndBoot(true);
        this.switchTab('console');
        return;
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;
        textarea.value = textarea.value.slice(0, start) + '  ' + textarea.value.slice(end);
        textarea.selectionStart = textarea.selectionEnd = start + 2;
        this.cartridge.code = textarea.value;
        this.updateEditorHighlight();
      }
    });

    this.root.querySelector('#btn-compile-run')?.addEventListener('click', () => {
      this.loadAndBoot(true);
      this.switchTab('console');
    });

    this.root.querySelectorAll<HTMLElement>('[data-error-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.errorPreset);
        const preset = ERROR_SNIPPET_PRESETS[idx];
        if (!preset) return;
        this.cartridge.code = preset.code;
        this.isModifiedSnippet = true;
        this.updateCartridgeBadge();
        this.syncCodeEditor();
        this.loadAndBoot(true);
      });
    });

    this.root.querySelector('#btn-restore-cart')?.addEventListener('click', () => {
      const entry = BUILTIN_CARTRIDGES.find((c) => c.id === this.selectedCartridgeId);
      if (!entry) return;
      this.isModifiedSnippet = false;
      this.cartridge = cloneCartridge(parseShu(entry.raw));
      this.syncMetaInputs();
      this.syncCodeEditor();
      this.spriteEditor?.setSprites(this.cartridge.sprites);
      this.loadAndBoot(true);
    });

    this.root.querySelectorAll<HTMLElement>('[data-btn]').forEach((el) => {
      const btnId = Number(el.dataset.btn);
      const press = (e: Event) => {
        e.preventDefault();
        if ((this.activeTab === 'editor' || this.activeTab === 'sprites') && btnId <= 3) {
          const delta = btnId === 0 || btnId === 2 ? -1 : 1;
          this.spriteEditor?.moveActiveSprite(delta);
          el.classList.add('pressed');
          return;
        }
        this.activateConsoleForInput();
        el.classList.add('pressed');
        this.hardware.setButton(btnId, true);
      };
      const release = () => {
        el.classList.remove('pressed');
        this.hardware.setButton(btnId, false);
      };
      el.addEventListener('pointerdown', press);
      el.addEventListener('pointerup', release);
      el.addEventListener('pointerleave', release);
      el.addEventListener('pointercancel', release);
    });

    const keyToButton = (e: KeyboardEvent): number | null => {
      switch (e.code) {
        case 'ArrowLeft':
          return 0;
        case 'ArrowRight':
          return 1;
        case 'ArrowUp':
          return 2;
        case 'ArrowDown':
          return 3;
        case 'KeyZ':
          return 4;
        case 'KeyX':
          return 5;
        default:
          return null;
      }
    };

    window.addEventListener('keydown', (e) => {
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'TEXTAREA' || activeTag === 'INPUT' || activeTag === 'SELECT') {
        return;
      }
      const btnId = keyToButton(e);
      if (btnId !== null) {
        e.preventDefault();
        if ((this.activeTab === 'editor' || this.activeTab === 'sprites') && btnId <= 3) {
          const delta = btnId === 0 || btnId === 2 ? -1 : 1;
          this.spriteEditor?.moveActiveSprite(delta);
          return;
        }
        this.activateConsoleForInput();
        this.hardware.setButton(btnId, true);
        this.root.querySelector(`[data-btn="${btnId}"]`)?.classList.add('pressed');
      }
    });

    window.addEventListener('keyup', (e) => {
      const btnId = keyToButton(e);
      if (btnId !== null) {
        this.hardware.setButton(btnId, false);
        this.root.querySelector(`[data-btn="${btnId}"]`)?.classList.remove('pressed');
      }
    });
  }

  private switchTab(tab: MainTab): void {
    const previousTab = this.activeTab;
    this.activeTab = tab;
    this.root.querySelectorAll<HTMLElement>('[data-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tab);
    });

    const header = this.root.querySelector('#workspace-header');
    const navPills = this.root.querySelector('#nav-pills');
    const isConsole = tab === 'console';
    header?.classList.toggle('compact-mode', !isConsole);
    navPills?.classList.toggle('compact-row', !isConsole);

    const sections: Record<MainTab, string> = {
      console: '#tab-console',
      editor: '#tab-editor',
      sprites: '#tab-sprites',
      inspector: '#tab-inspector',
    };
    for (const [k, sel] of Object.entries(sections)) {
      // Editor y Sprites viven en el mismo espacio de trabajo y conservan
      // visible la consola física para que el preview se vea como un juego.
      const visible = tab === 'editor' || tab === 'sprites'
        ? (k === 'console' || k === 'editor' || k === 'sprites')
        : k === tab;
      this.root.querySelector(sel)?.classList.toggle('hidden', !visible);
    }
    if (tab === 'inspector') {
      this.inspectorPanel?.update(this.compileResult, this.vm);
    }

    if (tab === 'console' && (previousTab === 'editor' || previousTab === 'sprites')) {
      this.loadAndBoot(true);
    }

    if (tab === 'editor' || tab === 'sprites') {
      // El juego sigue procesando entradas mientras el editor está abierto;
      // el preview se dibuja después de cada cambio sin bloquear la consola.
      this.renderEditorSpritesPreview();
    }
  }

  private activateConsoleForInput(): void {
    if (this.activeTab === 'editor' || this.activeTab === 'sprites') {
      this.switchTab('console');
    }
  }

  /** Renderiza el editor y el sprite activo dentro de la pantalla 128x128. */
  private renderEditorSpritesPreview(): void {
    const sprite = this.spriteEditor?.getActiveSprite() ?? this.cartridge.sprites[0] ?? [];
    this.hardware.cls(1);
    this.hardware.rectfill(2, 2, 124, 124, 0);
    this.hardware.rect(2, 2, 124, 124, 12);
    this.hardware.print('EDITOR + SPRITES', 8, 7, 10);
    this.hardware.line(8, 15, 119, 15, 6);

    // La pantalla es de 128x128: dos columnas superiores y una franja inferior.
    // El código se recorta para no invadir la zona visual del sprite.
    this.hardware.print('CODIGO', 8, 21, 11);
    const codeLines = this.cartridge.code
      .split('\n')
      .filter((line) => line.trim().length > 0)
      .slice(0, 6);
    codeLines.forEach((line, index) => {
      const compact = line.trim().replace(/--.*$/, '').replace(/\s+/g, ' ').slice(0, 11);
      if (compact.length > 0) this.hardware.print(compact, 8, 29 + index * 6, 7);
    });

    this.hardware.print('SPRITE 0', 73, 21, 12);
    const gridX = 76;
    const gridY = 29;
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const color = (sprite[row * 8 + col] ?? 0) & 0x0f;
        this.hardware.rectfill(gridX + col * 5, gridY + row * 5, 4, 4, color);
      }
    }

    this.hardware.line(8, 67, 119, 67, 5);
    this.hardware.print('PALETA 0-F', 8, 71, 14);
    for (let color = 0; color < 16; color++) {
      const x = 8 + (color % 8) * 7;
      const y = 78 + Math.floor(color / 8) * 7;
      this.hardware.rectfill(x, y, 5, 5, color);
    }

    this.hardware.print('HEX', 8, 101, 13);
    for (let row = 0; row < 4; row++) {
      let hex = '';
      for (let col = 0; col < 8; col++) {
        hex += ((sprite[row * 8 + col] ?? 0) & 0x0f).toString(16);
      }
      this.hardware.print(hex, 26, 101 + row * 6, 7);
    }
    this.hardware.print('__GFX__', 70, 101, 10);
    this.flushFramebuffer();
  }

  private syncMetaInputs(): void {
    const titleIn = this.root.querySelector<HTMLInputElement>('#meta-title');
    const authorIn = this.root.querySelector<HTMLInputElement>('#meta-author');
    const descIn = this.root.querySelector<HTMLInputElement>('#meta-desc');
    if (titleIn) titleIn.value = this.cartridge.meta.title;
    if (authorIn) authorIn.value = this.cartridge.meta.author;
    if (descIn) descIn.value = this.cartridge.meta.description;
    this.updateCartridgeBadge();
  }

  private updateCartridgeBadge(): void {
    const suffix = this.isModifiedSnippet ? ' (modificado)' : '';
    const label = this.root.querySelector('#active-cart-label');
    if (label) label.textContent = `${this.cartridge.meta.title}${suffix}`;
    const footerName = this.root.querySelector('#screen-cart-name');
    if (footerName) footerName.textContent = `${this.activeFilename}${suffix}`;
    const metaPill = this.root.querySelector('#meta-summary-pill');
    if (metaPill) metaPill.textContent = this.cartridge.meta.title || '1.0';
  }

  private syncCodeEditor(): void {
    const textarea = this.root.querySelector<HTMLTextAreaElement>('#code-textarea');
    if (textarea) {
      textarea.value = this.cartridge.code;
    }
    this.updateEditorHighlight();
    this.updateCursorInfo();
  }

  private updateEditorHighlight(): void {
    const highlight = this.root.querySelector<HTMLElement>('#editor-highlight');
    const gutter = this.root.querySelector<HTMLElement>('#editor-gutter');
    if (highlight) {
      highlight.innerHTML = highlightBianScript(this.cartridge.code);
    }
    if (gutter) {
      const errorLines = new Set(this.compileResult?.errors.map((e) => e.line) ?? []);
      const lineCount = Math.max(1, this.cartridge.code.split('\n').length);
      gutter.innerHTML = Array.from({ length: lineCount }, (_, i) => {
        const ln = i + 1;
        return `<div class="gutter-line ${errorLines.has(ln) ? 'has-error' : ''}">${ln}</div>`;
      }).join('');
    }
  }

  private updateCursorInfo(): void {
    const textarea = this.root.querySelector<HTMLTextAreaElement>('#code-textarea');
    const info = this.root.querySelector<HTMLElement>('#editor-cursor-info');
    if (!textarea || !info) return;
    const pos = textarea.selectionStart ?? 0;
    const before = textarea.value.slice(0, pos);
    const lines = before.split('\n');
    const ln = lines.length;
    const col = lines[lines.length - 1].length + 1;
    info.textContent = `Ln ${ln}, Col ${col}`;
  }

  private loadAndBoot(autoRun: boolean): void {
    this.stopLoop();
    this.hardware.reset(this.cartridge.sprites);
    this.compileResult = compileBianScript(this.cartridge.code, this.optimizeEnabled);

    const optState = this.root.querySelector('#screen-opt-state');
    if (optState) optState.textContent = `OPT: ${this.optimizeEnabled ? 'ON' : 'OFF'}`;

    this.updateEditorHighlight();
    this.renderDiagnosticsAndKpis();

    if (!this.compileResult.success || !this.compileResult.activeBytecode) {
      this.vm = null;
      this.hardware.cls(1);
      this.hardware.print('ERROR DE COMPILACION', 18, 52, 8);
      this.hardware.print('REVISA DIAGNOSTICOS', 20, 64, 7);
      this.flushFramebuffer();
      this.updateStatusUi('error', 'ERROR COMPIL.');
      this.inspectorPanel?.update(this.compileResult, null);
      return;
    }

    this.vm = new BianVM(this.compileResult.activeBytecode, this.hardware);
    if (autoRun) {
      this.vm.boot();
      if (this.vm.getError()) {
        this.flushFramebuffer();
        this.renderDiagnosticsAndKpis();
        this.updateStatusUi('error', 'ERROR VM');
        this.inspectorPanel?.update(this.compileResult, this.vm);
        return;
      }
      if (this.vm.hasFunction('_draw')) {
        this.vm.callFunction('_draw');
      }
      this.flushFramebuffer();
      if (this.vm.hasFunction('_update') || this.vm.hasFunction('_draw')) {
        this.startLoop();
      } else {
        this.updateStatusUi('paused', 'EJECUTADO');
      }
    } else {
      const entryFn = this.vm.hasFunction('__top__') ? '__top__' : '_init';
      this.vm.prepareCall(entryFn);
      this.flushFramebuffer();
      this.updateStatusUi('paused', `STEP ${entryFn}`);
    }

    this.inspectorPanel?.update(this.compileResult, this.vm);
    if (this.activeTab === 'editor' || this.activeTab === 'sprites') {
      this.renderEditorSpritesPreview();
    }
  }

  private stepOnce(): void {
    this.stopLoop();
    if (!this.compileResult.success || !this.compileResult.activeBytecode) return;
    if (!this.vm) {
      this.vm = new BianVM(this.compileResult.activeBytecode, this.hardware);
    }
    if (this.vm.isHalted()) {
      const target = this.vm.hasFunction('_update')
        ? '_update'
        : this.vm.hasFunction('_init')
          ? '_init'
          : '__top__';
      this.vm.prepareCall(target);
    }
    this.vm.step();
    this.flushFramebuffer();
    this.renderDiagnosticsAndKpis();
    this.updateStatusUi(
      this.vm.getError() ? 'error' : 'paused',
      this.vm.getError() ? 'ERROR VM' : `IP=${this.vm.getSnapshot().ip}`,
    );
    this.inspectorPanel?.update(this.compileResult, this.vm);
  }

  private startLoop(): void {
    if (!this.vm || this.isRunning) return;
    this.isRunning = true;
    this.lastFrameTime = performance.now();
    this.frameAccumulator = 0;
    this.updateStatusUi('running', `CORRIENDO · ${this.targetFps} FPS`);

    const tick = (now: number) => {
      if (!this.isRunning || !this.vm) return;
      const dt = Math.min(100, now - this.lastFrameTime);
      this.lastFrameTime = now;
      this.frameAccumulator += dt;
      const stepMs = 1000 / this.targetFps;

      let updated = false;
      while (this.frameAccumulator >= stepMs) {
        this.vm.tickFrame();
        this.frameAccumulator -= stepMs;
        updated = true;
        if (this.vm.getError()) {
          this.stopLoop();
          this.flushFramebuffer();
          this.renderDiagnosticsAndKpis();
          this.updateStatusUi('error', 'ERROR VM');
          this.inspectorPanel?.update(this.compileResult, this.vm);
          return;
        }
      }

      if (updated) {
        if (this.activeTab === 'console') {
          this.flushFramebuffer();
        }
        // El Inspector se actualiza mediante sus acciones (STEP/RUN/RESET) y
        // al cambiar de subpestaña. Redibujarlo por frame reemplazaba sus
        // botones y hacía imposible pulsar STEP mientras la VM corría.
      }

      this.rafId = requestAnimationFrame(tick);
    };

    this.rafId = requestAnimationFrame(tick);
  }

  private stopLoop(): void {
    this.isRunning = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private flushFramebuffer(): void {
    if (!this.canvasCtx || !this.imageData) return;
    this.hardware.renderToRgba(this.imageData.data);
    this.canvasCtx.putImageData(this.imageData, 0, 0);
  }

  private updateStatusUi(state: 'running' | 'paused' | 'error', text: string): void {
    const led = this.root.querySelector('#console-led');
    const txt = this.root.querySelector('#console-status-text');
    if (led) led.className = `led-dot ${state}`;
    if (txt) txt.textContent = text;
  }

  private renderDiagnosticsAndKpis(): void {
    const res = this.compileResult;
    const m = res.optimizationResult?.metrics;
    const bm = res.bytecodeMetrics;

    const kpiEl = this.root.querySelector('#console-kpis');
    if (kpiEl) {
      kpiEl.innerHTML = `
        <div class="kpi-box">
          <div class="kpi-label">Tokens</div>
          <div class="kpi-value">${res.lexResult.tokens.length}</div>
          <div class="kpi-sub">${res.lexResult.errors.length} err. léxicos</div>
        </div>
        <div class="kpi-box">
          <div class="kpi-label">TAC (IR)</div>
          <div class="kpi-value">${m ? `${m.tacBefore} → ${m.tacAfter}` : '-'}</div>
          <div class="kpi-sub">${m ? `-${m.tacEliminated} instr. TAC` : 'N/A'}</div>
        </div>
        <div class="kpi-box">
          <div class="kpi-label">Bloques Muertos</div>
          <div class="kpi-value">${m ? m.deadBlocksRemoved : '-'}</div>
          <div class="kpi-sub">${m ? `CFG: ${m.blocksBefore} → ${m.blocksAfter}` : 'N/A'}</div>
        </div>
        <div class="kpi-box">
          <div class="kpi-label">Bytecode VM</div>
          <div class="kpi-value">${bm ? `${bm.before} → ${bm.after}` : '-'}</div>
          <div class="kpi-sub">${bm ? `-${bm.reduced} (${bm.reductionPct}%)` : 'N/A'}</div>
        </div>
      `;
    }

    const telemPill = this.root.querySelector('#telemetry-summary-pill');
    if (telemPill) {
      telemPill.textContent =
        m && bm ? `TAC ${m.tacBefore}→${m.tacAfter} · -${bm.reductionPct}%` : `${res.lexResult.tokens.length} tok`;
    }

    const items: string[] = [];
    for (const err of res.errors) {
      items.push(`<div class="diag-item error">${esc(err.formatted)}</div>`);
    }
    for (const warn of res.warnings) {
      items.push(`<div class="diag-item warning">${esc(warn.formatted)}</div>`);
    }
    const vmErr = this.vm?.getError();
    if (vmErr) {
      items.push(`<div class="diag-item error">${esc(vmErr)}</div>`);
    }

    const totalErrors = res.errors.length + (vmErr ? 1 : 0);
    const diagPill = this.root.querySelector('#diag-summary-pill');
    if (diagPill) {
      if (totalErrors > 0) {
        diagPill.textContent = `${totalErrors} err`;
        diagPill.className = 'drawer-pill err';
      } else if (res.warnings.length > 0) {
        diagPill.textContent = `${res.warnings.length} adv`;
        diagPill.className = 'drawer-pill';
      } else {
        diagPill.textContent = 'OK';
        diagPill.className = 'drawer-pill';
      }
    }

    // Si hay errores de compilación/VM, abrir automáticamente el desplegable para visibilidad inmediata
    const diagDrawer = this.root.querySelector<HTMLDetailsElement>('#drawer-diagnostics');
    if (diagDrawer && totalErrors > 0) {
      diagDrawer.open = true;
    }

    if (items.length === 0) {
      items.push(
        `<div class="diag-item ok">Compilación exitosa (${this.optimizeEnabled ? 'Optimizaciones ON' : 'Optimizaciones OFF'}). Sin errores ni advertencias.</div>`,
      );
    }

    const html = items.join('');
    const consoleDiag = this.root.querySelector('#console-diagnostics');
    const editorDiag = this.root.querySelector('#editor-diagnostics');
    if (consoleDiag) consoleDiag.innerHTML = html;
    if (editorDiag) editorDiag.innerHTML = html;
  }
}
