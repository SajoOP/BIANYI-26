/**
 * Inspector Visual de las 5 Fases del Compilador (Extensión 2) +
 * Comparativa Interactiva de Optimizaciones sobre IR/CFG/Bytecode (Extensión 1).
 */

import { typeToString } from '../compiler/ast.ts';
import { formatTACInstruction } from '../compiler/ir.ts';
import { LEXER_DFA_STATES, LEXER_DFA_TRANSITIONS } from '../compiler/lexer.ts';
import { CompileResult } from '../compiler/pipeline.ts';
import { formatBytecodeInstruction } from '../vm/opcodes.ts';
import { BianVM, formatVMValue } from '../vm/vm.ts';
import { renderDecoratedASTHtml } from './astRenderer.ts';
import { renderCFGToSvg } from './cfgRenderer.ts';

export type InspectorPhaseTab = 'lex' | 'syntax' | 'semantic' | 'ir' | 'vm';

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface InspectorCallbacks {
  onVmPrepare: (fnName: string) => void;
  onVmStep: () => void;
  onVmRun: () => void;
  onVmReset: () => void;
}

export class CompilerInspectorPanel {
  private readonly container: HTMLElement;
  private activeSubtab: InspectorPhaseTab = 'lex';
  private selectedFnName = '__top__';
  private tokenFilter = '';
  private compileResult: CompileResult | null = null;
  private vm: BianVM | null = null;
  private readonly callbacks: InspectorCallbacks;

  constructor(container: HTMLElement, callbacks: InspectorCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
  }

  update(compileResult: CompileResult, vm: BianVM | null): void {
    this.compileResult = compileResult;
    this.vm = vm;
    if (compileResult.unoptimizedIR) {
      const exists = compileResult.unoptimizedIR.functions.some((f) => f.name === this.selectedFnName);
      if (!exists && compileResult.unoptimizedIR.functions.length > 0) {
        this.selectedFnName = compileResult.unoptimizedIR.functions[0].name;
      }
    }
    this.render();
  }

  setSubtab(tab: InspectorPhaseTab): void {
    this.activeSubtab = tab;
    this.render();
  }

  /** Solo la vista de VM necesita reconstruirse durante cada frame. */
  isVmTabActive(): boolean {
    return this.activeSubtab === 'vm';
  }

  render(): void {
    const res = this.compileResult;
    if (!res) {
      this.container.innerHTML = '<div class="panel-card">Compila un cartucho para inspeccionar sus fases.</div>';
      return;
    }

    const subtabs: Array<{ id: InspectorPhaseTab; label: string }> = [
      { id: 'lex', label: `1. Léxico (${res.lexResult.tokens.length} tokens)` },
      { id: 'syntax', label: '2. Sintáctico & FIRST/FOLLOW' },
      { id: 'semantic', label: '3. AST Decorado & Tabla Símbolos' },
      { id: 'ir', label: '4. IR (TAC) & CFG' },
      { id: 'vm', label: '5. Bytecode & VM' },
    ];

    let bodyHtml = '';
    if (this.activeSubtab === 'lex') bodyHtml = this.renderLexTab(res);
    else if (this.activeSubtab === 'syntax') bodyHtml = this.renderSyntaxTab(res);
    else if (this.activeSubtab === 'semantic') bodyHtml = this.renderSemanticTab(res);
    else if (this.activeSubtab === 'ir') bodyHtml = this.renderIrTab(res);
    else bodyHtml = this.renderVmTab(res, this.vm);

    this.container.innerHTML = `
      <div class="panel-card">
        <div class="inspector-subtabs">
          ${subtabs
            .map(
              (t) =>
                `<button class="subtab-btn ${t.id === this.activeSubtab ? 'active' : ''}" data-subtab="${t.id}">${esc(t.label)}</button>`,
            )
            .join('')}
        </div>
        ${bodyHtml}
      </div>
    `;

    this.bindEvents();
  }

  private bindEvents(): void {
    this.container.querySelectorAll<HTMLElement>('[data-subtab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeSubtab = btn.dataset.subtab as InspectorPhaseTab;
        this.render();
      });
    });

    const tokFilterInput = this.container.querySelector<HTMLInputElement>('#lex-token-filter');
    tokFilterInput?.addEventListener('input', () => {
      this.tokenFilter = tokFilterInput.value;
      this.render();
      const refocused = this.container.querySelector<HTMLInputElement>('#lex-token-filter');
      if (refocused) {
        refocused.focus();
        refocused.setSelectionRange(refocused.value.length, refocused.value.length);
      }
    });

    const fnSelect = this.container.querySelector<HTMLSelectElement>('#ir-fn-select');
    fnSelect?.addEventListener('change', () => {
      this.selectedFnName = fnSelect.value;
      this.render();
    });

    this.container.querySelectorAll<HTMLElement>('[data-vm-prep]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onVmPrepare(btn.dataset.vmPrep!);
      });
    });
    this.container.querySelector('#vm-step-btn')?.addEventListener('click', () => this.callbacks.onVmStep());
    this.container.querySelector('#vm-run-btn')?.addEventListener('click', () => this.callbacks.onVmRun());
    this.container.querySelector('#vm-reset-btn')?.addEventListener('click', () => this.callbacks.onVmReset());
  }

  private renderLexTab(res: CompileResult): string {
    const q = this.tokenFilter.trim().toLowerCase();
    const filteredTokens = res.lexResult.tokens.filter(
      (t) =>
        !q ||
        t.type.toLowerCase().includes(q) ||
        t.lexeme.toLowerCase().includes(q),
    );

    const errHtml =
      res.lexResult.errors.length > 0
        ? `<div class="diag-list" style="margin-bottom:10px">${res.lexResult.errors
            .map((e) => `<div class="diag-item error">${esc(e.formatted)}</div>`)
            .join('')}</div>`
        : '<div class="diag-item ok" style="margin-bottom:10px">0 errores léxicos detectados.</div>';

    return `
      ${errHtml}
      <div class="split-2">
        <div>
          <div class="card-title" style="margin-bottom:8px;">
            <span>Tabla de Tokens (${filteredTokens.length} mostrados)</span>
            <input id="lex-token-filter" class="text-input" style="width:170px;padding:4px 8px;font-size:12px" placeholder="Filtrar tipo o lexema..." value="${esc(this.tokenFilter)}" />
          </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>#</th><th>Tipo</th><th>Lexema</th><th>Línea:Col</th></tr></thead>
              <tbody>
                ${filteredTokens
                  .map(
                    (t, idx) =>
                      `<tr><td>${idx}</td><td><span class="badge badge-type">${esc(t.type)}</span></td><td>${esc(t.lexeme)}</td><td>${t.line}:${t.column}</td></tr>`,
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>

        <div style="display:flex;flex-direction:column;gap:12px;">
          <details class="minimal-drawer" open>
            <summary>
              <span class="drawer-left-title"><span class="drawer-chevron">▶</span><span>Definiciones Regulares (Expresiones Regulares)</span></span>
              <span class="drawer-pill">${res.lexicalDefinitions.length} reglas</span>
            </summary>
            <div class="drawer-body">
              <div class="table-wrap" style="max-height:220px;">
                <table class="data-table">
                  <thead><tr><th>ID</th><th>Categoría</th><th>RegEx</th><th>Ejemplo</th></tr></thead>
                  <tbody>
                    ${res.lexicalDefinitions
                      .map(
                        (r) =>
                          `<tr><td>${r.id}</td><td>${esc(r.category)}</td><td><code>${esc(r.regex)}</code></td><td>${esc(r.example)}</td></tr>`,
                      )
                      .join('')}
                  </tbody>
                </table>
              </div>
            </div>
          </details>

          <details class="minimal-drawer">
            <summary>
              <span class="drawer-left-title"><span class="drawer-chevron">▶</span><span>Modelo AFD Conceptual (Estados y Transiciones)</span></span>
              <span class="drawer-pill">${LEXER_DFA_STATES.length} estados</span>
            </summary>
            <div class="drawer-body">
              <div class="table-wrap" style="max-height:200px;">
                <table class="data-table">
                  <thead><tr><th>Origen</th><th>Entrada</th><th>Destino</th><th>Acción</th></tr></thead>
                  <tbody>
                    ${LEXER_DFA_TRANSITIONS.map(
                      (tr) =>
                        `<tr><td><b>${tr.from}</b></td><td><code>${esc(tr.input)}</code></td><td><b>${tr.to}</b></td><td>${esc(tr.action)}</td></tr>`,
                    ).join('')}
                  </tbody>
                </table>
              </div>
              <div style="font-size:11px;color:var(--text-muted)">
                Estados aceptores: ${LEXER_DFA_STATES.filter((s) => s.accepting)
                  .map((s) => s.state)
                  .join(', ')}
              </div>
            </div>
          </details>
        </div>
      </div>
    `;
  }

  private renderSyntaxTab(res: CompileResult): string {
    const ga = res.grammarAnalysis;
    const syntaxErrs = res.parseResult?.errors ?? [];
    const errHtml =
      res.lexResult.errors.length > 0
        ? '<div class="diag-item warning">Corrige los errores léxicos primero para construir el AST.</div>'
        : syntaxErrs.length > 0
          ? `<div class="diag-list" style="margin-bottom:10px">${syntaxErrs
              .map((e) => `<div class="diag-item error">${esc(e.formatted)}</div>`)
              .join('')}</div>`
          : '<div class="diag-item ok" style="margin-bottom:10px">Análisis sintáctico LL(1) + Pratt completado sin errores.</div>';

    return `
      ${errHtml}
      <div class="split-2">
        <div>
          <div class="card-title" style="margin-bottom:6px;">
            <span>Conjuntos FIRST y FOLLOW calculados automáticamente (${ga.grammar.nonTerminals.length} no terminales)</span>
          </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>No Terminal</th><th>FIRST(X)</th><th>FOLLOW(X)</th></tr></thead>
              <tbody>
                ${ga.grammar.nonTerminals
                  .map(
                    (nt) =>
                      `<tr><td><b>${esc(nt)}</b></td><td>{ ${esc(ga.first[nt].join(', '))} }</td><td>{ ${esc(ga.follow[nt].join(', '))} }</td></tr>`,
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>

        <div>
          <div class="card-title" style="margin-bottom:6px;">
            <span>Gramática Libre de Contexto (GLC) sin recursión por la izquierda (${ga.grammar.productions.length} producciones)</span>
          </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>#</th><th>Producción</th><th>PREDICT</th></tr></thead>
              <tbody>
                ${ga.predict
                  .map(
                    (p) =>
                      `<tr><td>${p.production.id}</td><td><b>${esc(p.production.head)}</b> → ${esc(p.production.body.join(' '))}</td><td>{ ${esc(p.predict.join(', '))} }</td></tr>`,
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
          ${
            ga.conflicts.length > 0
              ? `<div style="margin-top:8px;font-size:11px;color:var(--text-muted)">
                  <b>Notas LL(1):</b> ${ga.conflicts
                    .map((c) => `${c.nonTerminal} con '${c.terminal}': ${c.resolutionNote ?? 'conflicto'}`)
                    .join(' · ')}
                 </div>`
              : ''
          }
        </div>
      </div>
    `;
  }

  private renderSemanticTab(res: CompileResult): string {
    const sem = res.semanticResult;
    if (!sem) {
      return '<div class="diag-item warning">El análisis semántico se ejecuta cuando no hay errores léxicos ni sintácticos.</div>';
    }

    const diagItems = [
      ...sem.errors.map((e) => `<div class="diag-item error">${esc(e.formatted)}</div>`),
      ...sem.warnings.map((w) => `<div class="diag-item warning">${esc(w.formatted)}</div>`),
    ];
    if (diagItems.length === 0) {
      diagItems.push('<div class="diag-item ok">Tipos, etiquetas (break/continue), ámbitos y rutas de retorno verificados correctamente.</div>');
    }

    return `
      <div class="diag-list" style="margin-bottom:10px;max-height:130px">${diagItems.join('')}</div>
      <div class="split-2">
        <div>
          <div class="card-title" style="margin-bottom:6px;">AST Decorado (con tipos resueltos y promociones)</div>
          ${renderDecoratedASTHtml(sem.decoratedAst)}
        </div>
        <div style="display:flex;flex-direction:column;gap:12px;">
          <div>
            <div class="card-title" style="margin-bottom:6px;">Tabla de Símbolos Jerárquica (${sem.symbols.length} entradas, ${sem.scopes.length} ámbitos)</div>
            <div class="table-wrap" style="max-height:240px;">
              <table class="data-table">
                <thead><tr><th>Símbolo</th><th>Cat.</th><th>Tipo</th><th>Ámbito</th><th>Offset</th><th>Lín</th></tr></thead>
                <tbody>
                  ${sem.symbols
                    .map(
                      (s) =>
                        `<tr><td><b>${esc(s.name)}</b></td><td>${s.category}</td><td><span class="badge badge-type">${esc(typeToString(s.type))}</span></td><td>${esc(s.scopeName)}</td><td>${s.offset}</td><td>${s.line}</td></tr>`,
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
          </div>

          <details class="minimal-drawer">
            <summary>
              <span class="drawer-left-title"><span class="drawer-chevron">▶</span><span>Bitácora de Verificaciones Semánticas</span></span>
              <span class="drawer-pill">${sem.checksLog.length} checks</span>
            </summary>
            <div class="drawer-body">
              <div class="table-wrap" style="max-height:210px;">
                <table class="data-table">
                  <thead><tr><th>Regla</th><th>Estado</th><th>Detalle</th><th>Lín</th></tr></thead>
                  <tbody>
                    ${sem.checksLog
                      .map((c) => {
                        const cls = c.status === 'error' ? 'badge-dead' : c.status === 'warning' ? 'badge-promo' : 'badge-ok';
                        return `<tr><td>${c.kind}</td><td><span class="badge ${cls}">${c.status}</span></td><td>${esc(c.message)}</td><td>${c.line}</td></tr>`;
                      })
                      .join('')}
                  </tbody>
                </table>
              </div>
            </div>
          </details>
        </div>
      </div>
    `;
  }

  private renderIrTab(res: CompileResult): string {
    if (!res.unoptimizedIR || !res.optimizationResult) {
      return '<div class="diag-item warning">El generador de IR (TAC) y CFG se habilitan cuando el programa compila sin errores semánticos.</div>';
    }

    const unoptIR = res.unoptimizedIR;
    const optIR = res.optimizationResult.optimizedIR;
    const m = res.optimizationResult.metrics;
    const bm = res.bytecodeMetrics!;

    const unoptFn = unoptIR.functions.find((f) => f.name === this.selectedFnName) ?? unoptIR.functions[0];
    const optFn = optIR.functions.find((f) => f.name === this.selectedFnName) ?? optIR.functions[0];

    const unoptTacText = unoptFn.instructions
      .map((ins, i) => `${String(i).padStart(3, '0')}  ${formatTACInstruction(ins)}`)
      .join('\n');
    const optTacText = optFn.instructions
      .map((ins, i) => `${String(i).padStart(3, '0')}  ${formatTACInstruction(ins)}`)
      .join('\n');

    const tacPct = m.tacBefore > 0 ? Math.round((m.tacEliminated / m.tacBefore) * 1000) / 10 : 0;

    return `
      <div class="kpi-grid wide" style="margin-bottom:12px;">
        <div class="kpi-box">
          <div class="kpi-label">Instrucciones TAC</div>
          <div class="kpi-value">${m.tacBefore} → ${m.tacAfter}</div>
          <div class="kpi-sub">-${m.tacEliminated} eliminadas (-${tacPct}%)</div>
        </div>
        <div class="kpi-box">
          <div class="kpi-label">Bloques Muertos CFG</div>
          <div class="kpi-value">${m.deadBlocksRemoved} removidos</div>
          <div class="kpi-sub">Bloques: ${m.blocksBefore} → ${m.blocksAfter}</div>
        </div>
        <div class="kpi-box">
          <div class="kpi-label">Bytecode (VM)</div>
          <div class="kpi-value">${bm.before} → ${bm.after}</div>
          <div class="kpi-sub">-${bm.reduced} instr. (-${bm.reductionPct}%)</div>
        </div>
        <div class="kpi-box">
          <div class="kpi-label">Pases Aplicados</div>
          <div class="kpi-value">CF:${m.constantFolds} · CP:${m.constantPropagations}</div>
          <div class="kpi-sub">Alg:${m.algebraicSimplifications} · DCE:${m.deadInstructionsRemoved}</div>
        </div>
      </div>

      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px;flex-wrap:wrap;">
        <div style="display:flex;align-items:center;gap:8px;">
          <label for="ir-fn-select" style="font-size:12px;color:var(--text-muted);font-weight:600;">Función a inspeccionar:</label>
          <select id="ir-fn-select" class="cart-select">
            ${unoptIR.functions
              .map(
                (f) =>
                  `<option value="${esc(f.name)}" ${f.name === unoptFn.name ? 'selected' : ''}>${esc(f.name)} (${f.instructions.length} TAC)</option>`,
              )
              .join('')}
          </select>
        </div>
        <div style="font-size:12px;color:var(--text-muted)">
          Modo activo en consola: <b style="color:${res.optimizeEnabled ? 'var(--c-periwinkle)' : '#ff6b7d'}">${res.optimizeEnabled ? 'OPTIMIZADO (ON)' : 'SIN OPTIMIZAR (OFF)'}</b>
        </div>
      </div>

      <div class="split-2" style="margin-bottom:14px;">
        <div>
          <div class="card-title" style="margin-bottom:6px;">
            <span>TAC Sin Optimizar (${unoptFn.instructions.length} instr.)</span>
          </div>
          <pre class="code-pre">${esc(unoptTacText || '(vacío)')}</pre>
        </div>
        <div>
          <div class="card-title" style="margin-bottom:6px;">
            <span>TAC Optimizado (${optFn.instructions.length} instr.)</span>
          </div>
          <pre class="code-pre" style="border-color:var(--c-periwinkle)">${esc(optTacText || '(vacío)')}</pre>
        </div>
      </div>

      <div class="split-2">
        <div>
          <div class="card-title" style="margin-bottom:6px;">CFG Sin Optimizar (rojo = bloque muerto inalcanzable)</div>
          <div class="cfg-scroll">${renderCFGToSvg(unoptFn.cfg, `CFG Antes — ${unoptFn.name}`)}</div>
        </div>
        <div>
          <div class="card-title" style="margin-bottom:6px;">CFG Optimizado (tras DCE y simplificación de saltos)</div>
          <div class="cfg-scroll">${renderCFGToSvg(optFn.cfg, `CFG Después — ${optFn.name}`)}</div>
        </div>
      </div>

      <details class="minimal-drawer" style="margin-top:12px;">
        <summary>
          <span class="drawer-left-title"><span class="drawer-chevron">▶</span><span>Registro de Transformaciones del Optimizador</span></span>
          <span class="drawer-pill">${res.optimizationResult.log.length} eventos</span>
        </summary>
        <div class="drawer-body">
          <div class="table-wrap" style="max-height:190px;">
            <table class="data-table">
              <thead><tr><th>Función</th><th>Pase</th><th>Transformación</th><th>Lín</th></tr></thead>
              <tbody>
                ${res.optimizationResult.log.length > 0
                  ? res.optimizationResult.log
                      .map(
                        (l) =>
                          `<tr><td>${esc(l.functionName)}</td><td><span class="badge badge-promo">${l.pass}</span></td><td>${esc(l.detail)}</td><td>${l.line}</td></tr>`,
                      )
                      .join('')
                  : '<tr><td colspan="4" style="color:var(--text-muted)">No hubo transformaciones adicionales para este programa.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      </details>
    `;
  }

  private renderVmTab(res: CompileResult, vm: BianVM | null): string {
    if (!res.unoptimizedBytecode || !res.optimizedBytecode || !res.activeBytecode) {
      return '<div class="diag-item warning">El bytecode y la VM requieren compilación sin errores.</div>';
    }

    const snap = vm?.getSnapshot();
    const activeIp = snap && !snap.halted ? snap.ip : -1;
    const unoptInstrs = res.unoptimizedBytecode.instructions;
    const optInstrs = res.optimizedBytecode.instructions;

    const activeList = res.optimizeEnabled ? optInstrs : unoptInstrs;
    const activePool = res.activeBytecode.stringPool;
    const fnNames = res.activeBytecode.functions.map((f) => f.name);

    return `
      <div class="panel-card" style="background:var(--bg-surface-2);margin-bottom:12px;">
        <div class="card-title">
          <span>Depurador Paso a Paso (VM de Pila BIANYI 26)</span>
          <div class="toolbar-controls">
            ${fnNames
              .slice(0, 5)
              .map((fn) => `<button class="btn" data-vm-prep="${esc(fn)}">Prep ${esc(fn)}</button>`)
              .join('')}
            <button class="btn btn-step" id="vm-step-btn">STEP (1 instr.)</button>
            <button class="btn btn-run" id="vm-run-btn">RUN</button>
            <button class="btn" id="vm-reset-btn">RESET</button>
          </div>
        </div>

        ${
          snap
            ? `
          <div class="kpi-grid wide">
            <div class="kpi-box"><div class="kpi-label">Instruction Pointer (IP)</div><div class="kpi-value">${snap.ip}</div><div class="kpi-sub">${esc(snap.currentFunction)} (L${snap.currentLine})</div></div>
            <div class="kpi-box"><div class="kpi-label">Estado VM</div><div class="kpi-value">${snap.error ? 'ERROR' : snap.halted ? 'HALTED' : 'PAUSED/STEP'}</div><div class="kpi-sub">Pasos frame: ${snap.stepCount}</div></div>
            <div class="kpi-box"><div class="kpi-label">Instrucción Actual</div><div class="kpi-value" style="font-size:13px">${snap.currentInstruction ? esc(formatBytecodeInstruction(snap.currentInstruction, activePool)) : '(fin)'}</div></div>
          </div>
          ${snap.error ? `<div class="diag-item error">${esc(snap.error)}</div>` : ''}
          <div class="vm-state-grid">
            <div class="panel-card" style="background:var(--bg-surface)">
              <div class="card-title">Pila de Operandos (${snap.stack.length})</div>
              <pre class="code-pre" style="max-height:140px">${snap.stack.length > 0 ? esc([...snap.stack].reverse().map((v, i) => `[${snap.stack.length - 1 - i}] ${formatVMValue(v)}`).join('\n')) : '(pila vacía)'}</pre>
            </div>
            <div class="panel-card" style="background:var(--bg-surface)">
              <div class="card-title">Call Stack (${snap.callStack.length} marcos)</div>
              <pre class="code-pre" style="max-height:140px">${snap.callStack.length > 0 ? esc([...snap.callStack].reverse().map((f) => `${f.fnName} (ret=${f.returnIp}) locals=[${f.locals.slice(0, 8).map(formatVMValue).join(', ')}]`).join('\n')) : '(sin marcos activos)'}</pre>
            </div>
            <div class="panel-card" style="background:var(--bg-surface)">
              <div class="card-title">Variables Globales (${snap.globals.length})</div>
              <pre class="code-pre" style="max-height:140px">${snap.globals.length > 0 ? esc(snap.globals.map((g, i) => `G[${i}] = ${formatVMValue(g)}`).join('\n')) : '(sin globales)'}</pre>
            </div>
          </div>
        `
            : ''
        }
      </div>

      <div class="split-2">
        <div>
          <div class="card-title" style="margin-bottom:6px;">
            <span>Bytecode Sin Optimizar (${unoptInstrs.length} instr.)</span>
          </div>
          <div class="table-wrap" style="max-height:360px;">
            <table class="data-table">
              <thead><tr><th>Addr</th><th>Función</th><th>Instrucción</th><th>Lín</th></tr></thead>
              <tbody>
                ${unoptInstrs
                  .map(
                    (ins) =>
                      `<tr class="${!res.optimizeEnabled && ins.addr === activeIp ? 'active-ip' : ''}"><td>${String(ins.addr).padStart(4, '0')}</td><td>${esc(ins.fnName)}</td><td>${esc(formatBytecodeInstruction(ins, res.unoptimizedBytecode!.stringPool).slice(6))}</td><td>${ins.line}</td></tr>`,
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>

        <div>
          <div class="card-title" style="margin-bottom:6px;">
            <span>Bytecode Optimizado (${optInstrs.length} instr. — Activo: ${res.optimizeEnabled ? 'SÍ' : 'NO'})</span>
          </div>
          <div class="table-wrap" style="max-height:360px;">
            <table class="data-table">
              <thead><tr><th>Addr</th><th>Función</th><th>Instrucción</th><th>Lín</th></tr></thead>
              <tbody>
                ${optInstrs
                  .map(
                    (ins) =>
                      `<tr class="${res.optimizeEnabled && ins.addr === activeIp ? 'active-ip' : ''}"><td>${String(ins.addr).padStart(4, '0')}</td><td>${esc(ins.fnName)}</td><td>${esc(formatBytecodeInstruction(ins, res.optimizedBytecode!.stringPool).slice(6))}</td><td>${ins.line}</td></tr>`,
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div style="margin-top:8px;font-size:11px;color:var(--text-muted)">
        Bytecode activo cargado en la VM: ${activeList.length} instrucciones · Pool de cadenas: ${activePool.length} entradas.
      </div>
    `;
  }
}
