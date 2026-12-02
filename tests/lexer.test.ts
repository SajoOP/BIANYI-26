import { describe, expect, it } from 'vitest';
import { LEXER_DFA_STATES, LEXICAL_DEFINITIONS, tokenize, TokenType } from '../src/compiler/lexer.ts';

describe('Fase 1: Analizador Léxico (Lexer)', () => {
  it('expone definiciones regulares y estados AFD no vacíos', () => {
    expect(LEXICAL_DEFINITIONS.length).toBeGreaterThanOrEqual(10);
    expect(LEXER_DFA_STATES.length).toBeGreaterThanOrEqual(10);
  });

  it('tokeniza palabras reservadas, literales, operadores y desambigua -- vs -> vs -', () => {
    const src = `
-- comentario ignorado
fn mover(dx: int, dy: float) -> bool
  let s: str = "hola\\n"
  return dx != 0 and -dy <= 3.5
end
`;
    const res = tokenize(src);
    expect(res.errors).toHaveLength(0);
    const types = res.tokens.map((t) => t.type);
    expect(types).toEqual([
      TokenType.KW_FN,
      TokenType.IDENT,
      TokenType.LPAREN,
      TokenType.IDENT,
      TokenType.COLON,
      TokenType.KW_INT,
      TokenType.COMMA,
      TokenType.IDENT,
      TokenType.COLON,
      TokenType.KW_FLOAT,
      TokenType.RPAREN,
      TokenType.ARROW,
      TokenType.KW_BOOL,
      TokenType.KW_LET,
      TokenType.IDENT,
      TokenType.COLON,
      TokenType.KW_STR,
      TokenType.ASSIGN,
      TokenType.STR_LIT,
      TokenType.KW_RETURN,
      TokenType.IDENT,
      TokenType.NEQ,
      TokenType.INT_LIT,
      TokenType.KW_AND,
      TokenType.MINUS,
      TokenType.IDENT,
      TokenType.LE,
      TokenType.FLOAT_LIT,
      TokenType.KW_END,
      TokenType.EOF,
    ]);

    const strTok = res.tokens.find((t) => t.type === TokenType.STR_LIT);
    expect(strTok?.literal).toBe('hola\n');
    const floatTok = res.tokens.find((t) => t.type === TokenType.FLOAT_LIT);
    expect(floatTok?.literal).toBe(3.5);
  });

  it('reporta errores léxicos con línea y columna exactas y recupera para continuar', () => {
    const src = `let a = 3.\nlet b = @\nlet c = !true\nlet s = "sin cerrar`;
    const res = tokenize(src);
    expect(res.errors).toHaveLength(4);
    expect(res.errors[0].formatted).toContain('[Error Léxico 1:9]');
    expect(res.errors[1].formatted).toContain('[Error Léxico 2:9]');
    expect(res.errors[2].formatted).toContain('[Error Léxico 3:9]');
    expect(res.errors[3].formatted).toContain('[Error Léxico 4:9]');
  });
});
