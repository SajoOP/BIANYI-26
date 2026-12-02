/**
 * Definición de tipos estáticos y nodos del Árbol Sintáctico Abstracto (AST)
 * y del AST Decorado para BianScript.
 */

export type PrimitiveTypeName = 'int' | 'float' | 'bool' | 'str' | 'void';

export type BianType =
  | { kind: 'primitive'; name: PrimitiveTypeName }
  | { kind: 'array'; element: BianType }
  | { kind: 'error' };

export const INT_TYPE: BianType = { kind: 'primitive', name: 'int' };
export const FLOAT_TYPE: BianType = { kind: 'primitive', name: 'float' };
export const BOOL_TYPE: BianType = { kind: 'primitive', name: 'bool' };
export const STR_TYPE: BianType = { kind: 'primitive', name: 'str' };
export const VOID_TYPE: BianType = { kind: 'primitive', name: 'void' };
export const ERROR_TYPE: BianType = { kind: 'error' };

export function makeArrayType(element: BianType): BianType {
  return { kind: 'array', element };
}

export function isPrimitiveType(t: BianType, name?: PrimitiveTypeName): boolean {
  if (t.kind !== 'primitive') return false;
  return name === undefined ? true : t.name === name;
}

export function isNumericType(t: BianType): boolean {
  return t.kind === 'primitive' && (t.name === 'int' || t.name === 'float');
}

export function isArrayType(t: BianType): t is { kind: 'array'; element: BianType } {
  return t.kind === 'array';
}

export function typesEqual(a: BianType, b: BianType): boolean {
  if (a.kind === 'error' || b.kind === 'error') return true;
  if (a.kind !== b.kind) return false;
  if (a.kind === 'primitive' && b.kind === 'primitive') {
    return a.name === b.name;
  }
  if (a.kind === 'array' && b.kind === 'array') {
    return typesEqual(a.element, b.element);
  }
  return false;
}

export function isAssignableTo(source: BianType, target: BianType): boolean {
  if (source.kind === 'error' || target.kind === 'error') return true;
  if (typesEqual(source, target)) return true;
  // Promoción implícita permitida: int -> float
  if (isPrimitiveType(source, 'int') && isPrimitiveType(target, 'float')) {
    return true;
  }
  return false;
}

export function typeToString(t?: BianType): string {
  if (!t) return '?';
  if (t.kind === 'error') return '<error>';
  if (t.kind === 'primitive') return t.name;
  return `${typeToString(t.element)}[]`;
}

export interface SourceLocation {
  line: number;
  column: number;
}

export interface ParamDecl extends SourceLocation {
  name: string;
  typeAnnotation: BianType;
}

export interface FnDecl extends SourceLocation {
  kind: 'FnDecl';
  name: string;
  params: ParamDecl[];
  returnType: BianType;
  body: Stmt[];
  // Decoraciones semánticas
  scopeId?: number;
  localCount?: number;
}

export type TopItem = FnDecl | Stmt;

export interface ProgramNode {
  kind: 'Program';
  items: TopItem[];
}

export type Stmt =
  | VarDeclStmt
  | AssignStmt
  | ArrayAssignStmt
  | CallStmt
  | IfStmt
  | WhileStmt
  | ForStmt
  | ReturnStmt
  | BreakStmt
  | ContinueStmt;

export interface StmtDecorations extends SourceLocation {
  /** Marcado por el analizador de flujo de control si aparece tras return/break/continue. */
  unreachable?: boolean;
}

export interface VarDeclStmt extends StmtDecorations {
  kind: 'VarDecl';
  name: string;
  typeAnnotation?: BianType;
  initializer: Expr;
  // Decoraciones semánticas
  resolvedType?: BianType;
  isGlobal?: boolean;
  slotOffset?: number;
  scopeId?: number;
}

export interface AssignStmt extends StmtDecorations {
  kind: 'Assign';
  name: string;
  value: Expr;
  // Decoraciones semánticas
  targetType?: BianType;
  isGlobal?: boolean;
  slotOffset?: number;
}

export interface ArrayAssignStmt extends StmtDecorations {
  kind: 'ArrayAssign';
  arrayName: string;
  index: Expr;
  value: Expr;
  // Decoraciones semánticas
  elementType?: BianType;
  isGlobal?: boolean;
  slotOffset?: number;
}

export interface CallStmt extends StmtDecorations {
  kind: 'CallStmt';
  call: CallExpr;
}

export interface IfBranch extends SourceLocation {
  condition: Expr;
  body: Stmt[];
}

export interface IfStmt extends StmtDecorations {
  kind: 'If';
  branches: IfBranch[];
  elseBody: Stmt[] | null;
}

export interface WhileStmt extends StmtDecorations {
  kind: 'While';
  condition: Expr;
  body: Stmt[];
}

export interface ForStmt extends StmtDecorations {
  kind: 'For';
  varName: string;
  typeAnnotation?: BianType;
  start: Expr;
  limit: Expr;
  step?: Expr;
  body: Stmt[];
  // Decoraciones semánticas
  resolvedType?: BianType;
  isGlobal?: boolean;
  slotOffset?: number;
  scopeId?: number;
}

export interface ReturnStmt extends StmtDecorations {
  kind: 'Return';
  value?: Expr;
}

export interface BreakStmt extends StmtDecorations {
  kind: 'Break';
}

export interface ContinueStmt extends StmtDecorations {
  kind: 'Continue';
}

export type BinaryOp =
  | '+'
  | '-'
  | '*'
  | '/'
  | '%'
  | '=='
  | '!='
  | '<'
  | '<='
  | '>'
  | '>='
  | 'and'
  | 'or';

export type UnaryOp = '-' | 'not';

export interface ExprDecorations extends SourceLocation {
  resolvedType?: BianType;
  /** Presente si la expresión int se promueve implícitamente a float en este contexto. */
  promotedTo?: BianType;
}

export type Expr =
  | IntLiteralExpr
  | FloatLiteralExpr
  | BoolLiteralExpr
  | StrLiteralExpr
  | IdentifierExpr
  | UnaryExpr
  | BinaryExpr
  | CallExpr
  | IndexExpr
  | NewArrayExpr;

export interface IntLiteralExpr extends ExprDecorations {
  kind: 'IntLiteral';
  value: number;
}

export interface FloatLiteralExpr extends ExprDecorations {
  kind: 'FloatLiteral';
  value: number;
}

export interface BoolLiteralExpr extends ExprDecorations {
  kind: 'BoolLiteral';
  value: boolean;
}

export interface StrLiteralExpr extends ExprDecorations {
  kind: 'StrLiteral';
  value: string;
}

export interface IdentifierExpr extends ExprDecorations {
  kind: 'Identifier';
  name: string;
  // Decoraciones semánticas
  isGlobal?: boolean;
  slotOffset?: number;
}

export interface UnaryExpr extends ExprDecorations {
  kind: 'Unary';
  operator: UnaryOp;
  operand: Expr;
}

export interface BinaryExpr extends ExprDecorations {
  kind: 'Binary';
  operator: BinaryOp;
  left: Expr;
  right: Expr;
}

export interface CallExpr extends ExprDecorations {
  kind: 'Call';
  callee: string;
  args: Expr[];
  // Decoraciones semánticas
  isSyscall?: boolean;
}

export interface IndexExpr extends ExprDecorations {
  kind: 'Index';
  target: Expr;
  index: Expr;
}

export interface NewArrayExpr extends ExprDecorations {
  kind: 'NewArray';
  elementType: BianType;
  size: Expr;
}
