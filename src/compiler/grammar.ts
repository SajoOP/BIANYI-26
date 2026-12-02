/**
 * Fase 2 (Teoría de Gramáticas): Gramática Libre de Contexto (GLC) formal de BianScript
 * y cálculo automático de conjuntos FIRST, FOLLOW y PREDICT (LL(1)).
 */

export const EPSILON = 'ε';
export const EOF_SYMBOL = '$';

export interface Production {
  id: number;
  head: string;
  body: string[];
}

export interface GrammarDefinition {
  startSymbol: string;
  nonTerminals: string[];
  terminals: string[];
  productions: Production[];
}

export interface ProductionPredict {
  production: Production;
  predict: string[];
}

export interface LL1Conflict {
  nonTerminal: string;
  terminal: string;
  productions: number[];
  resolutionNote?: string;
}

export interface GrammarAnalysis {
  grammar: GrammarDefinition;
  first: Record<string, string[]>;
  follow: Record<string, string[]>;
  predict: ProductionPredict[];
  conflicts: LL1Conflict[];
}

function rawProductions(): Array<[string, string[]]> {
  return [
    ['Program', ['TopItemList', EOF_SYMBOL]],
    ['TopItemList', ['TopItem', 'TopItemList']],
    ['TopItemList', [EPSILON]],
    ['TopItem', ['FnDecl']],
    ['TopItem', ['Stmt']],

    ['FnDecl', ["'fn'", 'IDENT', "'('", 'ParamListOpt', "')'", 'ReturnTypeOpt', 'Block', "'end'"]],
    ['ParamListOpt', ['Param', 'ParamListTail']],
    ['ParamListOpt', [EPSILON]],
    ['ParamListTail', ["','", 'Param', 'ParamListTail']],
    ['ParamListTail', [EPSILON]],
    ['Param', ['IDENT', "':'", 'Type']],
    ['ReturnTypeOpt', ["'->'", 'Type']],
    ['ReturnTypeOpt', [EPSILON]],

    ['Type', ['BaseType', 'ArraySuffixOpt']],
    ['BaseType', ["'int'"]],
    ['BaseType', ["'float'"]],
    ['BaseType', ["'bool'"]],
    ['BaseType', ["'str'"]],
    ['BaseType', ["'void'"]],
    ['ArraySuffixOpt', ["'['", "']'"]],
    ['ArraySuffixOpt', [EPSILON]],

    ['Block', ['StmtList']],
    ['StmtList', ['Stmt', 'StmtList']],
    ['StmtList', [EPSILON]],

    ['Stmt', ['VarDecl']],
    ['Stmt', ['IfStmt']],
    ['Stmt', ['WhileStmt']],
    ['Stmt', ['ForStmt']],
    ['Stmt', ['ReturnStmt']],
    ['Stmt', ['BreakStmt']],
    ['Stmt', ['ContinueStmt']],
    ['Stmt', ['IdentStmt']],

    ['VarDecl', ["'let'", 'IDENT', 'TypeAnnotOpt', "'='", 'Expr']],
    ['TypeAnnotOpt', ["':'", 'Type']],
    ['TypeAnnotOpt', [EPSILON]],

    ['IfStmt', ["'if'", 'Expr', 'Block', 'ElifList', 'ElseOpt', "'end'"]],
    ['ElifList', ["'elif'", 'Expr', 'Block', 'ElifList']],
    ['ElifList', [EPSILON]],
    ['ElseOpt', ["'else'", 'Block']],
    ['ElseOpt', [EPSILON]],

    ['WhileStmt', ["'while'", 'Expr', "'do'", 'Block', "'end'"]],
    ['ForStmt', ["'for'", 'IDENT', 'TypeAnnotOpt', "'='", 'Expr', "','", 'Expr', 'ForStepOpt', "'do'", 'Block', "'end'"]],
    ['ForStepOpt', ["','", 'Expr']],
    ['ForStepOpt', [EPSILON]],

    ['ReturnStmt', ["'return'", 'ExprOpt']],
    ['ExprOpt', ['Expr']],
    ['ExprOpt', [EPSILON]],
    ['BreakStmt', ["'break'"]],
    ['ContinueStmt', ["'continue'"]],

    ['IdentStmt', ['IDENT', 'IdentStmtTail']],
    ['IdentStmtTail', ["'='", 'Expr']],
    ['IdentStmtTail', ["'['", 'Expr', "']'", "'='", 'Expr']],
    ['IdentStmtTail', ["'('", 'ArgListOpt', "')'"]],

    ['ArgListOpt', ['Expr', 'ArgListTail']],
    ['ArgListOpt', [EPSILON]],
    ['ArgListTail', ["','", 'Expr', 'ArgListTail']],
    ['ArgListTail', [EPSILON]],

    // Jerarquía de expresiones sin recursión por la izquierda (equivalente a Pratt Parsing)
    ['Expr', ['OrExpr']],
    ['OrExpr', ['AndExpr', 'OrTail']],
    ['OrTail', ["'or'", 'AndExpr', 'OrTail']],
    ['OrTail', [EPSILON]],
    ['AndExpr', ['NotExpr', 'AndTail']],
    ['AndTail', ["'and'", 'NotExpr', 'AndTail']],
    ['AndTail', [EPSILON]],
    ['NotExpr', ["'not'", 'NotExpr']],
    ['NotExpr', ['CmpExpr']],
    ['CmpExpr', ['AddExpr', 'CmpTail']],
    ['CmpTail', ['CmpOp', 'AddExpr']],
    ['CmpTail', [EPSILON]],
    ['CmpOp', ["'=='"]],
    ['CmpOp', ["'!='"]],
    ['CmpOp', ["'<'"]],
    ['CmpOp', ["'<='"]],
    ['CmpOp', ["'>'"]],
    ['CmpOp', ["'>='"]],
    ['AddExpr', ['MulExpr', 'AddTail']],
    ['AddTail', ["'+'", 'MulExpr', 'AddTail']],
    ['AddTail', ["'-'", 'MulExpr', 'AddTail']],
    ['AddTail', [EPSILON]],
    ['MulExpr', ['UnaryExpr', 'MulTail']],
    ['MulTail', ["'*'", 'UnaryExpr', 'MulTail']],
    ['MulTail', ["'/'", 'UnaryExpr', 'MulTail']],
    ['MulTail', ["'%'", 'UnaryExpr', 'MulTail']],
    ['MulTail', [EPSILON]],
    ['UnaryExpr', ["'-'", 'UnaryExpr']],
    ['UnaryExpr', ['PostfixExpr']],
    ['PostfixExpr', ['Primary', 'PostfixTail']],
    ['PostfixTail', ["'('", 'ArgListOpt', "')'", 'PostfixTail']],
    ['PostfixTail', ["'['", 'Expr', "']'", 'PostfixTail']],
    ['PostfixTail', [EPSILON]],
    ['Primary', ['INT_LIT']],
    ['Primary', ['FLOAT_LIT']],
    ['Primary', ['STR_LIT']],
    ['Primary', ["'true'"]],
    ['Primary', ["'false'"]],
    ['Primary', ['IDENT']],
    ['Primary', ["'('", 'Expr', "')'"]],
    ['Primary', ["'new'", 'BaseType', "'['", 'Expr', "']'"]],
  ];
}

export function buildBianScriptGrammar(): GrammarDefinition {
  const raw = rawProductions();
  const nonTerminalSet = new Set<string>();
  for (const [head] of raw) {
    nonTerminalSet.add(head);
  }
  const terminalSet = new Set<string>();
  const productions: Production[] = raw.map(([head, body], idx) => {
    for (const sym of body) {
      if (sym !== EPSILON && !nonTerminalSet.has(sym)) {
        terminalSet.add(sym);
      }
    }
    return { id: idx + 1, head, body };
  });

  return {
    startSymbol: 'Program',
    nonTerminals: Array.from(nonTerminalSet),
    terminals: Array.from(terminalSet),
    productions,
  };
}

export const BIANSCRIPT_GRAMMAR: GrammarDefinition = buildBianScriptGrammar();

function addAll(target: Set<string>, items: Iterable<string>): boolean {
  let changed = false;
  for (const item of items) {
    if (!target.has(item)) {
      target.add(item);
      changed = true;
    }
  }
  return changed;
}

export function computeFirstSets(grammar: GrammarDefinition): Map<string, Set<string>> {
  const first = new Map<string, Set<string>>();
  const ntSet = new Set(grammar.nonTerminals);

  for (const t of grammar.terminals) {
    first.set(t, new Set([t]));
  }
  for (const nt of grammar.nonTerminals) {
    first.set(nt, new Set());
  }

  let changed = true;
  while (changed) {
    changed = false;
    for (const prod of grammar.productions) {
      const headSet = first.get(prod.head)!;

      if (prod.body.length === 1 && prod.body[0] === EPSILON) {
        if (!headSet.has(EPSILON)) {
          headSet.add(EPSILON);
          changed = true;
        }
        continue;
      }

      let allNullable = true;
      for (const sym of prod.body) {
        if (sym === EPSILON) continue;
        const symFirst = ntSet.has(sym) ? first.get(sym)! : new Set([sym]);
        for (const f of symFirst) {
          if (f !== EPSILON && !headSet.has(f)) {
            headSet.add(f);
            changed = true;
          }
        }
        if (!symFirst.has(EPSILON)) {
          allNullable = false;
          break;
        }
      }

      if (allNullable && !headSet.has(EPSILON)) {
        headSet.add(EPSILON);
        changed = true;
      }
    }
  }

  return first;
}

export function firstOfSequence(
  sequence: string[],
  firstSets: Map<string, Set<string>>,
): Set<string> {
  const result = new Set<string>();
  if (sequence.length === 0 || (sequence.length === 1 && sequence[0] === EPSILON)) {
    result.add(EPSILON);
    return result;
  }

  let allNullable = true;
  for (const sym of sequence) {
    if (sym === EPSILON) continue;
    const symFirst = firstSets.get(sym) ?? new Set([sym]);
    for (const f of symFirst) {
      if (f !== EPSILON) result.add(f);
    }
    if (!symFirst.has(EPSILON)) {
      allNullable = false;
      break;
    }
  }

  if (allNullable) {
    result.add(EPSILON);
  }
  return result;
}

export function computeFollowSets(
  grammar: GrammarDefinition,
  firstSets: Map<string, Set<string>>,
): Map<string, Set<string>> {
  const follow = new Map<string, Set<string>>();
  const ntSet = new Set(grammar.nonTerminals);

  for (const nt of grammar.nonTerminals) {
    follow.set(nt, new Set());
  }
  follow.get(grammar.startSymbol)!.add(EOF_SYMBOL);

  let changed = true;
  while (changed) {
    changed = false;
    for (const prod of grammar.productions) {
      const body = prod.body;
      for (let i = 0; i < body.length; i++) {
        const sym = body[i];
        if (!ntSet.has(sym)) continue;

        const beta = body.slice(i + 1);
        const betaFirst = firstOfSequence(beta, firstSets);
        const symFollow = follow.get(sym)!;

        for (const f of betaFirst) {
          if (f !== EPSILON && !symFollow.has(f)) {
            symFollow.add(f);
            changed = true;
          }
        }

        if (beta.length === 0 || betaFirst.has(EPSILON)) {
          if (addAll(symFollow, follow.get(prod.head)!)) {
            changed = true;
          }
        }
      }
    }
  }

  return follow;
}

function sortSymbols(symbols: Iterable<string>): string[] {
  return Array.from(symbols).sort((a, b) => {
    if (a === EPSILON) return 1;
    if (b === EPSILON) return -1;
    if (a === EOF_SYMBOL) return 1;
    if (b === EOF_SYMBOL) return -1;
    return a.localeCompare(b);
  });
}

export function analyzeGrammar(grammar: GrammarDefinition = BIANSCRIPT_GRAMMAR): GrammarAnalysis {
  const firstMap = computeFirstSets(grammar);
  const followMap = computeFollowSets(grammar, firstMap);

  const first: Record<string, string[]> = {};
  const follow: Record<string, string[]> = {};
  for (const nt of grammar.nonTerminals) {
    first[nt] = sortSymbols(firstMap.get(nt)!);
    follow[nt] = sortSymbols(followMap.get(nt)!);
  }

  const predict: ProductionPredict[] = [];
  const tableByNt = new Map<string, Map<string, number[]>>();

  for (const prod of grammar.productions) {
    const bodyFirst = firstOfSequence(prod.body, firstMap);
    const predSet = new Set<string>();
    for (const sym of bodyFirst) {
      if (sym !== EPSILON) predSet.add(sym);
    }
    if (bodyFirst.has(EPSILON)) {
      for (const sym of followMap.get(prod.head)!) {
        predSet.add(sym);
      }
    }

    const sortedPredict = sortSymbols(predSet);
    predict.push({ production: prod, predict: sortedPredict });

    if (!tableByNt.has(prod.head)) {
      tableByNt.set(prod.head, new Map());
    }
    const ntRow = tableByNt.get(prod.head)!;
    for (const term of sortedPredict) {
      if (!ntRow.has(term)) ntRow.set(term, []);
      ntRow.get(term)!.push(prod.id);
    }
  }

  const conflicts: LL1Conflict[] = [];
  for (const [nt, row] of tableByNt.entries()) {
    for (const [term, prods] of row.entries()) {
      if (prods.length > 1) {
        const note =
          nt === 'ExprOpt' && term === 'IDENT'
            ? "Resuelto determinísticamente en el parser mediante desambiguación por misma línea (newline lookahead): 'return' sin expresión termina si IDENT inicia en una línea posterior."
            : undefined;
        conflicts.push({
          nonTerminal: nt,
          terminal: term,
          productions: prods,
          resolutionNote: note,
        });
      }
    }
  }

  return {
    grammar,
    first,
    follow,
    predict,
    conflicts,
  };
}

export const BIANSCRIPT_GRAMMAR_ANALYSIS: GrammarAnalysis = analyzeGrammar(BIANSCRIPT_GRAMMAR);
