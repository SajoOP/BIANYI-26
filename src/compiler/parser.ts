/**
 * Fase 2: Análisis Sintáctico de BianScript.
 *
 * Implementa un Parser Recursivo Descendente LL(1) para declaraciones y sentencias,
 * combinado con Pratt Parsing (Top-Down Operator Precedence) para expresiones,
 * con recuperación de errores (modo pánico) y reporte preciso `[Error Sintáctico L:C]`.
 */

import {
  ArrayAssignStmt,
  AssignStmt,
  BianType,
  BinaryOp,
  BreakStmt,
  CallExpr,
  CallStmt,
  ContinueStmt,
  ERROR_TYPE,
  Expr,
  FnDecl,
  ForStmt,
  IfBranch,
  IfStmt,
  INT_TYPE,
  FLOAT_TYPE,
  BOOL_TYPE,
  STR_TYPE,
  VOID_TYPE,
  makeArrayType,
  ParamDecl,
  ProgramNode,
  ReturnStmt,
  Stmt,
  TopItem,
  VarDeclStmt,
  WhileStmt,
} from './ast.ts';
import { Token, TokenType } from './lexer.ts';

export interface ParseError {
  message: string;
  line: number;
  column: number;
  formatted: string;
}

export interface ParseResult {
  ast: ProgramNode;
  errors: ParseError[];
}

enum Precedence {
  NONE = 0,
  OR = 1,
  AND = 2,
  NOT = 3,
  COMPARE = 4,
  TERM = 5,
  FACTOR = 6,
  UNARY = 7,
  POSTFIX = 8,
}

const SYNC_KEYWORDS = new Set<TokenType>([
  TokenType.KW_FN,
  TokenType.KW_LET,
  TokenType.KW_IF,
  TokenType.KW_ELIF,
  TokenType.KW_ELSE,
  TokenType.KW_WHILE,
  TokenType.KW_FOR,
  TokenType.KW_RETURN,
  TokenType.KW_BREAK,
  TokenType.KW_CONTINUE,
  TokenType.KW_END,
  TokenType.EOF,
]);

export function parseTokens(tokens: Token[]): ParseResult {
  const parser = new BianParser(tokens);
  return parser.parseProgram();
}

class BianParser {
  private readonly tokens: Token[];
  private pos = 0;
  private readonly errors: ParseError[] = [];

  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  private peek(offset = 0): Token {
    const idx = this.pos + offset;
    if (idx >= this.tokens.length) {
      return this.tokens[this.tokens.length - 1];
    }
    return this.tokens[idx];
  }

  private previous(): Token {
    return this.tokens[Math.max(0, this.pos - 1)];
  }

  private isAtEnd(): boolean {
    return this.peek().type === TokenType.EOF;
  }

  private advance(): Token {
    if (!this.isAtEnd()) {
      this.pos++;
    }
    return this.previous();
  }

  private check(type: TokenType): boolean {
    return this.peek().type === type;
  }

  private match(...types: TokenType[]): boolean {
    for (const t of types) {
      if (this.check(t)) {
        this.advance();
        return true;
      }
    }
    return false;
  }

  private reportError(message: string, token: Token = this.peek()): void {
    this.errors.push({
      message,
      line: token.line,
      column: token.column,
      formatted: `[Error Sintáctico ${token.line}:${token.column}]: ${message}`,
    });
  }

  private expect(type: TokenType, message: string): Token {
    if (this.check(type)) {
      return this.advance();
    }
    const tok = this.peek();
    this.reportError(`${message} (se encontró '${tok.lexeme}')`, tok);
    throw new SyncSignal();
  }

  private synchronize(stopOnBlockClosers = false): void {
    while (!this.isAtEnd()) {
      const t = this.peek().type;
      if (stopOnBlockClosers && (t === TokenType.KW_END || t === TokenType.KW_ELIF || t === TokenType.KW_ELSE)) {
        return;
      }
      if (SYNC_KEYWORDS.has(t)) {
        return;
      }
      this.advance();
    }
  }

  parseProgram(): ParseResult {
    const items: TopItem[] = [];

    while (!this.isAtEnd()) {
      try {
        if (this.check(TokenType.KW_FN)) {
          items.push(this.parseFnDecl());
        } else {
          items.push(this.parseStmt());
        }
      } catch (err) {
        if (err instanceof SyncSignal) {
          if (this.isAtEnd()) break;
          // Avanzar al menos un token si estamos atascados en un token no sincronizable o de cierre huérfano
          if (
            !SYNC_KEYWORDS.has(this.peek().type) ||
            this.peek().type === TokenType.KW_END ||
            this.peek().type === TokenType.KW_ELIF ||
            this.peek().type === TokenType.KW_ELSE
          ) {
            this.advance();
          }
          this.synchronize(false);
        } else {
          throw err;
        }
      }
    }

    return {
      ast: { kind: 'Program', items },
      errors: this.errors,
    };
  }

  private parseFnDecl(): FnDecl {
    const fnTok = this.expect(TokenType.KW_FN, "Se esperaba 'fn'");
    const nameTok = this.expect(TokenType.IDENT, 'Se esperaba el nombre de la función');
    this.expect(TokenType.LPAREN, "Se esperaba '(' después del nombre de la función");

    const params: ParamDecl[] = [];
    if (!this.check(TokenType.RPAREN)) {
      do {
        const pName = this.expect(TokenType.IDENT, 'Se esperaba nombre de parámetro');
        this.expect(TokenType.COLON, "Se esperaba ':' después del nombre del parámetro");
        const pType = this.parseType();
        params.push({
          name: pName.lexeme,
          typeAnnotation: pType,
          line: pName.line,
          column: pName.column,
        });
      } while (this.match(TokenType.COMMA));
    }
    this.expect(TokenType.RPAREN, "Se esperaba ')' tras los parámetros");

    let returnType: BianType = VOID_TYPE;
    if (this.match(TokenType.ARROW)) {
      returnType = this.parseType();
    }

    const body = this.parseBlock([TokenType.KW_END]);
    this.expect(TokenType.KW_END, "Se esperaba 'end' para cerrar la función");

    return {
      kind: 'FnDecl',
      name: nameTok.lexeme,
      params,
      returnType,
      body,
      line: fnTok.line,
      column: fnTok.column,
    };
  }

  private parseBaseType(): BianType {
    const tok = this.peek();
    if (this.match(TokenType.KW_INT)) return INT_TYPE;
    if (this.match(TokenType.KW_FLOAT)) return FLOAT_TYPE;
    if (this.match(TokenType.KW_BOOL)) return BOOL_TYPE;
    if (this.match(TokenType.KW_STR)) return STR_TYPE;
    if (this.match(TokenType.KW_VOID)) return VOID_TYPE;

    this.reportError(`Se esperaba un nombre de tipo válido (int, float, bool, str, void), se encontró '${tok.lexeme}'`, tok);
    throw new SyncSignal();
  }

  private parseType(): BianType {
    let type = this.parseBaseType();
    if (this.match(TokenType.LBRACKET)) {
      this.expect(TokenType.RBRACKET, "Se esperaba ']' para completar el tipo arreglo");
      type = makeArrayType(type);
    }
    return type;
  }

  private parseBlock(stopTokens: TokenType[]): Stmt[] {
    const stmts: Stmt[] = [];
    while (!this.isAtEnd() && !stopTokens.includes(this.peek().type)) {
      try {
        if (this.check(TokenType.KW_FN)) {
          this.reportError("No se permiten declaraciones 'fn' anidadas dentro de un bloque", this.peek());
          this.advance();
          this.synchronize(true);
          continue;
        }
        stmts.push(this.parseStmt());
      } catch (err) {
        if (err instanceof SyncSignal) {
          this.synchronize(true);
          if (!this.isAtEnd() && !stopTokens.includes(this.peek().type) && !SYNC_KEYWORDS.has(this.peek().type)) {
            this.advance();
          }
        } else {
          throw err;
        }
      }
    }
    return stmts;
  }

  private parseStmt(): Stmt {
    const tok = this.peek();
    switch (tok.type) {
      case TokenType.KW_LET:
        return this.parseVarDecl();
      case TokenType.KW_IF:
        return this.parseIfStmt();
      case TokenType.KW_WHILE:
        return this.parseWhileStmt();
      case TokenType.KW_FOR:
        return this.parseForStmt();
      case TokenType.KW_RETURN:
        return this.parseReturnStmt();
      case TokenType.KW_BREAK: {
        this.advance();
        return { kind: 'Break', line: tok.line, column: tok.column } satisfies BreakStmt;
      }
      case TokenType.KW_CONTINUE: {
        this.advance();
        return { kind: 'Continue', line: tok.line, column: tok.column } satisfies ContinueStmt;
      }
      case TokenType.IDENT:
        return this.parseIdentStmt();
      default:
        this.reportError(`Sentencia inesperada iniciada por '${tok.lexeme}'`, tok);
        throw new SyncSignal();
    }
  }

  private parseVarDecl(): VarDeclStmt {
    const letTok = this.expect(TokenType.KW_LET, "Se esperaba 'let'");
    const nameTok = this.expect(TokenType.IDENT, 'Se esperaba nombre de variable');
    let typeAnnotation: BianType | undefined;
    if (this.match(TokenType.COLON)) {
      typeAnnotation = this.parseType();
    }
    this.expect(TokenType.ASSIGN, "Se esperaba '=' en la declaración de variable");
    const initializer = this.parseExpr(Precedence.NONE);
    return {
      kind: 'VarDecl',
      name: nameTok.lexeme,
      typeAnnotation,
      initializer,
      line: letTok.line,
      column: letTok.column,
    };
  }

  private parseIfStmt(): IfStmt {
    const ifTok = this.expect(TokenType.KW_IF, "Se esperaba 'if'");
    const branches: IfBranch[] = [];

    const cond = this.parseExpr(Precedence.NONE);
    const body = this.parseBlock([TokenType.KW_ELIF, TokenType.KW_ELSE, TokenType.KW_END]);
    branches.push({ condition: cond, body, line: ifTok.line, column: ifTok.column });

    while (this.check(TokenType.KW_ELIF)) {
      const elifTok = this.advance();
      const elifCond = this.parseExpr(Precedence.NONE);
      const elifBody = this.parseBlock([TokenType.KW_ELIF, TokenType.KW_ELSE, TokenType.KW_END]);
      branches.push({ condition: elifCond, body: elifBody, line: elifTok.line, column: elifTok.column });
    }

    let elseBody: Stmt[] | null = null;
    if (this.match(TokenType.KW_ELSE)) {
      elseBody = this.parseBlock([TokenType.KW_END]);
    }

    this.expect(TokenType.KW_END, "Se esperaba 'end' para cerrar la estructura 'if'");
    return {
      kind: 'If',
      branches,
      elseBody,
      line: ifTok.line,
      column: ifTok.column,
    };
  }

  private parseWhileStmt(): WhileStmt {
    const whileTok = this.expect(TokenType.KW_WHILE, "Se esperaba 'while'");
    const condition = this.parseExpr(Precedence.NONE);
    this.expect(TokenType.KW_DO, "Se esperaba 'do' después de la condición de 'while'");
    const body = this.parseBlock([TokenType.KW_END]);
    this.expect(TokenType.KW_END, "Se esperaba 'end' para cerrar el ciclo 'while'");
    return {
      kind: 'While',
      condition,
      body,
      line: whileTok.line,
      column: whileTok.column,
    };
  }

  private parseForStmt(): ForStmt {
    const forTok = this.expect(TokenType.KW_FOR, "Se esperaba 'for'");
    const varTok = this.expect(TokenType.IDENT, 'Se esperaba variable de control del ciclo for');
    let typeAnnotation: BianType | undefined;
    if (this.match(TokenType.COLON)) {
      typeAnnotation = this.parseType();
    }
    this.expect(TokenType.ASSIGN, "Se esperaba '=' en el encabezado del 'for'");
    const start = this.parseExpr(Precedence.NONE);
    this.expect(TokenType.COMMA, "Se esperaba ',' entre el inicio y el límite del 'for'");
    const limit = this.parseExpr(Precedence.NONE);
    let step: Expr | undefined;
    if (this.match(TokenType.COMMA)) {
      step = this.parseExpr(Precedence.NONE);
    }
    this.expect(TokenType.KW_DO, "Se esperaba 'do' en el ciclo 'for'");
    const body = this.parseBlock([TokenType.KW_END]);
    this.expect(TokenType.KW_END, "Se esperaba 'end' para cerrar el ciclo 'for'");

    return {
      kind: 'For',
      varName: varTok.lexeme,
      typeAnnotation,
      start,
      limit,
      step,
      body,
      line: forTok.line,
      column: forTok.column,
    };
  }

  private canStartExpr(tok: Token): boolean {
    switch (tok.type) {
      case TokenType.INT_LIT:
      case TokenType.FLOAT_LIT:
      case TokenType.STR_LIT:
      case TokenType.KW_TRUE:
      case TokenType.KW_FALSE:
      case TokenType.IDENT:
      case TokenType.LPAREN:
      case TokenType.MINUS:
      case TokenType.KW_NOT:
      case TokenType.KW_NEW:
        return true;
      default:
        return false;
    }
  }

  private parseReturnStmt(): ReturnStmt {
    const retTok = this.expect(TokenType.KW_RETURN, "Se esperaba 'return'");
    const next = this.peek();
    // Desambiguación determinista por misma línea para lenguajes sin ';'
    let value: Expr | undefined;
    if (this.canStartExpr(next) && next.line === retTok.line) {
      value = this.parseExpr(Precedence.NONE);
    }
    return {
      kind: 'Return',
      value,
      line: retTok.line,
      column: retTok.column,
    };
  }

  private parseIdentStmt(): Stmt {
    const idTok = this.expect(TokenType.IDENT, 'Se esperaba identificador');
    if (this.match(TokenType.ASSIGN)) {
      const value = this.parseExpr(Precedence.NONE);
      return {
        kind: 'Assign',
        name: idTok.lexeme,
        value,
        line: idTok.line,
        column: idTok.column,
      } satisfies AssignStmt;
    }
    if (this.match(TokenType.LBRACKET)) {
      const index = this.parseExpr(Precedence.NONE);
      this.expect(TokenType.RBRACKET, "Se esperaba ']' después del índice");
      this.expect(TokenType.ASSIGN, "Se esperaba '=' en la asignación al arreglo");
      const value = this.parseExpr(Precedence.NONE);
      return {
        kind: 'ArrayAssign',
        arrayName: idTok.lexeme,
        index,
        value,
        line: idTok.line,
        column: idTok.column,
      } satisfies ArrayAssignStmt;
    }
    if (this.match(TokenType.LPAREN)) {
      const args = this.parseArgList();
      this.expect(TokenType.RPAREN, "Se esperaba ')' después de los argumentos");
      const call: CallExpr = {
        kind: 'Call',
        callee: idTok.lexeme,
        args,
        line: idTok.line,
        column: idTok.column,
      };
      return {
        kind: 'CallStmt',
        call,
        line: idTok.line,
        column: idTok.column,
      } satisfies CallStmt;
    }

    const next = this.peek();
    this.reportError(
      `Se esperaba '=', '[' o '(' después de '${idTok.lexeme}', se encontró '${next.lexeme}'`,
      next,
    );
    throw new SyncSignal();
  }

  private parseArgList(): Expr[] {
    const args: Expr[] = [];
    if (!this.check(TokenType.RPAREN)) {
      do {
        args.push(this.parseExpr(Precedence.NONE));
      } while (this.match(TokenType.COMMA));
    }
    return args;
  }

  // ==================== Pratt Parser para Expresiones ====================

  private getInfixPrecedence(type: TokenType): Precedence {
    switch (type) {
      case TokenType.KW_OR:
        return Precedence.OR;
      case TokenType.KW_AND:
        return Precedence.AND;
      case TokenType.EQ:
      case TokenType.NEQ:
      case TokenType.LT:
      case TokenType.LE:
      case TokenType.GT:
      case TokenType.GE:
        return Precedence.COMPARE;
      case TokenType.PLUS:
      case TokenType.MINUS:
        return Precedence.TERM;
      case TokenType.STAR:
      case TokenType.SLASH:
      case TokenType.PERCENT:
        return Precedence.FACTOR;
      case TokenType.LPAREN:
      case TokenType.LBRACKET:
        return Precedence.POSTFIX;
      default:
        return Precedence.NONE;
    }
  }

  private parseExpr(minPrec: Precedence): Expr {
    let left = this.parsePrefix();

    while (!this.isAtEnd()) {
      const next = this.peek();
      const prec = this.getInfixPrecedence(next.type);
      if (prec <= minPrec) {
        break;
      }

      if (next.type === TokenType.LPAREN) {
        if (left.kind !== 'Identifier') {
          this.reportError('Solo se pueden invocar funciones por nombre', next);
          throw new SyncSignal();
        }
        this.advance(); // '('
        const args = this.parseArgList();
        this.expect(TokenType.RPAREN, "Se esperaba ')' después de los argumentos");
        left = {
          kind: 'Call',
          callee: left.name,
          args,
          line: left.line,
          column: left.column,
        };
        continue;
      }

      if (next.type === TokenType.LBRACKET) {
        this.advance(); // '['
        const index = this.parseExpr(Precedence.NONE);
        this.expect(TokenType.RBRACKET, "Se esperaba ']' para cerrar la indexación");
        left = {
          kind: 'Index',
          target: left,
          index,
          line: left.line,
          column: left.column,
        };
        continue;
      }

      const opTok = this.advance();
      const operator = opTok.lexeme as BinaryOp;
      const right = this.parseExpr(prec);
      left = {
        kind: 'Binary',
        operator,
        left,
        right,
        line: opTok.line,
        column: opTok.column,
      };
    }

    return left;
  }

  private parsePrefix(): Expr {
    const tok = this.peek();

    if (this.match(TokenType.INT_LIT)) {
      return {
        kind: 'IntLiteral',
        value: Number(tok.literal ?? parseInt(tok.lexeme, 10)),
        line: tok.line,
        column: tok.column,
      };
    }
    if (this.match(TokenType.FLOAT_LIT)) {
      return {
        kind: 'FloatLiteral',
        value: Number(tok.literal ?? parseFloat(tok.lexeme)),
        line: tok.line,
        column: tok.column,
      };
    }
    if (this.match(TokenType.STR_LIT)) {
      return {
        kind: 'StrLiteral',
        value: String(tok.literal ?? ''),
        line: tok.line,
        column: tok.column,
      };
    }
    if (this.match(TokenType.KW_TRUE)) {
      return {
        kind: 'BoolLiteral',
        value: true,
        line: tok.line,
        column: tok.column,
      };
    }
    if (this.match(TokenType.KW_FALSE)) {
      return {
        kind: 'BoolLiteral',
        value: false,
        line: tok.line,
        column: tok.column,
      };
    }
    if (this.match(TokenType.IDENT)) {
      return {
        kind: 'Identifier',
        name: tok.lexeme,
        line: tok.line,
        column: tok.column,
      };
    }
    if (this.match(TokenType.LPAREN)) {
      const expr = this.parseExpr(Precedence.NONE);
      this.expect(TokenType.RPAREN, "Se esperaba ')' para cerrar la expresión agrupada");
      return expr;
    }
    if (this.match(TokenType.MINUS)) {
      const operand = this.parseExpr(Precedence.UNARY);
      return {
        kind: 'Unary',
        operator: '-',
        operand,
        line: tok.line,
        column: tok.column,
      };
    }
    if (this.match(TokenType.KW_NOT)) {
      const operand = this.parseExpr(Precedence.NOT);
      return {
        kind: 'Unary',
        operator: 'not',
        operand,
        line: tok.line,
        column: tok.column,
      };
    }
    if (this.match(TokenType.KW_NEW)) {
      const elemType = this.parseBaseType();
      if (elemType.kind === 'primitive' && elemType.name === 'void') {
        this.reportError("No se puede instanciar un arreglo de tipo 'void'", tok);
      }
      this.expect(TokenType.LBRACKET, "Se esperaba '[' después del tipo en 'new'");
      const size = this.parseExpr(Precedence.NONE);
      this.expect(TokenType.RBRACKET, "Se esperaba ']' después del tamaño del arreglo");
      return {
        kind: 'NewArray',
        elementType: elemType.kind === 'primitive' && elemType.name === 'void' ? ERROR_TYPE : elemType,
        size,
        line: tok.line,
        column: tok.column,
      };
    }

    this.reportError(`Se esperaba una expresión válida, se encontró '${tok.lexeme}'`, tok);
    throw new SyncSignal();
  }
}

class SyncSignal {}
