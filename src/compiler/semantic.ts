/**
 * Fase 3: Análisis Semántico y Decoración del AST para BianScript.
 *
 * Implementa:
 * 1. Tabla de símbolos jerárquica (global, función, bloques anidados) con offsets de memoria.
 * 2. Verificación e inferencia de tipos (con promoción implícita int -> float y rechazo de str + int).
 * 3. Verificación de etiquetas/contexto (break/continue solo dentro de while/for, no redeclaraciones).
 * 4. Verificación de control de flujo (rutas de retorno obligatorias en funciones no-void y detección de código inalcanzable).
 */

import {
  AssignStmt,
  ArrayAssignStmt,
  BianType,
  BOOL_TYPE,
  CallExpr,
  ERROR_TYPE,
  Expr,
  FLOAT_TYPE,
  FnDecl,
  ForStmt,
  IfStmt,
  INT_TYPE,
  isArrayType,
  isAssignableTo,
  isNumericType,
  isPrimitiveType,
  makeArrayType,
  ProgramNode,
  ReturnStmt,
  Stmt,
  STR_TYPE,
  typeToString,
  typesEqual,
  VarDeclStmt,
  VOID_TYPE,
  WhileStmt,
} from './ast.ts';

export type SymbolCategory = 'variable' | 'param' | 'function' | 'syscall';

export interface SymbolEntry {
  name: string;
  category: SymbolCategory;
  type: BianType;
  paramTypes?: BianType[];
  returnType?: BianType;
  scopeId: number;
  scopeName: string;
  offset: number;
  line: number;
  column: number;
}

export interface ScopeNode {
  id: number;
  name: string;
  parentId: number | null;
  depth: number;
  symbols: SymbolEntry[];
}

export interface SemanticDiagnostic {
  severity: 'error' | 'warning';
  message: string;
  line: number;
  column: number;
  formatted: string;
}

export interface SemanticCheckEntry {
  kind: 'symbol' | 'type' | 'promotion' | 'label' | 'flow';
  status: 'ok' | 'warning' | 'error';
  message: string;
  line: number;
  column: number;
}

export interface BuiltinSyscallSpec {
  id: number;
  name: string;
  paramTypes: BianType[];
  returnType: BianType;
  polymorphic?: 'abs' | 'minmax' | 'tostr' | 'len';
  description: string;
}

export const BUILTIN_SYSCALLS: BuiltinSyscallSpec[] = [
  { id: 0, name: 'cls', paramTypes: [INT_TYPE], returnType: VOID_TYPE, description: 'Limpia pantalla con color 0..15' },
  { id: 1, name: 'pset', paramTypes: [INT_TYPE, INT_TYPE, INT_TYPE], returnType: VOID_TYPE, description: 'Dibuja un píxel (x, y, col)' },
  { id: 2, name: 'pget', paramTypes: [INT_TYPE, INT_TYPE], returnType: INT_TYPE, description: 'Lee el color del píxel (x, y)' },
  { id: 3, name: 'rect', paramTypes: [INT_TYPE, INT_TYPE, INT_TYPE, INT_TYPE, INT_TYPE], returnType: VOID_TYPE, description: 'Dibuja borde de rectángulo' },
  { id: 4, name: 'rectfill', paramTypes: [INT_TYPE, INT_TYPE, INT_TYPE, INT_TYPE, INT_TYPE], returnType: VOID_TYPE, description: 'Dibuja rectángulo relleno' },
  { id: 5, name: 'circ', paramTypes: [INT_TYPE, INT_TYPE, INT_TYPE, INT_TYPE], returnType: VOID_TYPE, description: 'Dibuja circunferencia' },
  { id: 6, name: 'circfill', paramTypes: [INT_TYPE, INT_TYPE, INT_TYPE, INT_TYPE], returnType: VOID_TYPE, description: 'Dibuja círculo relleno' },
  { id: 7, name: 'line', paramTypes: [INT_TYPE, INT_TYPE, INT_TYPE, INT_TYPE, INT_TYPE], returnType: VOID_TYPE, description: 'Traza línea de (x0,y0) a (x1,y1)' },
  { id: 8, name: 'spr', paramTypes: [INT_TYPE, INT_TYPE, INT_TYPE], returnType: VOID_TYPE, description: 'Dibuja sprite 8x8 por ID' },
  { id: 9, name: 'print', paramTypes: [STR_TYPE, INT_TYPE, INT_TYPE, INT_TYPE], returnType: VOID_TYPE, description: 'Imprime texto bitmap 4x6' },
  { id: 10, name: 'btn', paramTypes: [INT_TYPE], returnType: BOOL_TYPE, description: 'Estado continuo del botón 0..5' },
  { id: 11, name: 'btnp', paramTypes: [INT_TYPE], returnType: BOOL_TYPE, description: 'Flanco de pulsación del botón 0..5' },
  { id: 12, name: 'rnd', paramTypes: [FLOAT_TYPE], returnType: FLOAT_TYPE, description: 'Número pseudoaleatorio en [0, max)' },
  { id: 13, name: 'flr', paramTypes: [FLOAT_TYPE], returnType: INT_TYPE, description: 'Parte entera hacia abajo (floor)' },
  { id: 14, name: 'abs', paramTypes: [FLOAT_TYPE], returnType: FLOAT_TYPE, polymorphic: 'abs', description: 'Valor absoluto (int o float)' },
  { id: 15, name: 'min', paramTypes: [FLOAT_TYPE, FLOAT_TYPE], returnType: FLOAT_TYPE, polymorphic: 'minmax', description: 'Mínimo entre dos números' },
  { id: 16, name: 'max', paramTypes: [FLOAT_TYPE, FLOAT_TYPE], returnType: FLOAT_TYPE, polymorphic: 'minmax', description: 'Máximo entre dos números' },
  { id: 17, name: 'tostr', paramTypes: [INT_TYPE], returnType: STR_TYPE, polymorphic: 'tostr', description: 'Convierte int/float/bool a str' },
  { id: 18, name: 'len', paramTypes: [makeArrayType(INT_TYPE)], returnType: INT_TYPE, polymorphic: 'len', description: 'Longitud de un arreglo o cadena' },
  { id: 19, name: 'overlaps', paramTypes: [FLOAT_TYPE, FLOAT_TYPE, FLOAT_TYPE, FLOAT_TYPE, FLOAT_TYPE, FLOAT_TYPE, FLOAT_TYPE, FLOAT_TYPE], returnType: BOOL_TYPE, description: 'Indica si dos rectángulos axis-aligned se superponen; tocar bordes no cuenta' },
  { id: 20, name: 'offscreen', paramTypes: [FLOAT_TYPE, FLOAT_TYPE, FLOAT_TYPE, FLOAT_TYPE], returnType: BOOL_TYPE, description: 'Indica si un rectángulo está completamente fuera de la pantalla' },
  { id: 21, name: 'random_int', paramTypes: [INT_TYPE, INT_TYPE], returnType: INT_TYPE, description: 'Entero pseudoaleatorio en el rango inclusivo [min, max]' },
];

export const SYSCALL_MAP = new Map<string, BuiltinSyscallSpec>(
  BUILTIN_SYSCALLS.map((s) => [s.name, s]),
);

export interface SemanticResult {
  decoratedAst: ProgramNode;
  scopes: ScopeNode[];
  symbols: SymbolEntry[];
  errors: SemanticDiagnostic[];
  warnings: SemanticDiagnostic[];
  checksLog: SemanticCheckEntry[];
  globalCount: number;
}

class Scope {
  readonly id: number;
  readonly name: string;
  readonly parent: Scope | null;
  readonly depth: number;
  readonly entries = new Map<string, SymbolEntry>();
  readonly orderedSymbols: SymbolEntry[] = [];

  constructor(id: number, name: string, parent: Scope | null) {
    this.id = id;
    this.name = name;
    this.parent = parent;
    this.depth = parent ? parent.depth + 1 : 0;
  }

  define(entry: SymbolEntry): boolean {
    if (this.entries.has(entry.name)) {
      return false;
    }
    this.entries.set(entry.name, entry);
    this.orderedSymbols.push(entry);
    return true;
  }

  lookupLocal(name: string): SymbolEntry | undefined {
    return this.entries.get(name);
  }

  lookup(name: string): SymbolEntry | undefined {
    const local = this.entries.get(name);
    if (local) return local;
    return this.parent ? this.parent.lookup(name) : undefined;
  }
}

export function analyzeSemantics(ast: ProgramNode): SemanticResult {
  const analyzer = new SemanticAnalyzer();
  return analyzer.analyze(ast);
}

class SemanticAnalyzer {
  private scopes: Scope[] = [];
  private nextScopeId = 0;
  private errors: SemanticDiagnostic[] = [];
  private warnings: SemanticDiagnostic[] = [];
  private checksLog: SemanticCheckEntry[] = [];
  private globalSlotCounter = 0;

  private currentFn: FnDecl | null = null;
  private currentFnLocalCounter = 0;
  private loopDepth = 0;
  private blockCounter = 0;

  private createScope(name: string, parent: Scope | null): Scope {
    const scope = new Scope(this.nextScopeId++, name, parent);
    this.scopes.push(scope);
    return scope;
  }

  private addError(message: string, line: number, column: number, kind: SemanticCheckEntry['kind']): void {
    this.errors.push({
      severity: 'error',
      message,
      line,
      column,
      formatted: `[Error Semántico ${line}:${column}]: ${message}`,
    });
    this.checksLog.push({ kind, status: 'error', message, line, column });
  }

  private addWarning(message: string, line: number, column: number, kind: SemanticCheckEntry['kind']): void {
    this.warnings.push({
      severity: 'warning',
      message,
      line,
      column,
      formatted: `[Advertencia Semántica ${line}:${column}]: ${message}`,
    });
    this.checksLog.push({ kind, status: 'warning', message, line, column });
  }

  private logOk(kind: SemanticCheckEntry['kind'], message: string, line: number, column: number): void {
    this.checksLog.push({ kind, status: 'ok', message, line, column });
  }

  analyze(program: ProgramNode): SemanticResult {
    const builtinScope = this.createScope('syscalls', null);
    for (const sys of BUILTIN_SYSCALLS) {
      builtinScope.define({
        name: sys.name,
        category: 'syscall',
        type: sys.returnType,
        paramTypes: sys.paramTypes,
        returnType: sys.returnType,
        scopeId: builtinScope.id,
        scopeName: builtinScope.name,
        offset: sys.id,
        line: 0,
        column: 0,
      });
    }

    const globalScope = this.createScope('global', builtinScope);

    // Pasada 1: Registrar firmas de todas las funciones declaradas
    const functions: FnDecl[] = [];
    const topStmts: Stmt[] = [];

    for (const item of program.items) {
      if (item.kind === 'FnDecl') {
        functions.push(item);
        this.registerFunctionSignature(item, globalScope);
      } else {
        topStmts.push(item);
      }
    }

    // Pasada 2a: Analizar sentencias de nivel global en orden (para respetar declaración antes de uso)
    this.analyzeStmtList(topStmts, globalScope, true);

    // Pasada 2b: Analizar cuerpos de funciones (con acceso a todas las variables globales y funciones)
    for (const fn of functions) {
      this.analyzeFunctionBody(fn, globalScope);
    }

    const scopeNodes: ScopeNode[] = this.scopes.map((s) => ({
      id: s.id,
      name: s.name,
      parentId: s.parent ? s.parent.id : null,
      depth: s.depth,
      symbols: [...s.orderedSymbols],
    }));

    const allSymbols = scopeNodes.flatMap((s) => s.symbols);

    return {
      decoratedAst: program,
      scopes: scopeNodes,
      symbols: allSymbols,
      errors: this.errors,
      warnings: this.warnings,
      checksLog: this.checksLog,
      globalCount: this.globalSlotCounter,
    };
  }

  private registerFunctionSignature(fn: FnDecl, globalScope: Scope): void {
    if (SYSCALL_MAP.has(fn.name)) {
      this.addError(`No se puede redefinir la syscall nativa '${fn.name}'`, fn.line, fn.column, 'symbol');
      return;
    }

    if (fn.name === '_init' || fn.name === '_update' || fn.name === '_draw') {
      if (fn.params.length !== 0 || !isPrimitiveType(fn.returnType, 'void')) {
        this.addError(
          `El ciclo del hardware '${fn.name}' debe tener 0 parámetros y retorno 'void'`,
          fn.line,
          fn.column,
          'flow',
        );
      }
    }

    if (isArrayType(fn.returnType) && isPrimitiveType(fn.returnType.element, 'void')) {
      this.addError("El tipo de retorno 'void[]' no es válido", fn.line, fn.column, 'type');
    }

    for (const p of fn.params) {
      if (isPrimitiveType(p.typeAnnotation, 'void') || (isArrayType(p.typeAnnotation) && isPrimitiveType(p.typeAnnotation.element, 'void'))) {
        this.addError(`El parámetro '${p.name}' no puede tener tipo 'void'`, p.line, p.column, 'type');
      }
    }

    const ok = globalScope.define({
      name: fn.name,
      category: 'function',
      type: fn.returnType,
      paramTypes: fn.params.map((p) => p.typeAnnotation),
      returnType: fn.returnType,
      scopeId: globalScope.id,
      scopeName: globalScope.name,
      offset: 0,
      line: fn.line,
      column: fn.column,
    });

    if (!ok) {
      this.addError(`Función o símbolo '${fn.name}' ya declarado en el ámbito global`, fn.line, fn.column, 'symbol');
    } else {
      this.logOk(
        'symbol',
        `Función '${fn.name}(${fn.params.map((p) => `${p.name}: ${typeToString(p.typeAnnotation)}`).join(', ')}) -> ${typeToString(fn.returnType)}' registrada`,
        fn.line,
        fn.column,
      );
    }
  }

  private analyzeFunctionBody(fn: FnDecl, globalScope: Scope): void {
    const fnScope = this.createScope(`fn:${fn.name}`, globalScope);
    fn.scopeId = fnScope.id;
    this.currentFn = fn;
    this.currentFnLocalCounter = 0;

    for (const param of fn.params) {
      const slot = this.currentFnLocalCounter++;
      const ok = fnScope.define({
        name: param.name,
        category: 'param',
        type: param.typeAnnotation,
        scopeId: fnScope.id,
        scopeName: fnScope.name,
        offset: slot,
        line: param.line,
        column: param.column,
      });
      if (!ok) {
        this.addError(
          `Parámetro duplicado '${param.name}' en función '${fn.name}'`,
          param.line,
          param.column,
          'symbol',
        );
      }
    }

    const flowTerminates = this.analyzeStmtList(fn.body, fnScope, false);
    fn.localCount = this.currentFnLocalCounter;

    // Verificación de Control de Flujo: rutas de retorno en funciones no-void
    if (!isPrimitiveType(fn.returnType, 'void')) {
      if (!flowTerminates.alwaysReturns) {
        this.addError(
          `La función '${fn.name}' debe retornar un valor de tipo '${typeToString(fn.returnType)}' en todas las rutas de ejecución`,
          fn.line,
          fn.column,
          'flow',
        );
      } else {
        this.logOk(
          'flow',
          `Control de flujo verificado: '${fn.name}' garantiza retorno '${typeToString(fn.returnType)}' en todas sus ramas`,
          fn.line,
          fn.column,
        );
      }
    }

    this.currentFn = null;
  }

  /**
   * Analiza una lista de sentencias y retorna información estática de terminación de flujo:
   * - alwaysReturns: todas las rutas ejecutan `return`.
   * - alwaysTerminates: todas las rutas terminan con `return`, `break` o `continue`.
   */
  private analyzeStmtList(
    stmts: Stmt[],
    scope: Scope,
    isGlobalContext: boolean,
  ): { alwaysReturns: boolean; alwaysTerminates: boolean } {
    let terminated = false;
    let alwaysReturns = false;

    for (const stmt of stmts) {
      if (terminated) {
        stmt.unreachable = true;
        this.addWarning(
          'Código inalcanzable después de sentencia de salto (return/break/continue)',
          stmt.line,
          stmt.column,
          'flow',
        );
        // Analizamos igualmente para decorar el AST, sin alterar el estado de terminación
        this.analyzeStmt(stmt, scope, isGlobalContext);
        continue;
      }

      const res = this.analyzeStmt(stmt, scope, isGlobalContext);
      if (res.alwaysReturns) alwaysReturns = true;
      if (res.alwaysTerminates) terminated = true;
    }

    return { alwaysReturns, alwaysTerminates: terminated };
  }

  private analyzeStmt(
    stmt: Stmt,
    scope: Scope,
    isGlobalContext: boolean,
  ): { alwaysReturns: boolean; alwaysTerminates: boolean } {
    switch (stmt.kind) {
      case 'VarDecl':
        this.analyzeVarDecl(stmt, scope, isGlobalContext);
        return { alwaysReturns: false, alwaysTerminates: false };
      case 'Assign':
        this.analyzeAssign(stmt, scope);
        return { alwaysReturns: false, alwaysTerminates: false };
      case 'ArrayAssign':
        this.analyzeArrayAssign(stmt, scope);
        return { alwaysReturns: false, alwaysTerminates: false };
      case 'CallStmt':
        this.analyzeCall(stmt.call, scope);
        return { alwaysReturns: false, alwaysTerminates: false };
      case 'If':
        return this.analyzeIf(stmt, scope, isGlobalContext);
      case 'While':
        this.analyzeWhile(stmt, scope, isGlobalContext);
        return { alwaysReturns: false, alwaysTerminates: false };
      case 'For':
        this.analyzeFor(stmt, scope, isGlobalContext);
        return { alwaysReturns: false, alwaysTerminates: false };
      case 'Return':
        this.analyzeReturn(stmt, scope);
        return { alwaysReturns: true, alwaysTerminates: true };
      case 'Break':
        if (this.loopDepth === 0) {
          this.addError("Sentencia 'break' fuera de un ciclo while o for", stmt.line, stmt.column, 'label');
        } else {
          this.logOk('label', "Etiqueta 'break' validada dentro de ciclo activo", stmt.line, stmt.column);
        }
        return { alwaysReturns: false, alwaysTerminates: true };
      case 'Continue':
        if (this.loopDepth === 0) {
          this.addError("Sentencia 'continue' fuera de un ciclo while o for", stmt.line, stmt.column, 'label');
        } else {
          this.logOk('label', "Etiqueta 'continue' validada dentro de ciclo activo", stmt.line, stmt.column);
        }
        return { alwaysReturns: false, alwaysTerminates: true };
    }
  }

  private analyzeVarDecl(stmt: VarDeclStmt, scope: Scope, isGlobalContext: boolean): void {
    const initType = this.analyzeExpr(stmt.initializer, scope);

    let finalType: BianType = initType;
    if (stmt.typeAnnotation) {
      if (
        isPrimitiveType(stmt.typeAnnotation, 'void') ||
        (isArrayType(stmt.typeAnnotation) && isPrimitiveType(stmt.typeAnnotation.element, 'void'))
      ) {
        this.addError(
          `La variable '${stmt.name}' no puede declararse con tipo '${typeToString(stmt.typeAnnotation)}'`,
          stmt.line,
          stmt.column,
          'type',
        );
        finalType = ERROR_TYPE;
      } else {
        finalType = stmt.typeAnnotation;
        if (!isAssignableTo(initType, finalType)) {
          this.addError(
            `Tipo incompatible al inicializar '${stmt.name}': se esperaba '${typeToString(finalType)}', se recibió '${typeToString(initType)}'`,
            stmt.line,
            stmt.column,
            'type',
          );
        } else if (isPrimitiveType(initType, 'int') && isPrimitiveType(finalType, 'float')) {
          stmt.initializer.promotedTo = FLOAT_TYPE;
          this.logOk(
            'promotion',
            `Promoción implícita int -> float en inicialización de '${stmt.name}'`,
            stmt.line,
            stmt.column,
          );
        }
      }
    } else {
      if (isPrimitiveType(initType, 'void')) {
        this.addError(
          `No se puede inferir el tipo de '${stmt.name}' desde una expresión 'void'`,
          stmt.line,
          stmt.column,
          'type',
        );
        finalType = ERROR_TYPE;
      } else if (initType.kind !== 'error') {
        this.logOk(
          'type',
          `Tipo inferido para '${stmt.name}': '${typeToString(finalType)}'`,
          stmt.line,
          stmt.column,
        );
      }
    }

    const offset = isGlobalContext ? this.globalSlotCounter++ : this.currentFnLocalCounter++;
    const defined = scope.define({
      name: stmt.name,
      category: 'variable',
      type: finalType,
      scopeId: scope.id,
      scopeName: scope.name,
      offset,
      line: stmt.line,
      column: stmt.column,
    });

    if (!defined) {
      this.addError(
        `Redeclaración de variable '${stmt.name}' en el mismo ámbito '${scope.name}'`,
        stmt.line,
        stmt.column,
        'symbol',
      );
    }

    stmt.resolvedType = finalType;
    stmt.isGlobal = isGlobalContext;
    stmt.slotOffset = offset;
    stmt.scopeId = scope.id;
  }

  private analyzeAssign(stmt: AssignStmt, scope: Scope): void {
    const sym = scope.lookup(stmt.name);
    const valType = this.analyzeExpr(stmt.value, scope);

    if (!sym) {
      this.addError(`Variable '${stmt.name}' no declarada`, stmt.line, stmt.column, 'symbol');
      stmt.targetType = ERROR_TYPE;
      return;
    }

    if (sym.category === 'function' || sym.category === 'syscall') {
      this.addError(`No se puede asignar un valor a la función '${stmt.name}'`, stmt.line, stmt.column, 'symbol');
      stmt.targetType = ERROR_TYPE;
      return;
    }

    if (!isAssignableTo(valType, sym.type)) {
      this.addError(
        `Asignación incompatible para '${stmt.name}': se esperaba '${typeToString(sym.type)}', se recibió '${typeToString(valType)}'`,
        stmt.line,
        stmt.column,
        'type',
      );
    } else if (isPrimitiveType(valType, 'int') && isPrimitiveType(sym.type, 'float')) {
      stmt.value.promotedTo = FLOAT_TYPE;
      this.logOk('promotion', `Promoción implícita int -> float al asignar '${stmt.name}'`, stmt.line, stmt.column);
    }

    stmt.targetType = sym.type;
    stmt.isGlobal = sym.scopeName === 'global';
    stmt.slotOffset = sym.offset;
  }

  private analyzeArrayAssign(stmt: ArrayAssignStmt, scope: Scope): void {
    const sym = scope.lookup(stmt.arrayName);
    const indexType = this.analyzeExpr(stmt.index, scope);
    const valType = this.analyzeExpr(stmt.value, scope);

    if (!sym) {
      this.addError(`Arreglo '${stmt.arrayName}' no declarado`, stmt.line, stmt.column, 'symbol');
      return;
    }

    if (!isArrayType(sym.type)) {
      this.addError(
        `'${stmt.arrayName}' tiene tipo '${typeToString(sym.type)}' y no es indexable`,
        stmt.line,
        stmt.column,
        'type',
      );
      return;
    }

    if (!isPrimitiveType(indexType, 'int') && indexType.kind !== 'error') {
      this.addError(
        `El índice de arreglo debe ser 'int', se recibió '${typeToString(indexType)}'`,
        stmt.index.line,
        stmt.index.column,
        'type',
      );
    }

    const elemType = sym.type.element;
    if (!isAssignableTo(valType, elemType)) {
      this.addError(
        `Tipo incompatible al asignar en '${stmt.arrayName}[]': se esperaba '${typeToString(elemType)}', se recibió '${typeToString(valType)}'`,
        stmt.line,
        stmt.column,
        'type',
      );
    } else if (isPrimitiveType(valType, 'int') && isPrimitiveType(elemType, 'float')) {
      stmt.value.promotedTo = FLOAT_TYPE;
    }

    stmt.elementType = elemType;
    stmt.isGlobal = sym.scopeName === 'global';
    stmt.slotOffset = sym.offset;
  }

  private analyzeIf(
    stmt: IfStmt,
    scope: Scope,
    isGlobalContext: boolean,
  ): { alwaysReturns: boolean; alwaysTerminates: boolean } {
    let allBranchesReturn = stmt.elseBody !== null;
    let allBranchesTerminate = stmt.elseBody !== null;

    for (const branch of stmt.branches) {
      const condType = this.analyzeExpr(branch.condition, scope);
      if (!isPrimitiveType(condType, 'bool') && condType.kind !== 'error') {
        this.addError(
          `La condición de 'if/elif' debe ser de tipo 'bool', se recibió '${typeToString(condType)}'`,
          branch.condition.line,
          branch.condition.column,
          'type',
        );
      }

      const branchScope = this.createScope(`if#${++this.blockCounter}`, scope);
      const res = this.analyzeStmtList(branch.body, branchScope, isGlobalContext);
      if (!res.alwaysReturns) allBranchesReturn = false;
      if (!res.alwaysTerminates) allBranchesTerminate = false;
    }

    if (stmt.elseBody !== null) {
      const elseScope = this.createScope(`else#${++this.blockCounter}`, scope);
      const res = this.analyzeStmtList(stmt.elseBody, elseScope, isGlobalContext);
      if (!res.alwaysReturns) allBranchesReturn = false;
      if (!res.alwaysTerminates) allBranchesTerminate = false;
    }

    return {
      alwaysReturns: allBranchesReturn,
      alwaysTerminates: allBranchesTerminate,
    };
  }

  private analyzeWhile(stmt: WhileStmt, scope: Scope, isGlobalContext: boolean): void {
    const condType = this.analyzeExpr(stmt.condition, scope);
    if (!isPrimitiveType(condType, 'bool') && condType.kind !== 'error') {
      this.addError(
        `La condición de 'while' debe ser de tipo 'bool', se recibió '${typeToString(condType)}'`,
        stmt.condition.line,
        stmt.condition.column,
        'type',
      );
    }

    const loopScope = this.createScope(`while#${++this.blockCounter}`, scope);
    this.loopDepth++;
    this.analyzeStmtList(stmt.body, loopScope, isGlobalContext);
    this.loopDepth--;
  }

  private analyzeFor(stmt: ForStmt, scope: Scope, isGlobalContext: boolean): void {
    const startType = this.analyzeExpr(stmt.start, scope);
    const limitType = this.analyzeExpr(stmt.limit, scope);
    const stepType = stmt.step ? this.analyzeExpr(stmt.step, scope) : INT_TYPE;

    if (stmt.typeAnnotation && !isPrimitiveType(stmt.typeAnnotation, 'int')) {
      this.addError(
        `La variable de control '${stmt.varName}' de 'for' debe ser 'int', se declaró '${typeToString(stmt.typeAnnotation)}'`,
        stmt.line,
        stmt.column,
        'type',
      );
    }

    if (!isPrimitiveType(startType, 'int') && startType.kind !== 'error') {
      this.addError(`El valor inicial de 'for' debe ser 'int', se recibió '${typeToString(startType)}'`, stmt.start.line, stmt.start.column, 'type');
    }
    if (!isPrimitiveType(limitType, 'int') && limitType.kind !== 'error') {
      this.addError(`El límite de 'for' debe ser 'int', se recibió '${typeToString(limitType)}'`, stmt.limit.line, stmt.limit.column, 'type');
    }
    if (stmt.step && !isPrimitiveType(stepType, 'int') && stepType.kind !== 'error') {
      this.addError(`El paso de 'for' debe ser 'int', se recibió '${typeToString(stepType)}'`, stmt.step.line, stmt.step.column, 'type');
    }

    const forScope = this.createScope(`for#${++this.blockCounter}`, scope);
    const offset = isGlobalContext ? this.globalSlotCounter++ : this.currentFnLocalCounter++;
    forScope.define({
      name: stmt.varName,
      category: 'variable',
      type: INT_TYPE,
      scopeId: forScope.id,
      scopeName: forScope.name,
      offset,
      line: stmt.line,
      column: stmt.column,
    });

    stmt.resolvedType = INT_TYPE;
    stmt.isGlobal = isGlobalContext;
    stmt.slotOffset = offset;
    stmt.scopeId = forScope.id;

    this.loopDepth++;
    this.analyzeStmtList(stmt.body, forScope, isGlobalContext);
    this.loopDepth--;
  }

  private analyzeReturn(stmt: ReturnStmt, scope: Scope): void {
    if (!this.currentFn) {
      this.addError("Sentencia 'return' fuera de una función", stmt.line, stmt.column, 'flow');
      if (stmt.value) this.analyzeExpr(stmt.value, scope);
      return;
    }

    const expected = this.currentFn.returnType;
    if (isPrimitiveType(expected, 'void')) {
      if (stmt.value) {
        this.analyzeExpr(stmt.value, scope);
        this.addError(
          `La función '${this.currentFn.name}' es 'void' y no debe retornar un valor`,
          stmt.line,
          stmt.column,
          'flow',
        );
      }
      return;
    }

    if (!stmt.value) {
      this.addError(
        `La función '${this.currentFn.name}' debe retornar un valor de tipo '${typeToString(expected)}'`,
        stmt.line,
        stmt.column,
        'flow',
      );
      return;
    }

    const valType = this.analyzeExpr(stmt.value, scope);
    if (!isAssignableTo(valType, expected)) {
      this.addError(
        `Tipo de retorno incompatible en '${this.currentFn.name}': se esperaba '${typeToString(expected)}', se recibió '${typeToString(valType)}'`,
        stmt.line,
        stmt.column,
        'type',
      );
    } else if (isPrimitiveType(valType, 'int') && isPrimitiveType(expected, 'float')) {
      stmt.value.promotedTo = FLOAT_TYPE;
      this.logOk(
        'promotion',
        `Promoción implícita int -> float en 'return' de '${this.currentFn.name}'`,
        stmt.line,
        stmt.column,
      );
    }
  }

  private analyzeExpr(expr: Expr, scope: Scope): BianType {
    switch (expr.kind) {
      case 'IntLiteral':
        expr.resolvedType = INT_TYPE;
        return INT_TYPE;
      case 'FloatLiteral':
        expr.resolvedType = FLOAT_TYPE;
        return FLOAT_TYPE;
      case 'BoolLiteral':
        expr.resolvedType = BOOL_TYPE;
        return BOOL_TYPE;
      case 'StrLiteral':
        expr.resolvedType = STR_TYPE;
        return STR_TYPE;

      case 'Identifier': {
        const sym = scope.lookup(expr.name);
        if (!sym) {
          this.addError(`Variable o identificador '${expr.name}' no declarado`, expr.line, expr.column, 'symbol');
          expr.resolvedType = ERROR_TYPE;
          return ERROR_TYPE;
        }
        if (sym.category === 'function' || sym.category === 'syscall') {
          this.addError(
            `'${expr.name}' es una función y no puede usarse como variable sin paréntesis`,
            expr.line,
            expr.column,
            'type',
          );
          expr.resolvedType = ERROR_TYPE;
          return ERROR_TYPE;
        }
        expr.resolvedType = sym.type;
        expr.isGlobal = sym.scopeName === 'global';
        expr.slotOffset = sym.offset;
        return sym.type;
      }

      case 'Unary': {
        const opType = this.analyzeExpr(expr.operand, scope);
        if (opType.kind === 'error') {
          expr.resolvedType = ERROR_TYPE;
          return ERROR_TYPE;
        }
        if (expr.operator === '-') {
          if (!isNumericType(opType)) {
            this.addError(
              `El operador unario '-' requiere tipo numérico, se recibió '${typeToString(opType)}'`,
              expr.line,
              expr.column,
              'type',
            );
            expr.resolvedType = ERROR_TYPE;
            return ERROR_TYPE;
          }
          expr.resolvedType = opType;
          return opType;
        }
        if (expr.operator === 'not') {
          if (!isPrimitiveType(opType, 'bool')) {
            this.addError(
              `El operador lógico 'not' requiere 'bool', se recibió '${typeToString(opType)}'`,
              expr.line,
              expr.column,
              'type',
            );
            expr.resolvedType = ERROR_TYPE;
            return ERROR_TYPE;
          }
          expr.resolvedType = BOOL_TYPE;
          return BOOL_TYPE;
        }
        expr.resolvedType = ERROR_TYPE;
        return ERROR_TYPE;
      }

      case 'Binary': {
        const lt = this.analyzeExpr(expr.left, scope);
        const rt = this.analyzeExpr(expr.right, scope);
        if (lt.kind === 'error' || rt.kind === 'error') {
          expr.resolvedType = ERROR_TYPE;
          return ERROR_TYPE;
        }

        const op = expr.operator;
        if (op === '+' && isPrimitiveType(lt, 'str') && isPrimitiveType(rt, 'str')) {
          expr.resolvedType = STR_TYPE;
          return STR_TYPE;
        }

        if (op === '+' || op === '-' || op === '*' || op === '/') {
          if (!isNumericType(lt) || !isNumericType(rt)) {
            this.addError(
              `Operación inválida '${typeToString(lt)} ${op} ${typeToString(rt)}': los operandos deben ser numéricos compatibilizados`,
              expr.line,
              expr.column,
              'type',
            );
            expr.resolvedType = ERROR_TYPE;
            return ERROR_TYPE;
          }
          if (isPrimitiveType(lt, 'float') || isPrimitiveType(rt, 'float')) {
            if (isPrimitiveType(lt, 'int')) {
              expr.left.promotedTo = FLOAT_TYPE;
              this.logOk('promotion', `Promoción implícita int -> float en operando izquierdo de '${op}'`, expr.line, expr.column);
            }
            if (isPrimitiveType(rt, 'int')) {
              expr.right.promotedTo = FLOAT_TYPE;
              this.logOk('promotion', `Promoción implícita int -> float en operando derecho de '${op}'`, expr.line, expr.column);
            }
            expr.resolvedType = FLOAT_TYPE;
            return FLOAT_TYPE;
          }
          expr.resolvedType = INT_TYPE;
          return INT_TYPE;
        }

        if (op === '%') {
          if (!isPrimitiveType(lt, 'int') || !isPrimitiveType(rt, 'int')) {
            this.addError(
              `El operador módulo '%' requiere operandos 'int', se recibió '${typeToString(lt)}' y '${typeToString(rt)}'`,
              expr.line,
              expr.column,
              'type',
            );
            expr.resolvedType = ERROR_TYPE;
            return ERROR_TYPE;
          }
          expr.resolvedType = INT_TYPE;
          return INT_TYPE;
        }

        if (op === '<' || op === '<=' || op === '>' || op === '>=') {
          if (!isNumericType(lt) || !isNumericType(rt)) {
            this.addError(
              `Comparación ordenada '${op}' requiere operandos numéricos, se recibió '${typeToString(lt)}' y '${typeToString(rt)}'`,
              expr.line,
              expr.column,
              'type',
            );
            expr.resolvedType = ERROR_TYPE;
            return ERROR_TYPE;
          }
          if (isPrimitiveType(lt, 'float') || isPrimitiveType(rt, 'float')) {
            if (isPrimitiveType(lt, 'int')) expr.left.promotedTo = FLOAT_TYPE;
            if (isPrimitiveType(rt, 'int')) expr.right.promotedTo = FLOAT_TYPE;
          }
          expr.resolvedType = BOOL_TYPE;
          return BOOL_TYPE;
        }

        if (op === '==' || op === '!=') {
          if (isNumericType(lt) && isNumericType(rt)) {
            if (isPrimitiveType(lt, 'float') || isPrimitiveType(rt, 'float')) {
              if (isPrimitiveType(lt, 'int')) expr.left.promotedTo = FLOAT_TYPE;
              if (isPrimitiveType(rt, 'int')) expr.right.promotedTo = FLOAT_TYPE;
            }
            expr.resolvedType = BOOL_TYPE;
            return BOOL_TYPE;
          }
          if (!typesEqual(lt, rt) || isArrayType(lt) || isPrimitiveType(lt, 'void')) {
            this.addError(
              `No se pueden comparar tipos incompatibles '${typeToString(lt)}' y '${typeToString(rt)}' con '${op}'`,
              expr.line,
              expr.column,
              'type',
            );
            expr.resolvedType = ERROR_TYPE;
            return ERROR_TYPE;
          }
          expr.resolvedType = BOOL_TYPE;
          return BOOL_TYPE;
        }

        if (op === 'and' || op === 'or') {
          if (!isPrimitiveType(lt, 'bool') || !isPrimitiveType(rt, 'bool')) {
            this.addError(
              `El operador lógico '${op}' requiere operandos 'bool', se recibió '${typeToString(lt)}' y '${typeToString(rt)}'`,
              expr.line,
              expr.column,
              'type',
            );
            expr.resolvedType = ERROR_TYPE;
            return ERROR_TYPE;
          }
          expr.resolvedType = BOOL_TYPE;
          return BOOL_TYPE;
        }

        expr.resolvedType = ERROR_TYPE;
        return ERROR_TYPE;
      }

      case 'Call':
        return this.analyzeCall(expr, scope);

      case 'Index': {
        const targetType = this.analyzeExpr(expr.target, scope);
        const indexType = this.analyzeExpr(expr.index, scope);
        if (!isPrimitiveType(indexType, 'int') && indexType.kind !== 'error') {
          this.addError(
            `El índice del arreglo debe ser 'int', se recibió '${typeToString(indexType)}'`,
            expr.index.line,
            expr.index.column,
            'type',
          );
        }
        if (targetType.kind === 'error') {
          expr.resolvedType = ERROR_TYPE;
          return ERROR_TYPE;
        }
        if (!isArrayType(targetType)) {
          this.addError(
            `No se puede indexar un valor de tipo '${typeToString(targetType)}'`,
            expr.line,
            expr.column,
            'type',
          );
          expr.resolvedType = ERROR_TYPE;
          return ERROR_TYPE;
        }
        expr.resolvedType = targetType.element;
        return targetType.element;
      }

      case 'NewArray': {
        const sizeType = this.analyzeExpr(expr.size, scope);
        if (!isPrimitiveType(sizeType, 'int') && sizeType.kind !== 'error') {
          this.addError(
            `El tamaño de un arreglo en 'new' debe ser 'int', se recibió '${typeToString(sizeType)}'`,
            expr.size.line,
            expr.size.column,
            'type',
          );
        }
        if (expr.elementType.kind === 'error') {
          expr.resolvedType = ERROR_TYPE;
          return ERROR_TYPE;
        }
        const arrType = makeArrayType(expr.elementType);
        expr.resolvedType = arrType;
        return arrType;
      }
    }
  }

  private analyzeCall(call: CallExpr, scope: Scope): BianType {
    const argTypes = call.args.map((arg) => this.analyzeExpr(arg, scope));

    const sys = SYSCALL_MAP.get(call.callee);
    if (sys) {
      call.isSyscall = true;
      if (call.args.length !== sys.paramTypes.length) {
        this.addError(
          `Syscall '${sys.name}' espera ${sys.paramTypes.length} argumento(s), recibió ${call.args.length}`,
          call.line,
          call.column,
          'type',
        );
        call.resolvedType = sys.returnType;
        return sys.returnType;
      }

      if (sys.polymorphic === 'abs') {
        const t0 = argTypes[0];
        if (!isNumericType(t0) && t0.kind !== 'error') {
          this.addError(`Syscall 'abs' espera 'int' o 'float', recibió '${typeToString(t0)}'`, call.line, call.column, 'type');
          call.resolvedType = ERROR_TYPE;
          return ERROR_TYPE;
        }
        call.resolvedType = t0;
        return t0;
      }

      if (sys.polymorphic === 'minmax') {
        const t0 = argTypes[0];
        const t1 = argTypes[1];
        if ((!isNumericType(t0) && t0.kind !== 'error') || (!isNumericType(t1) && t1.kind !== 'error')) {
          this.addError(
            `Syscall '${sys.name}' requiere argumentos numéricos, recibió '${typeToString(t0)}' y '${typeToString(t1)}'`,
            call.line,
            call.column,
            'type',
          );
          call.resolvedType = ERROR_TYPE;
          return ERROR_TYPE;
        }
        if (isPrimitiveType(t0, 'float') || isPrimitiveType(t1, 'float')) {
          if (isPrimitiveType(t0, 'int')) call.args[0].promotedTo = FLOAT_TYPE;
          if (isPrimitiveType(t1, 'int')) call.args[1].promotedTo = FLOAT_TYPE;
          call.resolvedType = FLOAT_TYPE;
          return FLOAT_TYPE;
        }
        call.resolvedType = INT_TYPE;
        return INT_TYPE;
      }

      if (sys.polymorphic === 'tostr') {
        const t0 = argTypes[0];
        if (isArrayType(t0) || isPrimitiveType(t0, 'void')) {
          this.addError(`Syscall 'tostr' no acepta tipo '${typeToString(t0)}'`, call.line, call.column, 'type');
        }
        call.resolvedType = STR_TYPE;
        return STR_TYPE;
      }

      if (sys.polymorphic === 'len') {
        const t0 = argTypes[0];
        if (!isArrayType(t0) && !isPrimitiveType(t0, 'str') && t0.kind !== 'error') {
          this.addError(`Syscall 'len' espera arreglo o 'str', recibió '${typeToString(t0)}'`, call.line, call.column, 'type');
        }
        call.resolvedType = INT_TYPE;
        return INT_TYPE;
      }

      for (let i = 0; i < sys.paramTypes.length; i++) {
        const expected = sys.paramTypes[i];
        const actual = argTypes[i];
        if (!isAssignableTo(actual, expected)) {
          this.addError(
            `Argumento ${i + 1} de '${sys.name}' incompatible: se esperaba '${typeToString(expected)}', se recibió '${typeToString(actual)}'`,
            call.args[i].line,
            call.args[i].column,
            'type',
          );
        } else if (isPrimitiveType(actual, 'int') && isPrimitiveType(expected, 'float')) {
          call.args[i].promotedTo = FLOAT_TYPE;
        }
      }

      call.resolvedType = sys.returnType;
      return sys.returnType;
    }

    const sym = scope.lookup(call.callee);
    if (!sym) {
      this.addError(`Función '${call.callee}' no declarada`, call.line, call.column, 'symbol');
      call.resolvedType = ERROR_TYPE;
      return ERROR_TYPE;
    }
    if (sym.category !== 'function') {
      this.addError(`'${call.callee}' no es una función invocable`, call.line, call.column, 'type');
      call.resolvedType = ERROR_TYPE;
      return ERROR_TYPE;
    }

    call.isSyscall = false;
    const paramTypes = sym.paramTypes ?? [];
    if (call.args.length !== paramTypes.length) {
      this.addError(
        `La función '${call.callee}' espera ${paramTypes.length} argumento(s), recibió ${call.args.length}`,
        call.line,
        call.column,
        'type',
      );
    } else {
      for (let i = 0; i < paramTypes.length; i++) {
        const expected = paramTypes[i];
        const actual = argTypes[i];
        if (!isAssignableTo(actual, expected)) {
          this.addError(
            `Argumento ${i + 1} de '${call.callee}' incompatible: se esperaba '${typeToString(expected)}', se recibió '${typeToString(actual)}'`,
            call.args[i].line,
            call.args[i].column,
            'type',
          );
        } else if (isPrimitiveType(actual, 'int') && isPrimitiveType(expected, 'float')) {
          call.args[i].promotedTo = FLOAT_TYPE;
        }
      }
    }

    const ret = sym.returnType ?? VOID_TYPE;
    call.resolvedType = ret;
    return ret;
  }
}
