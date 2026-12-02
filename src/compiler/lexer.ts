/**
 * Fase 1: Análisis Léxico de BianScript.
 *
 * Incluye:
 * - Tabla formal de definiciones regulares (Expresiones Regulares por categoría léxica).
 * - Modelo conceptual de Autómata Finito Determinista (AFD) con estados y transiciones.
 * - Tokenizador manual con estrategia Maximal Munch y rastreo exacto de línea y columna.
 */

export enum TokenType {
  // Palabras reservadas de control y declaración
  KW_LET = 'KW_LET',
  KW_FN = 'KW_FN',
  KW_RETURN = 'KW_RETURN',
  KW_IF = 'KW_IF',
  KW_ELIF = 'KW_ELIF',
  KW_ELSE = 'KW_ELSE',
  KW_WHILE = 'KW_WHILE',
  KW_FOR = 'KW_FOR',
  KW_DO = 'KW_DO',
  KW_END = 'KW_END',
  KW_BREAK = 'KW_BREAK',
  KW_CONTINUE = 'KW_CONTINUE',
  KW_NEW = 'KW_NEW',

  // Palabras reservadas de tipos
  KW_INT = 'KW_INT',
  KW_FLOAT = 'KW_FLOAT',
  KW_BOOL = 'KW_BOOL',
  KW_STR = 'KW_STR',
  KW_VOID = 'KW_VOID',

  // Operadores lógicos y literales booleanos
  KW_AND = 'KW_AND',
  KW_OR = 'KW_OR',
  KW_NOT = 'KW_NOT',
  KW_TRUE = 'KW_TRUE',
  KW_FALSE = 'KW_FALSE',

  // Identificadores y literales
  IDENT = 'IDENT',
  INT_LIT = 'INT_LIT',
  FLOAT_LIT = 'FLOAT_LIT',
  STR_LIT = 'STR_LIT',

  // Operadores aritméticos
  PLUS = 'PLUS',
  MINUS = 'MINUS',
  STAR = 'STAR',
  SLASH = 'SLASH',
  PERCENT = 'PERCENT',

  // Operadores relacionales
  EQ = 'EQ',
  NEQ = 'NEQ',
  LT = 'LT',
  LE = 'LE',
  GT = 'GT',
  GE = 'GE',

  // Asignación y flecha de tipo de retorno
  ASSIGN = 'ASSIGN',
  ARROW = 'ARROW',

  // Delimitadores
  LPAREN = 'LPAREN',
  RPAREN = 'RPAREN',
  LBRACKET = 'LBRACKET',
  RBRACKET = 'RBRACKET',
  COLON = 'COLON',
  COMMA = 'COMMA',

  // Fin de archivo
  EOF = 'EOF',
}

export interface Token {
  type: TokenType;
  lexeme: string;
  line: number;
  column: number;
  /** Valor decodificado para literales (sin comillas en cadenas). */
  literal?: number | boolean | string;
}

export interface LexError {
  message: string;
  line: number;
  column: number;
  formatted: string;
}

export interface LexResult {
  tokens: Token[];
  errors: LexError[];
}

export interface LexicalDefinition {
  id: string;
  category: string;
  tokenType: string;
  regex: string;
  example: string;
  notes: string;
}

export const LEXICAL_DEFINITIONS: LexicalDefinition[] = [
  {
    id: 'R1',
    category: 'Espacios en blanco',
    tokenType: '(Ignorado)',
    regex: '[ \\t\\r\\n]+',
    example: '  \\n',
    notes: 'Actualiza contadores de línea y columna',
  },
  {
    id: 'R2',
    category: 'Comentario de línea',
    tokenType: '(Ignorado)',
    regex: '--[^\\n]*',
    example: '-- comentario',
    notes: 'Desambiguado respecto a "-" mediante Maximal Munch',
  },
  {
    id: 'R3',
    category: 'Palabras reservadas',
    tokenType: 'KW_*',
    regex: 'let|fn|return|if|elif|else|while|for|do|end|break|continue|new|int|float|bool|str|void|and|or|not|true|false',
    example: 'fn, while, int',
    notes: 'Prioridad sobre IDENT al reconocer lexemas alfabéticos',
  },
  {
    id: 'R4',
    category: 'Identificador',
    tokenType: 'IDENT',
    regex: '[a-zA-Z_][a-zA-Z0-9_]*',
    example: '_update, score, px_1',
    notes: 'Cualquier identificador que no coincida con R3',
  },
  {
    id: 'R5',
    category: 'Literal flotante',
    tokenType: 'FLOAT_LIT',
    regex: '[0-9]+\\.[0-9]+',
    example: '3.14, 0.5',
    notes: 'Mayor longitud (Maximal Munch) que INT_LIT cuando hay "."',
  },
  {
    id: 'R6',
    category: 'Literal entero',
    tokenType: 'INT_LIT',
    regex: '[0-9]+',
    example: '0, 128, 64',
    notes: 'Secuencia no vacía de dígitos decimales',
  },
  {
    id: 'R7',
    category: 'Literal cadena',
    tokenType: 'STR_LIT',
    regex: '"([^"\\\\\\n]|\\\\["\\\\ntr])*"',
    example: '"BIANYI 26"',
    notes: 'Soporta escapes \\", \\\\, \\n, \\t, \\r',
  },
  {
    id: 'R8',
    category: 'Flecha de retorno',
    tokenType: 'ARROW',
    regex: '->',
    example: '->',
    notes: 'Prioridad sobre MINUS ("-") por Maximal Munch',
  },
  {
    id: 'R9',
    category: 'Operadores relacionales',
    tokenType: 'EQ | NEQ | LT | LE | GT | GE',
    regex: '==|!=|<=|>=|<|>',
    example: '==, !=, <=',
    notes: 'Operadores de 2 caracteres tienen prioridad sobre 1 carácter',
  },
  {
    id: 'R10',
    category: 'Operadores aritméticos',
    tokenType: 'PLUS | MINUS | STAR | SLASH | PERCENT',
    regex: '\\+|-|\\*|/|%',
    example: '+, -, *, /, %',
    notes: 'Operadores aritméticos unarios/binarios',
  },
  {
    id: 'R11',
    category: 'Asignación y delimitadores',
    tokenType: 'ASSIGN | LPAREN | RPAREN | LBRACKET | RBRACKET | COLON | COMMA',
    regex: '=|\\(|\\)|\\[|\\]|:|,',
    example: '=, (, ), [, ], :, ,',
    notes: 'Puntuación sintáctica del lenguaje',
  },
];

export interface DfaTransition {
  from: string;
  input: string;
  to: string;
  action: string;
}

export const LEXER_DFA_STATES = [
  { state: 'q0', accepting: false, description: 'Estado inicial (START)' },
  { state: 'q1', accepting: true, description: 'Identificador / Palabra reservada (IDENT / KW_*)' },
  { state: 'q2', accepting: true, description: 'Entero (INT_LIT)' },
  { state: 'q3', accepting: false, description: 'Punto decimal visto tras dígitos' },
  { state: 'q4', accepting: true, description: 'Flotante (FLOAT_LIT)' },
  { state: 'q5', accepting: true, description: 'Menos simple (MINUS), inicio de "--" o "->"' },
  { state: 'q6', accepting: true, description: 'Comentario de línea (-- ...)' },
  { state: 'q7', accepting: true, description: 'Flecha ARROW (->)' },
  { state: 'q8', accepting: false, description: 'Dentro de literal cadena ("...")' },
  { state: 'q9', accepting: false, description: 'Escape dentro de cadena (\\)' },
  { state: 'q10', accepting: true, description: 'Cadena cerrada (STR_LIT)' },
  { state: 'q11', accepting: true, description: 'Operador relacional/asignación (=, ==, <, <=, >, >=)' },
  { state: 'q12', accepting: false, description: 'Signo ! esperando =' },
  { state: 'q13', accepting: true, description: 'Desigualdad (NEQ !=)' },
];

export const LEXER_DFA_TRANSITIONS: DfaTransition[] = [
  { from: 'q0', input: '[ \\t\\r\\n]', to: 'q0', action: 'Ignorar y actualizar línea/col' },
  { from: 'q0', input: '[a-zA-Z_]', to: 'q1', action: 'Acumular lexema' },
  { from: 'q1', input: '[a-zA-Z0-9_]', to: 'q1', action: 'Continuar IDENT / revisar tabla KW' },
  { from: 'q0', input: '[0-9]', to: 'q2', action: 'Acumular dígitos enteros' },
  { from: 'q2', input: '[0-9]', to: 'q2', action: 'Continuar INT_LIT' },
  { from: 'q2', input: '.', to: 'q3', action: 'Preparar FLOAT_LIT' },
  { from: 'q3', input: '[0-9]', to: 'q4', action: 'Acumular parte decimal' },
  { from: 'q4', input: '[0-9]', to: 'q4', action: 'Continuar FLOAT_LIT' },
  { from: 'q0', input: '-', to: 'q5', action: 'Lookahead: -, --, o ->' },
  { from: 'q5', input: '-', to: 'q6', action: 'Entrar en comentario hasta \\n' },
  { from: 'q5', input: '>', to: 'q7', action: 'Emitir ARROW' },
  { from: 'q0', input: '"', to: 'q8', action: 'Iniciar cadena' },
  { from: 'q8', input: '\\\\', to: 'q9', action: 'Leer carácter de escape' },
  { from: 'q9', input: '["\\\\ntr]', to: 'q8', action: 'Decodificar escape' },
  { from: 'q8', input: '"', to: 'q10', action: 'Emitir STR_LIT' },
  { from: 'q0', input: '[=<>]', to: 'q11', action: 'Verificar segundo carácter =' },
  { from: 'q0', input: '!', to: 'q12', action: 'Requiere = siguiente' },
  { from: 'q12', input: '=', to: 'q13', action: 'Emitir NEQ (!=)' },
];

const KEYWORDS: Record<string, TokenType> = {
  let: TokenType.KW_LET,
  fn: TokenType.KW_FN,
  return: TokenType.KW_RETURN,
  if: TokenType.KW_IF,
  elif: TokenType.KW_ELIF,
  else: TokenType.KW_ELSE,
  while: TokenType.KW_WHILE,
  for: TokenType.KW_FOR,
  do: TokenType.KW_DO,
  end: TokenType.KW_END,
  break: TokenType.KW_BREAK,
  continue: TokenType.KW_CONTINUE,
  new: TokenType.KW_NEW,
  int: TokenType.KW_INT,
  float: TokenType.KW_FLOAT,
  bool: TokenType.KW_BOOL,
  str: TokenType.KW_STR,
  void: TokenType.KW_VOID,
  and: TokenType.KW_AND,
  or: TokenType.KW_OR,
  not: TokenType.KW_NOT,
  true: TokenType.KW_TRUE,
  false: TokenType.KW_FALSE,
};

function isDigit(ch: string): boolean {
  return ch >= '0' && ch <= '9';
}

function isIdentStart(ch: string): boolean {
  return (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_';
}

function isIdentPart(ch: string): boolean {
  return isIdentStart(ch) || isDigit(ch);
}

export function tokenize(source: string): LexResult {
  const tokens: Token[] = [];
  const errors: LexError[] = [];

  let i = 0;
  let line = 1;
  let column = 1;
  const len = source.length;

  const addError = (message: string, errLine: number, errCol: number) => {
    errors.push({
      message,
      line: errLine,
      column: errCol,
      formatted: `[Error Léxico ${errLine}:${errCol}]: ${message}`,
    });
  };

  const advance = (): string => {
    const ch = source[i++];
    if (ch === '\n') {
      line++;
      column = 1;
    } else {
      column++;
    }
    return ch;
  };

  const peek = (offset = 0): string => {
    return i + offset < len ? source[i + offset] : '';
  };

  while (i < len) {
    const ch = peek();

    // 1. Espacios en blanco
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
      advance();
      continue;
    }

    const startLine = line;
    const startCol = column;

    // 2. Comentarios '--' o flecha '->' o '-'
    if (ch === '-') {
      if (peek(1) === '-') {
        advance();
        advance();
        while (i < len && peek() !== '\n') {
          advance();
        }
        continue;
      }
      if (peek(1) === '>') {
        advance();
        advance();
        tokens.push({ type: TokenType.ARROW, lexeme: '->', line: startLine, column: startCol });
        continue;
      }
      advance();
      tokens.push({ type: TokenType.MINUS, lexeme: '-', line: startLine, column: startCol });
      continue;
    }

    // 3. Literales numéricos (INT_LIT o FLOAT_LIT)
    if (isDigit(ch)) {
      let lexeme = '';
      while (i < len && isDigit(peek())) {
        lexeme += advance();
      }
      if (peek() === '.') {
        if (isDigit(peek(1))) {
          lexeme += advance(); // '.'
          while (i < len && isDigit(peek())) {
            lexeme += advance();
          }
          tokens.push({
            type: TokenType.FLOAT_LIT,
            lexeme,
            line: startLine,
            column: startCol,
            literal: parseFloat(lexeme),
          });
        } else {
          advance(); // consumir '.' malformado
          addError(`Literal flotante malformado '${lexeme}.' (se esperaban dígitos después del punto)`, startLine, startCol);
        }
      } else {
        tokens.push({
          type: TokenType.INT_LIT,
          lexeme,
          line: startLine,
          column: startCol,
          literal: parseInt(lexeme, 10),
        });
      }
      continue;
    }

    // 4. Identificadores y palabras reservadas
    if (isIdentStart(ch)) {
      let lexeme = '';
      while (i < len && isIdentPart(peek())) {
        lexeme += advance();
      }
      const kwType = Object.prototype.hasOwnProperty.call(KEYWORDS, lexeme) ? KEYWORDS[lexeme] : undefined;
      if (kwType !== undefined) {
        const token: Token = { type: kwType, lexeme, line: startLine, column: startCol };
        if (kwType === TokenType.KW_TRUE) token.literal = true;
        else if (kwType === TokenType.KW_FALSE) token.literal = false;
        tokens.push(token);
      } else {
        tokens.push({ type: TokenType.IDENT, lexeme, line: startLine, column: startCol });
      }
      continue;
    }

    // 5. Literales de cadena
    if (ch === '"') {
      let raw = advance(); // '"'
      let value = '';
      let closed = false;
      while (i < len) {
        const c = peek();
        if (c === '\n') {
          break;
        }
        if (c === '"') {
          raw += advance();
          closed = true;
          break;
        }
        if (c === '\\') {
          raw += advance();
          const escLine = line;
          const escCol = column;
          if (i >= len || peek() === '\n') {
            break;
          }
          const esc = advance();
          raw += esc;
          if (esc === '"') value += '"';
          else if (esc === '\\') value += '\\';
          else if (esc === 'n') value += '\n';
          else if (esc === 't') value += '\t';
          else if (esc === 'r') value += '\r';
          else {
            addError(`Secuencia de escape inválida '\\${esc}' en literal de cadena`, escLine, escCol);
            value += esc;
          }
        } else {
          const char = advance();
          raw += char;
          value += char;
        }
      }

      if (!closed) {
        addError('Cadena de texto sin cerrar antes del fin de línea o archivo', startLine, startCol);
      } else {
        tokens.push({
          type: TokenType.STR_LIT,
          lexeme: raw,
          line: startLine,
          column: startCol,
          literal: value,
        });
      }
      continue;
    }

    // 6. Operadores de uno o dos caracteres y delimitadores
    if (ch === '+') {
      advance();
      tokens.push({ type: TokenType.PLUS, lexeme: '+', line: startLine, column: startCol });
      continue;
    }
    if (ch === '*') {
      advance();
      tokens.push({ type: TokenType.STAR, lexeme: '*', line: startLine, column: startCol });
      continue;
    }
    if (ch === '/') {
      advance();
      tokens.push({ type: TokenType.SLASH, lexeme: '/', line: startLine, column: startCol });
      continue;
    }
    if (ch === '%') {
      advance();
      tokens.push({ type: TokenType.PERCENT, lexeme: '%', line: startLine, column: startCol });
      continue;
    }
    if (ch === '=') {
      advance();
      if (peek() === '=') {
        advance();
        tokens.push({ type: TokenType.EQ, lexeme: '==', line: startLine, column: startCol });
      } else {
        tokens.push({ type: TokenType.ASSIGN, lexeme: '=', line: startLine, column: startCol });
      }
      continue;
    }
    if (ch === '!') {
      advance();
      if (peek() === '=') {
        advance();
        tokens.push({ type: TokenType.NEQ, lexeme: '!=', line: startLine, column: startCol });
      } else {
        addError("Carácter inesperado '!' (para negación lógica use 'not', para desigualdad use '!=')", startLine, startCol);
      }
      continue;
    }
    if (ch === '<') {
      advance();
      if (peek() === '=') {
        advance();
        tokens.push({ type: TokenType.LE, lexeme: '<=', line: startLine, column: startCol });
      } else {
        tokens.push({ type: TokenType.LT, lexeme: '<', line: startLine, column: startCol });
      }
      continue;
    }
    if (ch === '>') {
      advance();
      if (peek() === '=') {
        advance();
        tokens.push({ type: TokenType.GE, lexeme: '>=', line: startLine, column: startCol });
      } else {
        tokens.push({ type: TokenType.GT, lexeme: '>', line: startLine, column: startCol });
      }
      continue;
    }
    if (ch === '(') {
      advance();
      tokens.push({ type: TokenType.LPAREN, lexeme: '(', line: startLine, column: startCol });
      continue;
    }
    if (ch === ')') {
      advance();
      tokens.push({ type: TokenType.RPAREN, lexeme: ')', line: startLine, column: startCol });
      continue;
    }
    if (ch === '[') {
      advance();
      tokens.push({ type: TokenType.LBRACKET, lexeme: '[', line: startLine, column: startCol });
      continue;
    }
    if (ch === ']') {
      advance();
      tokens.push({ type: TokenType.RBRACKET, lexeme: ']', line: startLine, column: startCol });
      continue;
    }
    if (ch === ':') {
      advance();
      tokens.push({ type: TokenType.COLON, lexeme: ':', line: startLine, column: startCol });
      continue;
    }
    if (ch === ',') {
      advance();
      tokens.push({ type: TokenType.COMMA, lexeme: ',', line: startLine, column: startCol });
      continue;
    }

    // Carácter no reconocido
    advance();
    addError(`Carácter inesperado '${ch}'`, startLine, startCol);
  }

  tokens.push({
    type: TokenType.EOF,
    lexeme: 'EOF',
    line,
    column,
  });

  return { tokens, errors };
}
