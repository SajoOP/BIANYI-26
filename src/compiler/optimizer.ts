/**
 * Fase 5 (Extensión 1): Pipeline de Optimización sobre AST, TAC y CFG.
 *
 * Implementa:
 * 1. Constant Folding (plegado de constantes en expresiones y TAC).
 * 2. Constant Propagation (análisis de flujo de datos sobre el CFG con retículo UNDEF / CONST / NAC).
 * 3. Algebraic Simplification (identidades neutras y absorbentes: x+0, x*1, x*0, x-0, x/1, x-x).
 * 4. Dead Code Elimination (eliminación de saltos muertos, asignaciones sin uso y bloques básicos inalcanzables).
 */

import {
  BianType,
  BOOL_TYPE,
  Expr,
  FLOAT_TYPE,
  INT_TYPE,
  isPrimitiveType,
  ProgramNode,
  Stmt,
  STR_TYPE,
  typesEqual,
} from './ast.ts';
import {
  BasicBlock,
  buildCFG,
  formatOperand,
  formatTACInstruction,
  IRFunction,
  IROperand,
  IRProgram,
  summarizeIRProgram,
  TACInstruction,
} from './ir.ts';

export interface OptimizationLogEntry {
  functionName: string;
  pass: 'ConstantFolding' | 'ConstantPropagation' | 'AlgebraicSimplification' | 'BranchSimplification' | 'DeadBlockElimination' | 'DeadStoreElimination';
  detail: string;
  line: number;
}

export interface OptimizationMetrics {
  tacBefore: number;
  tacAfter: number;
  tacEliminated: number;
  blocksBefore: number;
  blocksAfter: number;
  deadBlocksRemoved: number;
  constantFolds: number;
  constantPropagations: number;
  algebraicSimplifications: number;
  deadInstructionsRemoved: number;
  astOptimizations: number;
}

export interface OptimizationResult {
  optimizedIR: IRProgram;
  metrics: OptimizationMetrics;
  eliminatedBlockIdsByFunction: Record<string, string[]>;
  log: OptimizationLogEntry[];
}

// ==================== Optimización auxiliar sobre AST ====================

export function optimizeAST(program: ProgramNode): { ast: ProgramNode; optimizationsApplied: number } {
  const cloned = structuredClone(program) as ProgramNode;
  let count = 0;

  const foldExpr = (expr: Expr): Expr => {
    switch (expr.kind) {
      case 'Unary': {
        expr.operand = foldExpr(expr.operand);
        if (expr.operator === '-' && expr.operand.kind === 'IntLiteral') {
          count++;
          return {
            kind: 'IntLiteral',
            value: -expr.operand.value,
            line: expr.line,
            column: expr.column,
            resolvedType: expr.resolvedType,
            promotedTo: expr.promotedTo,
          };
        }
        if (expr.operator === '-' && expr.operand.kind === 'FloatLiteral') {
          count++;
          return {
            kind: 'FloatLiteral',
            value: -expr.operand.value,
            line: expr.line,
            column: expr.column,
            resolvedType: expr.resolvedType,
            promotedTo: expr.promotedTo,
          };
        }
        if (expr.operator === 'not' && expr.operand.kind === 'BoolLiteral') {
          count++;
          return {
            kind: 'BoolLiteral',
            value: !expr.operand.value,
            line: expr.line,
            column: expr.column,
            resolvedType: expr.resolvedType,
          };
        }
        return expr;
      }
      case 'Binary': {
        expr.left = foldExpr(expr.left);
        expr.right = foldExpr(expr.right);
        const l = expr.left;
        const r = expr.right;

        if ((l.kind === 'IntLiteral' || l.kind === 'FloatLiteral') && (r.kind === 'IntLiteral' || r.kind === 'FloatLiteral')) {
          const isFloat = l.kind === 'FloatLiteral' || r.kind === 'FloatLiteral';
          const lv = l.value;
          const rv = r.value;
          const op = expr.operator;
          if (op === '+' || op === '-' || op === '*' || (op === '/' && rv !== 0) || (op === '%' && !isFloat && rv !== 0)) {
            let val = 0;
            if (op === '+') val = lv + rv;
            else if (op === '-') val = lv - rv;
            else if (op === '*') val = lv * rv;
            else if (op === '/') val = isFloat ? lv / rv : Math.trunc(lv / rv);
            else val = lv % rv;
            count++;
            return isFloat
              ? { kind: 'FloatLiteral', value: val, line: expr.line, column: expr.column, resolvedType: expr.resolvedType }
              : { kind: 'IntLiteral', value: val, line: expr.line, column: expr.column, resolvedType: expr.resolvedType, promotedTo: expr.promotedTo };
          }
          if (op === '<' || op === '<=' || op === '>' || op === '>=' || op === '==' || op === '!=') {
            let b = false;
            if (op === '<') b = lv < rv;
            else if (op === '<=') b = lv <= rv;
            else if (op === '>') b = lv > rv;
            else if (op === '>=') b = lv >= rv;
            else if (op === '==') b = lv === rv;
            else b = lv !== rv;
            count++;
            return { kind: 'BoolLiteral', value: b, line: expr.line, column: expr.column, resolvedType: BOOL_TYPE };
          }
        }

        // Simplificación algebraica básica en AST
        if (expr.operator === '+' && r.kind === 'IntLiteral' && r.value === 0) {
          count++;
          return l;
        }
        if (expr.operator === '+' && l.kind === 'IntLiteral' && l.value === 0) {
          count++;
          return r;
        }
        if (expr.operator === '*' && r.kind === 'IntLiteral' && r.value === 1) {
          count++;
          return l;
        }
        if (expr.operator === '*' && l.kind === 'IntLiteral' && l.value === 1) {
          count++;
          return r;
        }
        return expr;
      }
      case 'Call':
        expr.args = expr.args.map(foldExpr);
        return expr;
      case 'Index':
        expr.target = foldExpr(expr.target);
        expr.index = foldExpr(expr.index);
        return expr;
      case 'NewArray':
        expr.size = foldExpr(expr.size);
        return expr;
      default:
        return expr;
    }
  };

  const optStmts = (stmts: Stmt[]): Stmt[] => {
    const out: Stmt[] = [];
    for (const stmt of stmts) {
      if (stmt.unreachable) {
        count++;
        continue;
      }
      switch (stmt.kind) {
        case 'VarDecl':
          stmt.initializer = foldExpr(stmt.initializer);
          out.push(stmt);
          break;
        case 'Assign':
          stmt.value = foldExpr(stmt.value);
          out.push(stmt);
          break;
        case 'ArrayAssign':
          stmt.index = foldExpr(stmt.index);
          stmt.value = foldExpr(stmt.value);
          out.push(stmt);
          break;
        case 'CallStmt':
          stmt.call = foldExpr(stmt.call) as typeof stmt.call;
          out.push(stmt);
          break;
        case 'If':
          for (const br of stmt.branches) {
            br.condition = foldExpr(br.condition);
            br.body = optStmts(br.body);
          }
          if (stmt.elseBody) stmt.elseBody = optStmts(stmt.elseBody);
          out.push(stmt);
          break;
        case 'While':
          stmt.condition = foldExpr(stmt.condition);
          stmt.body = optStmts(stmt.body);
          out.push(stmt);
          break;
        case 'For':
          stmt.start = foldExpr(stmt.start);
          stmt.limit = foldExpr(stmt.limit);
          if (stmt.step) stmt.step = foldExpr(stmt.step);
          stmt.body = optStmts(stmt.body);
          out.push(stmt);
          break;
        case 'Return':
          if (stmt.value) stmt.value = foldExpr(stmt.value);
          out.push(stmt);
          break;
        default:
          out.push(stmt);
      }
    }
    return out;
  };

  cloned.items = cloned.items.map((item) => {
    if (item.kind === 'FnDecl') {
      item.body = optStmts(item.body);
      return item;
    }
    return item;
  });

  // Optimizar sentencias top-level
  const finalItems: typeof cloned.items = [];
  for (const item of cloned.items) {
    if (item.kind === 'FnDecl') {
      finalItems.push(item);
    } else {
      const res = optStmts([item]);
      finalItems.push(...res);
    }
  }
  cloned.items = finalItems;

  return { ast: cloned, optimizationsApplied: count };
}

// ==================== Retículo de Propagación de Constantes ====================

type LatticeVal =
  | { kind: 'UNDEF' }
  | { kind: 'CONST'; value: number | boolean | string; type: BianType }
  | { kind: 'NAC' };

const UNDEF: LatticeVal = { kind: 'UNDEF' };
const NAC: LatticeVal = { kind: 'NAC' };

function operandKey(op: IROperand): string | null {
  if (op.kind === 'temp') return `T:${op.slot}`;
  if (op.kind === 'var') return op.isGlobal ? `G:${op.slot}` : `L:${op.slot}`;
  return null;
}

function cloneLatticeMap(map: Map<string, LatticeVal>): Map<string, LatticeVal> {
  return new Map(map);
}

function meetLattice(a: LatticeVal, b: LatticeVal): LatticeVal {
  if (a.kind === 'UNDEF') return b;
  if (b.kind === 'UNDEF') return a;
  if (a.kind === 'NAC' || b.kind === 'NAC') return NAC;
  if (a.value === b.value && typesEqual(a.type, b.type)) {
    return a;
  }
  return NAC;
}

function meetMaps(maps: Array<Map<string, LatticeVal>>): Map<string, LatticeVal> {
  if (maps.length === 0) return new Map();
  const result = cloneLatticeMap(maps[0]);
  for (let i = 1; i < maps.length; i++) {
    const m = maps[i];
    const allKeys = new Set([...result.keys(), ...m.keys()]);
    for (const k of allKeys) {
      const va = result.get(k) ?? UNDEF;
      const vb = m.get(k) ?? UNDEF;
      result.set(k, meetLattice(va, vb));
    }
  }
  return result;
}

function mapsEqual(a: Map<string, LatticeVal>, b: Map<string, LatticeVal>): boolean {
  if (a.size !== b.size) return false;
  for (const [k, va] of a.entries()) {
    const vb = b.get(k);
    if (!vb || va.kind !== vb.kind) return false;
    if (va.kind === 'CONST' && vb.kind === 'CONST') {
      if (va.value !== vb.value || !typesEqual(va.type, vb.type)) return false;
    }
  }
  return true;
}

function readLattice(op: IROperand, state: Map<string, LatticeVal>): LatticeVal {
  if (op.kind === 'const') {
    return { kind: 'CONST', value: op.value, type: op.type };
  }
  const key = operandKey(op);
  if (!key) return NAC;
  return state.get(key) ?? (op.kind === 'var' && op.isGlobal ? NAC : UNDEF);
}

function evalUnaryConst(
  opName: '-' | 'not' | 'i2f',
  val: number | boolean | string,
  destType: BianType,
): LatticeVal {
  if (opName === 'i2f' && typeof val === 'number') {
    return { kind: 'CONST', value: val, type: FLOAT_TYPE };
  }
  if (opName === '-' && typeof val === 'number') {
    return { kind: 'CONST', value: -val, type: destType };
  }
  if (opName === 'not' && typeof val === 'boolean') {
    return { kind: 'CONST', value: !val, type: BOOL_TYPE };
  }
  return NAC;
}

function evalBinaryConst(
  opName: string,
  lv: number | boolean | string,
  rv: number | boolean | string,
  destType: BianType,
): LatticeVal {
  if (opName === 'concat' && typeof lv === 'string' && typeof rv === 'string') {
    return { kind: 'CONST', value: lv + rv, type: STR_TYPE };
  }
  if (typeof lv === 'number' && typeof rv === 'number') {
    const isFloat = isPrimitiveType(destType, 'float');
    switch (opName) {
      case '+':
        return { kind: 'CONST', value: lv + rv, type: destType };
      case '-':
        return { kind: 'CONST', value: lv - rv, type: destType };
      case '*':
        return { kind: 'CONST', value: lv * rv, type: destType };
      case '/':
        if (rv === 0) return NAC;
        return { kind: 'CONST', value: isFloat ? lv / rv : Math.trunc(lv / rv), type: destType };
      case '%':
        if (rv === 0) return NAC;
        return { kind: 'CONST', value: lv % rv, type: INT_TYPE };
      case '==':
        return { kind: 'CONST', value: lv === rv, type: BOOL_TYPE };
      case '!=':
        return { kind: 'CONST', value: lv !== rv, type: BOOL_TYPE };
      case '<':
        return { kind: 'CONST', value: lv < rv, type: BOOL_TYPE };
      case '<=':
        return { kind: 'CONST', value: lv <= rv, type: BOOL_TYPE };
      case '>':
        return { kind: 'CONST', value: lv > rv, type: BOOL_TYPE };
      case '>=':
        return { kind: 'CONST', value: lv >= rv, type: BOOL_TYPE };
    }
  }
  if (typeof lv === 'boolean' && typeof rv === 'boolean') {
    if (opName === '==') return { kind: 'CONST', value: lv === rv, type: BOOL_TYPE };
    if (opName === '!=') return { kind: 'CONST', value: lv !== rv, type: BOOL_TYPE };
    if (opName === 'and') return { kind: 'CONST', value: lv && rv, type: BOOL_TYPE };
    if (opName === 'or') return { kind: 'CONST', value: lv || rv, type: BOOL_TYPE };
  }
  if (typeof lv === 'string' && typeof rv === 'string') {
    if (opName === '==') return { kind: 'CONST', value: lv === rv, type: BOOL_TYPE };
    if (opName === '!=') return { kind: 'CONST', value: lv !== rv, type: BOOL_TYPE };
  }
  return NAC;
}

function stepTransfer(instr: TACInstruction, state: Map<string, LatticeVal>): void {
  switch (instr.op) {
    case 'CONST': {
      const k = operandKey(instr.dest);
      if (k) state.set(k, { kind: 'CONST', value: instr.value, type: instr.type });
      break;
    }
    case 'COPY': {
      const k = operandKey(instr.dest);
      if (k) {
        const v = readLattice(instr.src, state);
        state.set(k, v.kind === 'UNDEF' ? NAC : v);
      }
      break;
    }
    case 'UNARY': {
      const k = operandKey(instr.dest);
      if (k) {
        const sv = readLattice(instr.src, state);
        if (sv.kind === 'CONST') {
          state.set(k, evalUnaryConst(instr.opName, sv.value, instr.type));
        } else {
          state.set(k, NAC);
        }
      }
      break;
    }
    case 'BINOP': {
      const k = operandKey(instr.dest);
      if (k) {
        const lv = readLattice(instr.left, state);
        const rv = readLattice(instr.right, state);
        if (lv.kind === 'CONST' && rv.kind === 'CONST') {
          state.set(k, evalBinaryConst(instr.opName, lv.value, rv.value, instr.type));
        } else {
          state.set(k, NAC);
        }
      }
      break;
    }
    case 'ARRAY_NEW':
    case 'ARRAY_GET': {
      const k = operandKey(instr.dest);
      if (k) state.set(k, NAC);
      break;
    }
    case 'CALL': {
      if (instr.dest) {
        const k = operandKey(instr.dest);
        if (k) state.set(k, NAC);
      }
      // Las llamadas pueden mutar variables globales
      for (const k of state.keys()) {
        if (k.startsWith('G:')) state.set(k, NAC);
      }
      break;
    }
    case 'SYSCALL': {
      if (instr.dest) {
        const k = operandKey(instr.dest);
        if (k) state.set(k, NAC);
      }
      break;
    }
  }
}

function sameOperand(a: IROperand, b: IROperand): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'const' && b.kind === 'const') {
    return a.value === b.value && typesEqual(a.type, b.type);
  }
  if (a.kind === 'temp' && b.kind === 'temp') return a.slot === b.slot;
  if (a.kind === 'var' && b.kind === 'var') return a.slot === b.slot && a.isGlobal === b.isGlobal;
  return false;
}

function isZeroConst(op: IROperand): boolean {
  return op.kind === 'const' && typeof op.value === 'number' && op.value === 0;
}

function isOneConst(op: IROperand): boolean {
  return op.kind === 'const' && typeof op.value === 'number' && op.value === 1;
}

// ==================== Pipeline Principal de Optimización IR/CFG ====================

export function optimizeIR(ir: IRProgram, astOptimizations = 0): OptimizationResult {
  const log: OptimizationLogEntry[] = [];
  const eliminatedBlockIdsByFunction: Record<string, string[]> = {};

  let constantFolds = 0;
  let constantPropagations = 0;
  let algebraicSimplifications = 0;
  let deadInstructionsRemoved = 0;
  let deadBlocksRemoved = 0;

  const optimizedFunctions: IRFunction[] = ir.functions.map((fn) => {
    let instrs = fn.instructions.map((ins) => ({ ...ins })) as TACInstruction[];
    const eliminatedInFn: string[] = [];

    for (let iter = 0; iter < 10; iter++) {
      let changed = false;
      const cfg = buildCFG(instrs);

      // 1. Eliminación inicial de bloques básicos inalcanzables en este punto
      if (cfg.unreachableBlockIds.length > 0) {
        const deadSet = new Set(cfg.unreachableBlockIds);
        for (const blk of cfg.blocks) {
          if (deadSet.has(blk.id)) {
            deadBlocksRemoved++;
            eliminatedInFn.push(`${blk.id} (iter ${iter + 1})`);
            deadInstructionsRemoved += blk.instructions.length;
            log.push({
              functionName: fn.name,
              pass: 'DeadBlockElimination',
              detail: `Bloque básico ${blk.id} inalcanzable eliminado (${blk.instructions.length} instr.)`,
              line: blk.instructions[0]?.line ?? 0,
            });
          }
        }
        instrs = cfg.blocks.filter((b) => b.reachable).flatMap((b) => b.instructions);
        changed = true;
        // Reconstruir CFG tras eliminar bloques muertos
      }

      const activeCfg = buildCFG(instrs);
      const blockById = new Map<string, BasicBlock>(activeCfg.blocks.map((b) => [b.id, b]));

      // 2. Análisis de Flujo de Datos para Propagación de Constantes
      const inStates = new Map<string, Map<string, LatticeVal>>();
      const outStates = new Map<string, Map<string, LatticeVal>>();

      for (const blk of activeCfg.blocks) {
        const init = new Map<string, LatticeVal>();
        if (blk.id === activeCfg.entryBlockId) {
          for (let slot = 0; slot < ir.globalCount; slot++) {
            init.set(`G:${slot}`, NAC);
          }
          for (const p of fn.params) {
            init.set(`L:${p.slot}`, NAC);
          }
        }
        inStates.set(blk.id, init);
        outStates.set(blk.id, new Map());
      }

      let dfChanged = true;
      let dfGuard = 0;
      while (dfChanged && dfGuard < 50) {
        dfChanged = false;
        dfGuard++;
        for (const blk of activeCfg.blocks) {
          if (!blk.reachable) continue;
          let inMap: Map<string, LatticeVal>;
          if (blk.id === activeCfg.entryBlockId) {
            inMap = cloneLatticeMap(inStates.get(blk.id)!);
          } else {
            const predOuts = blk.predecessors
              .filter((pid) => blockById.get(pid)?.reachable)
              .map((pid) => outStates.get(pid)!);
            inMap = meetMaps(predOuts);
          }
          inStates.set(blk.id, inMap);
          const outMap = cloneLatticeMap(inMap);
          for (const ins of blk.instructions) {
            stepTransfer(ins, outMap);
          }
          if (!mapsEqual(outMap, outStates.get(blk.id)!)) {
            outStates.set(blk.id, outMap);
            dfChanged = true;
          }
        }
      }

      // 3. Aplicar Propagación de Constantes, Constant Folding, Simplificación Algebraica y Saltos
      const nextInstrs: TACInstruction[] = [];
      for (const blk of activeCfg.blocks) {
        if (!blk.reachable) continue;
        const state = cloneLatticeMap(inStates.get(blk.id)!);

        const resolveOp = (op: IROperand, line: number): IROperand => {
          if (op.kind === 'const') return op;
          const v = readLattice(op, state);
          if (v.kind === 'CONST') {
            constantPropagations++;
            changed = true;
            log.push({
              functionName: fn.name,
              pass: 'ConstantPropagation',
              detail: `${formatOperand(op)} -> ${String(v.value)}`,
              line,
            });
            return { kind: 'const', value: v.value, type: v.type };
          }
          return op;
        };

        for (const rawInstr of blk.instructions) {
          const instr = { ...rawInstr };

          if (instr.op === 'COPY') {
            instr.src = resolveOp(instr.src, instr.line);
            if (sameOperand(instr.dest, instr.src)) {
              deadInstructionsRemoved++;
              changed = true;
              continue;
            }
            if (instr.src.kind === 'const') {
              const folded: TACInstruction = {
                id: instr.id,
                op: 'CONST',
                dest: instr.dest,
                value: instr.src.value,
                type: instr.src.type,
                line: instr.line,
              };
              stepTransfer(folded, state);
              nextInstrs.push(folded);
              continue;
            }
          } else if (instr.op === 'UNARY') {
            instr.src = resolveOp(instr.src, instr.line);
            if (instr.src.kind === 'const') {
              const foldedVal = evalUnaryConst(instr.opName, instr.src.value, instr.type);
              if (foldedVal.kind === 'CONST') {
                constantFolds++;
                changed = true;
                log.push({
                  functionName: fn.name,
                  pass: 'ConstantFolding',
                  detail: `${formatTACInstruction(instr)} => ${formatOperand(instr.dest)} = ${String(foldedVal.value)}`,
                  line: instr.line,
                });
                const foldedInstr: TACInstruction = {
                  id: instr.id,
                  op: 'CONST',
                  dest: instr.dest,
                  value: foldedVal.value,
                  type: foldedVal.type,
                  line: instr.line,
                };
                stepTransfer(foldedInstr, state);
                nextInstrs.push(foldedInstr);
                continue;
              }
            }
          } else if (instr.op === 'BINOP') {
            instr.left = resolveOp(instr.left, instr.line);
            instr.right = resolveOp(instr.right, instr.line);

            // Constant Folding
            if (instr.left.kind === 'const' && instr.right.kind === 'const') {
              const foldedVal = evalBinaryConst(instr.opName, instr.left.value, instr.right.value, instr.type);
              if (foldedVal.kind === 'CONST') {
                constantFolds++;
                changed = true;
                log.push({
                  functionName: fn.name,
                  pass: 'ConstantFolding',
                  detail: `${formatTACInstruction(instr)} => ${formatOperand(instr.dest)} = ${String(foldedVal.value)}`,
                  line: instr.line,
                });
                const foldedInstr: TACInstruction = {
                  id: instr.id,
                  op: 'CONST',
                  dest: instr.dest,
                  value: foldedVal.value,
                  type: foldedVal.type,
                  line: instr.line,
                };
                stepTransfer(foldedInstr, state);
                nextInstrs.push(foldedInstr);
                continue;
              }
            }

            // Algebraic Simplification
            const simp = simplifyBinaryTAC(instr);
            if (simp) {
              algebraicSimplifications++;
              changed = true;
              log.push({
                functionName: fn.name,
                pass: 'AlgebraicSimplification',
                detail: `${formatTACInstruction(instr)} => ${formatTACInstruction(simp)}`,
                line: instr.line,
              });
              stepTransfer(simp, state);
              nextInstrs.push(simp);
              continue;
            }
          } else if (instr.op === 'JUMP_IF_FALSE') {
            instr.cond = resolveOp(instr.cond, instr.line);
            if (instr.cond.kind === 'const' && typeof instr.cond.value === 'boolean') {
              changed = true;
              if (instr.cond.value === true) {
                deadInstructionsRemoved++;
                log.push({
                  functionName: fn.name,
                  pass: 'BranchSimplification',
                  detail: `Salto condicional 'if_false true goto ${instr.label}' eliminado`,
                  line: instr.line,
                });
                continue;
              } else {
                log.push({
                  functionName: fn.name,
                  pass: 'BranchSimplification',
                  detail: `Salto condicional 'if_false false goto ${instr.label}' simplificado a 'goto ${instr.label}'`,
                  line: instr.line,
                });
                const jmp: TACInstruction = {
                  id: instr.id,
                  op: 'JUMP',
                  label: instr.label,
                  line: instr.line,
                };
                nextInstrs.push(jmp);
                continue;
              }
            }
          } else if (instr.op === 'JUMP_IF_TRUE') {
            instr.cond = resolveOp(instr.cond, instr.line);
            if (instr.cond.kind === 'const' && typeof instr.cond.value === 'boolean') {
              changed = true;
              if (instr.cond.value === false) {
                deadInstructionsRemoved++;
                log.push({
                  functionName: fn.name,
                  pass: 'BranchSimplification',
                  detail: `Salto condicional 'if_true false goto ${instr.label}' eliminado`,
                  line: instr.line,
                });
                continue;
              } else {
                log.push({
                  functionName: fn.name,
                  pass: 'BranchSimplification',
                  detail: `Salto condicional 'if_true true goto ${instr.label}' simplificado a 'goto ${instr.label}'`,
                  line: instr.line,
                });
                const jmp: TACInstruction = {
                  id: instr.id,
                  op: 'JUMP',
                  label: instr.label,
                  line: instr.line,
                };
                nextInstrs.push(jmp);
                continue;
              }
            }
          } else if (instr.op === 'PARAM') {
            instr.src = resolveOp(instr.src, instr.line);
          } else if (instr.op === 'RETURN' && instr.src) {
            instr.src = resolveOp(instr.src, instr.line);
          } else if (instr.op === 'ARRAY_NEW') {
            instr.size = resolveOp(instr.size, instr.line);
          } else if (instr.op === 'ARRAY_GET') {
            instr.index = resolveOp(instr.index, instr.line);
          } else if (instr.op === 'ARRAY_SET') {
            instr.index = resolveOp(instr.index, instr.line);
            instr.value = resolveOp(instr.value, instr.line);
          }

          stepTransfer(instr, state);
          nextInstrs.push(instr);
        }
      }

      // 4. Eliminación de saltos redundantes a la etiqueta inmediatamente siguiente y etiquetas huérfanas
      const usedLabels = new Set<string>();
      for (let i = 0; i < nextInstrs.length; i++) {
        const cur = nextInstrs[i];
        const nxt = i + 1 < nextInstrs.length ? nextInstrs[i + 1] : undefined;
        if (cur.op === 'JUMP' && nxt && nxt.op === 'LABEL' && cur.label === nxt.label) {
          // Saltar al renglón inmediatamente siguiente es redundante
          continue;
        }
        if (cur.op === 'JUMP' || cur.op === 'JUMP_IF_FALSE' || cur.op === 'JUMP_IF_TRUE') {
          usedLabels.add(cur.label);
        }
      }

      const cleanedJumpInstrs: TACInstruction[] = [];
      for (let i = 0; i < nextInstrs.length; i++) {
        const cur = nextInstrs[i];
        const nxt = i + 1 < nextInstrs.length ? nextInstrs[i + 1] : undefined;
        if (cur.op === 'JUMP' && nxt && nxt.op === 'LABEL' && cur.label === nxt.label) {
          deadInstructionsRemoved++;
          changed = true;
          continue;
        }
        if (cur.op === 'LABEL' && !usedLabels.has(cur.label)) {
          deadInstructionsRemoved++;
          changed = true;
          continue;
        }
        cleanedJumpInstrs.push(cur);
      }

      // 5. Dead Store Elimination para temporales y variables locales puras sin lecturas
      const readKeys = new Set<string>();
      const addRead = (op?: IROperand) => {
        if (!op) return;
        const k = operandKey(op);
        if (k) readKeys.add(k);
      };
      for (const ins of cleanedJumpInstrs) {
        switch (ins.op) {
          case 'COPY':
            addRead(ins.src);
            break;
          case 'UNARY':
            addRead(ins.src);
            break;
          case 'BINOP':
            addRead(ins.left);
            addRead(ins.right);
            break;
          case 'ARRAY_NEW':
            addRead(ins.size);
            break;
          case 'ARRAY_GET':
            addRead(ins.array);
            addRead(ins.index);
            break;
          case 'ARRAY_SET':
            addRead(ins.array);
            addRead(ins.index);
            addRead(ins.value);
            break;
          case 'JUMP_IF_FALSE':
          case 'JUMP_IF_TRUE':
            addRead(ins.cond);
            break;
          case 'PARAM':
            addRead(ins.src);
            break;
          case 'RETURN':
            addRead(ins.src);
            break;
        }
      }

      const afterDceInstrs: TACInstruction[] = [];
      for (const ins of cleanedJumpInstrs) {
        const isPureLocalWrite =
          ins.op === 'CONST' ||
          ins.op === 'COPY' ||
          ins.op === 'UNARY' ||
          (ins.op === 'BINOP' && ins.opName !== '/' && ins.opName !== '%');
        if (isPureLocalWrite) {
          const dest = ins.dest;
          const k = operandKey(dest);
          const isLocalOrTemp = dest.kind === 'temp' || (dest.kind === 'var' && !dest.isGlobal);
          if (isLocalOrTemp && k && !readKeys.has(k)) {
            deadInstructionsRemoved++;
            changed = true;
            log.push({
              functionName: fn.name,
              pass: 'DeadStoreElimination',
              detail: `Instrucción muerta sin lecturas eliminada: ${formatTACInstruction(ins)}`,
              line: ins.line,
            });
            continue;
          }
        }
        afterDceInstrs.push(ins);
      }

      instrs = afterDceInstrs;
      if (!changed) break;
    }

    // Asegurar limpieza final de bloques inalcanzables tras la última iteración
    const finalCheckCfg = buildCFG(instrs);
    if (finalCheckCfg.unreachableBlockIds.length > 0) {
      const deadSet = new Set(finalCheckCfg.unreachableBlockIds);
      for (const blk of finalCheckCfg.blocks) {
        if (deadSet.has(blk.id)) {
          deadBlocksRemoved++;
          eliminatedInFn.push(blk.id);
          deadInstructionsRemoved += blk.instructions.length;
        }
      }
      instrs = finalCheckCfg.blocks.filter((b) => b.reachable).flatMap((b) => b.instructions);
    }

    eliminatedBlockIdsByFunction[fn.name] = eliminatedInFn;
    const reindexed = instrs.map((ins, idx) => ({ ...ins, id: idx })) as TACInstruction[];

    return {
      ...fn,
      instructions: reindexed,
      cfg: buildCFG(reindexed),
    };
  });

  const optimizedIR = summarizeIRProgram(optimizedFunctions, ir.globalCount);
  const metrics: OptimizationMetrics = {
    tacBefore: ir.totalInstructions,
    tacAfter: optimizedIR.totalInstructions,
    tacEliminated: Math.max(0, ir.totalInstructions - optimizedIR.totalInstructions),
    blocksBefore: ir.totalBlocks,
    blocksAfter: optimizedIR.totalBlocks,
    deadBlocksRemoved,
    constantFolds,
    constantPropagations,
    algebraicSimplifications,
    deadInstructionsRemoved,
    astOptimizations,
  };

  return {
    optimizedIR,
    metrics,
    eliminatedBlockIdsByFunction,
    log,
  };
}

function simplifyBinaryTAC(
  instr: Extract<TACInstruction, { op: 'BINOP' }>,
): TACInstruction | null {
  const { opName, left, right, dest, type, line, id } = instr;

  if (opName === '+') {
    if (isZeroConst(right)) return { id, op: 'COPY', dest, src: left, line };
    if (isZeroConst(left)) return { id, op: 'COPY', dest, src: right, line };
  }
  if (opName === '-') {
    if (isZeroConst(right)) return { id, op: 'COPY', dest, src: left, line };
    if (sameOperand(left, right)) {
      return {
        id,
        op: 'CONST',
        dest,
        value: 0,
        type: isPrimitiveType(type, 'float') ? FLOAT_TYPE : INT_TYPE,
        line,
      };
    }
  }
  if (opName === '*') {
    if (isOneConst(right)) return { id, op: 'COPY', dest, src: left, line };
    if (isOneConst(left)) return { id, op: 'COPY', dest, src: right, line };
    if (isZeroConst(right) || isZeroConst(left)) {
      return {
        id,
        op: 'CONST',
        dest,
        value: 0,
        type: isPrimitiveType(type, 'float') ? FLOAT_TYPE : INT_TYPE,
        line,
      };
    }
  }
  if (opName === '/') {
    if (isOneConst(right)) return { id, op: 'COPY', dest, src: left, line };
  }
  if (opName === '==') {
    if (right.kind === 'const' && right.value === true && isPrimitiveType(left.type, 'bool')) {
      return { id, op: 'COPY', dest, src: left, line };
    }
    if (left.kind === 'const' && left.value === true && isPrimitiveType(right.type, 'bool')) {
      return { id, op: 'COPY', dest, src: right, line };
    }
  }
  if (opName === '!=') {
    if (right.kind === 'const' && right.value === false && isPrimitiveType(left.type, 'bool')) {
      return { id, op: 'COPY', dest, src: left, line };
    }
    if (left.kind === 'const' && left.value === false && isPrimitiveType(right.type, 'bool')) {
      return { id, op: 'COPY', dest, src: right, line };
    }
  }

  return null;
}
