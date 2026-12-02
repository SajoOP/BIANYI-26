import { describe, expect, it } from 'vitest';
import { BIANSCRIPT_GRAMMAR_ANALYSIS, EOF_SYMBOL, EPSILON } from '../src/compiler/grammar.ts';
import { tokenize } from '../src/compiler/lexer.ts';
import { parseTokens } from '../src/compiler/parser.ts';

describe('Fase 2: GLC, Conjuntos FIRST/FOLLOW y Parser LL(1)+Pratt', () => {
  it('calcula correctamente los conjuntos FIRST y FOLLOW de BianScript', () => {
    const { first, follow, grammar } = BIANSCRIPT_GRAMMAR_ANALYSIS;

    expect(grammar.nonTerminals).toContain('Program');
    expect(grammar.nonTerminals).toContain('Stmt');
    expect(follow['Program']).toContain(EOF_SYMBOL);

    expect(first['Stmt']).toEqual(
      expect.arrayContaining(["'let'", "'if'", "'while'", "'for'", "'return'", "'break'", "'continue'", 'IDENT']),
    );
    expect(first['StmtList']).toContain(EPSILON);
    expect(follow['StmtList']).toEqual(expect.arrayContaining(["'end'", "'elif'", "'else'"]));
    expect(first['ReturnTypeOpt']).toEqual(expect.arrayContaining(["'->'", EPSILON]));
  });

  it('construye el AST respetando precedencia Pratt y estructuras de control', () => {
    const code = `
let arr: int[] = new int[16]
fn calc(a: int, b: int) -> int
  if not a == b and a + b * 2 > 10
    return -arr[0]
  elif a < 0
    return 0
  else
    for i: int = 0, 5, 1 do
      arr[i] = i
    end
    return a
  end
end
`;
    const lex = tokenize(code);
    expect(lex.errors).toHaveLength(0);
    const parsed = parseTokens(lex.tokens);
    expect(parsed.errors).toHaveLength(0);
    expect(parsed.ast.items).toHaveLength(2);
    expect(parsed.ast.items[1].kind).toBe('FnDecl');
  });

  it('reporta errores sintácticos precisos y se recupera para reportar múltiples fallos', () => {
    const bad = `
fn f(a int) -> int
  let x = (1 + 2
  if x > 0
    return x
end
`;
    const lex = tokenize(bad);
    const parsed = parseTokens(lex.tokens);
    expect(parsed.errors.length).toBeGreaterThanOrEqual(2);
    expect(parsed.errors[0].formatted).toMatch(/^\[Error Sintáctico \d+:\d+\]:/);
  });
});
