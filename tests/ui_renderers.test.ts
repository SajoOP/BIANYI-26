import { describe, expect, it } from 'vitest';
import { parseShu } from '../src/cartridge/shuParser.ts';
import { BUILTIN_CARTRIDGES } from '../src/cartridges/index.ts';
import { compileBianScript } from '../src/compiler/pipeline.ts';
import { renderDecoratedASTHtml } from '../src/ui/astRenderer.ts';
import { renderCFGToSvg } from '../src/ui/cfgRenderer.ts';
import { highlightBianScript } from '../src/ui/syntaxHighlight.ts';

describe('Renderizadores UI (AST, CFG SVG, Resaltado) y Métricas Reales', () => {
  it('genera SVG del CFG resaltando bloques muertos antes de optimizar y eliminándolos después', () => {
    const entry = BUILTIN_CARTRIDGES.find((c) => c.id === 'opt_demo')!;
    const cart = parseShu(entry.raw);
    const comp = compileBianScript(cart.code, true);
    expect(comp.success).toBe(true);

    const unoptFn = comp.unoptimizedIR!.functions.find((f) => f.name === 'evaluar_ramas')!;
    const optFn = comp.optimizationResult!.optimizedIR.functions.find((f) => f.name === 'evaluar_ramas')!;

    const svgBefore = renderCFGToSvg(unoptFn.cfg, 'Antes');
    const svgAfter = renderCFGToSvg(optFn.cfg, 'Después');
    expect(svgBefore).toContain('<svg');
    expect(svgBefore).toContain('[MUERTO]');
    expect(svgAfter).toContain('<svg');
    expect(svgAfter).not.toContain('[MUERTO]');

    const astHtml = renderDecoratedASTHtml(comp.semanticResult!.decoratedAst);
    expect(astHtml).toContain('FnDecl');
    expect(astHtml).toContain(': int');

    const hi = highlightBianScript('fn _init() -- hi\n  cls(0)\nend\n');
    expect(hi).toContain('tok-kw');
    expect(hi).toContain('tok-sys');
    expect(hi).toContain('tok-com');
  });

  it('imprime y verifica métricas reales de compilación y optimización para cada cartucho', () => {
    for (const entry of BUILTIN_CARTRIDGES) {
      const cart = parseShu(entry.raw);
      const comp = compileBianScript(cart.code, true);
      if (entry.id === 'errores_demo') {
        expect(comp.success).toBe(false);
        console.log(
          `[METRIC] ${entry.filename}: tokens=${comp.lexResult.tokens.length}, errors=${comp.errors.length}, warnings=${comp.warnings.length}`,
        );
      } else {
        expect(comp.success).toBe(true);
        const m = comp.optimizationResult!.metrics;
        const bm = comp.bytecodeMetrics!;
        expect(bm.after).toBeLessThanOrEqual(bm.before);
        console.log(
          `[METRIC] ${entry.filename}: tokens=${comp.lexResult.tokens.length}, tac=${m.tacBefore}->${m.tacAfter} (-${m.tacEliminated}), blocks=${m.blocksBefore}->${m.blocksAfter} (deadRemoved=${m.deadBlocksRemoved}), bytecode=${bm.before}->${bm.after} (-${bm.reduced}, -${bm.reductionPct}%), CF=${m.constantFolds}, CP=${m.constantPropagations}, Alg=${m.algebraicSimplifications}, DCE=${m.deadInstructionsRemoved}`,
        );
      }
    }
  });
});
