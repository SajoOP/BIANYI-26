import { describe, expect, it } from 'vitest';
import { typeToString } from '../src/compiler/ast.ts';
import { tokenize } from '../src/compiler/lexer.ts';
import { parseTokens } from '../src/compiler/parser.ts';
import { analyzeSemantics } from '../src/compiler/semantic.ts';

function runSemantic(code: string) {
  const lex = tokenize(code);
  expect(lex.errors).toHaveLength(0);
  const parsed = parseTokens(lex.tokens);
  expect(parsed.errors).toHaveLength(0);
  return analyzeSemantics(parsed.ast);
}

describe('Fase 3: Análisis Semántico (Tipos, Etiquetas, Ámbitos y Control de Flujo)', () => {
  it('infiere tipos locales, promueve int -> float y construye tabla de símbolos jerárquica', () => {
    const sem = runSemantic(`
let g = 10
fn sumar(a: int, b: float) -> float
  let res = a + b
  return res
end
`);
    expect(sem.errors).toHaveLength(0);
    const gSym = sem.symbols.find((s) => s.name === 'g');
    const resSym = sem.symbols.find((s) => s.name === 'res');
    expect(typeToString(gSym?.type)).toBe('int');
    expect(typeToString(resSym?.type)).toBe('float');
    expect(sem.checksLog.some((c) => c.kind === 'promotion')).toBe(true);
  });

  it('rechaza str + int, condiciones no booleanas y asignación float -> int', () => {
    const sem = runSemantic(`
let x: int = 3.5
let s: str = "pts: " + 10
fn check()
  if 123
    cls(0)
  end
end
`);
    expect(sem.errors.length).toBeGreaterThanOrEqual(3);
    expect(sem.errors.map((e) => e.message).join(' | ')).toContain('incompatible');
  });

  it('detecta break/continue fuera de ciclo y redeclaraciones en el mismo ámbito', () => {
    const sem = runSemantic(`
fn mal()
  let a: int = 1
  let a: int = 2
  break
  continue
end
`);
    expect(sem.errors).toHaveLength(3);
    expect(sem.errors[0].message).toContain('Redeclaración');
    expect(sem.errors[1].message).toContain('break');
    expect(sem.errors[2].message).toContain('continue');
  });

  it('verifica rutas de retorno obligatorias y advierte código inalcanzable tras return/break', () => {
    const badReturn = runSemantic(`
fn parcial(n: int) -> int
  if n > 0
    return 1
  end
end
`);
    expect(badReturn.errors).toHaveLength(1);
    expect(badReturn.errors[0].message).toContain('rutas de ejecución');

    const withDeadCode = runSemantic(`
fn completo(n: int) -> int
  if n > 0
    return 1
  else
    return 2
  end
  let muerto: int = 99
end
`);
    expect(withDeadCode.errors).toHaveLength(0);
    expect(withDeadCode.warnings).toHaveLength(1);
    expect(withDeadCode.warnings[0].formatted).toContain('inalcanzable');
  });
});
