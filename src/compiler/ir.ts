/**
 * Fase 4: Generación de Representación Intermedia (IR: Código de Tres Direcciones - TAC)
 * y Construcción de Bloques Básicos y Grafo de Flujo de Control (CFG).
 */

import {
  BianType,
  BinaryOp,
  BOOL_TYPE,
  Expr,
  FLOAT_TYPE,
  FnDecl,
  INT_TYPE,
  isPrimitiveType,
  ProgramNode,
  Stmt,
  typeToString,
  VOID_TYPE,
} from './ast.ts';
import { SemanticResult } from './semantic.ts';

export type IROperand =
  | { kind: 'const'; value: number | boolean | string; type: BianType }
  | { kind: 'var'; name: string; slot: number; isGlobal: boolean; type: BianType }
  | { kind: 'temp'; name: string; slot: number; type: BianType };

export type TACInstruction =
  | { id: number; op: 'CONST'; dest: IROperand; value: number | boolean | string; type: BianType; line: number }
  | { id: number; op: 'COPY'; dest: IROperand; src: IROperand; line: number }
  | { id: number; op: 'UNARY'; opName: '-' | 'not' | 'i2f'; dest: IROperand; src: IROperand; type: BianType; line: number }
  | {
      id: number;
      op: 'BINOP';
      opName: BinaryOp | 'concat';
      dest: IROperand;
      left: IROperand;
      right: IROperand;
      type: BianType;
      line: number;
    }
  | { id: number; op: 'ARRAY_NEW'; dest: IROperand; size: IROperand; elemType: BianType; line: number }
  | { id: number; op: 'ARRAY_GET'; dest: IROperand; array: IROperand; index: IROperand; elemType: BianType; line: number }
  | { id: number; op: 'ARRAY_SET'; array: IROperand; index: IROperand; value: IROperand; line: number }
  | { id: number; op: 'LABEL'; label: string; line: number }
  | { id: number; op: 'JUMP'; label: string; line: number }
  | { id: number; op: 'JUMP_IF_FALSE'; cond: IROperand; label: string; line: number }
  | { id: number; op: 'JUMP_IF_TRUE'; cond: IROperand; label: string; line: number }
  | { id: number; op: 'PARAM'; src: IROperand; line: number }
  | { id: number; op: 'CALL'; dest?: IROperand; callee: string; argCount: number; returnType: BianType; line: number }
  | { id: number; op: 'SYSCALL'; dest?: IROperand; callee: string; argCount: number; returnType: BianType; line: number }
  | { id: number; op: 'RETURN'; src?: IROperand; line: number };

export type EdgeKind = 'fallthrough' | 'jump' | 'true' | 'false';

export interface CFGEdge {
  from: string;
  to: string;
  kind: EdgeKind;
}

export interface BasicBlock {
  id: string;
  label?: string;
  instructions: TACInstruction[];
  predecessors: string[];
  successors: string[];
  reachable: boolean;
}

export interface ControlFlowGraph {
  blocks: BasicBlock[];
  edges: CFGEdge[];
  entryBlockId: string;
  unreachableBlockIds: string[];
}

export interface IRFunction {
  name: string;
  params: Array<{ name: string; slot: number; type: BianType }>;
  returnType: BianType;
  localCount: number;
  instructions: TACInstruction[];
  cfg: ControlFlowGraph;
}

export interface IRProgram {
  functions: IRFunction[];
  globalCount: number;
  totalInstructions: number;
  totalBlocks: number;
  unreachableBlocks: number;
}

export function formatOperand(op: IROperand): string {
  if (op.kind === 'const') {
    if (typeof op.value === 'string') return JSON.stringify(op.value);
    return String(op.value);
  }
  if (op.kind === 'temp') return op.name;
  return op.isGlobal ? `g:${op.name}` : op.name;
}

export function formatTACInstruction(instr: TACInstruction): string {
  switch (instr.op) {
    case 'CONST': {
      const val = typeof instr.value === 'string' ? JSON.stringify(instr.value) : String(instr.value);
      return `${formatOperand(instr.dest)} = ${val}`;
    }
    case 'COPY':
      return `${formatOperand(instr.dest)} = ${formatOperand(instr.src)}`;
    case 'UNARY':
      return `${formatOperand(instr.dest)} = ${instr.opName} ${formatOperand(instr.src)}`;
    case 'BINOP':
      return `${formatOperand(instr.dest)} = ${formatOperand(instr.left)} ${instr.opName} ${formatOperand(instr.right)}`;
    case 'ARRAY_NEW':
      return `${formatOperand(instr.dest)} = new ${typeToString(instr.elemType)}[${formatOperand(instr.size)}]`;
    case 'ARRAY_GET':
      return `${formatOperand(instr.dest)} = ${formatOperand(instr.array)}[${formatOperand(instr.index)}]`;
    case 'ARRAY_SET':
      return `${formatOperand(instr.array)}[${formatOperand(instr.index)}] = ${formatOperand(instr.value)}`;
    case 'LABEL':
      return `${instr.label}:`;
    case 'JUMP':
      return `goto ${instr.label}`;
    case 'JUMP_IF_FALSE':
      return `if_false ${formatOperand(instr.cond)} goto ${instr.label}`;
    case 'JUMP_IF_TRUE':
      return `if_true ${formatOperand(instr.cond)} goto ${instr.label}`;
    case 'PARAM':
      return `param ${formatOperand(instr.src)}`;
    case 'CALL': {
      const callStr = `call ${instr.callee}, ${instr.argCount}`;
      return instr.dest ? `${formatOperand(instr.dest)} = ${callStr}` : callStr;
    }
    case 'SYSCALL': {
      const sysStr = `syscall ${instr.callee}, ${instr.argCount}`;
      return instr.dest ? `${formatOperand(instr.dest)} = ${sysStr}` : sysStr;
    }
    case 'RETURN':
      return instr.src ? `return ${formatOperand(instr.src)}` : 'return';
  }
}

export function buildCFG(instructions: TACInstruction[]): ControlFlowGraph {
  if (instructions.length === 0) {
    const emptyBlock: BasicBlock = {
      id: 'BB0',
      instructions: [],
      predecessors: [],
      successors: [],
      reachable: true,
    };
    return {
      blocks: [emptyBlock],
      edges: [],
      entryBlockId: 'BB0',
      unreachableBlockIds: [],
    };
  }

  const leaders = new Set<number>();
  leaders.add(0);

  for (let i = 0; i < instructions.length; i++) {
    const instr = instructions[i];
    if (instr.op === 'LABEL') {
      leaders.add(i);
    }
    if (
      instr.op === 'JUMP' ||
      instr.op === 'JUMP_IF_FALSE' ||
      instr.op === 'JUMP_IF_TRUE' ||
      instr.op === 'RETURN'
    ) {
      if (i + 1 < instructions.length) {
        leaders.add(i + 1);
      }
    }
  }

  const sortedLeaders = Array.from(leaders).sort((a, b) => a - b);
  const blocks: BasicBlock[] = [];
  const labelToBlock = new Map<string, string>();

  for (let bIdx = 0; bIdx < sortedLeaders.length; bIdx++) {
    const start = sortedLeaders[bIdx];
    const end = bIdx + 1 < sortedLeaders.length ? sortedLeaders[bIdx + 1] : instructions.length;
    const slice = instructions.slice(start, end);
    const id = `BB${bIdx}`;
    const first = slice[0];
    const label = first && first.op === 'LABEL' ? first.label : undefined;
    if (label) {
      labelToBlock.set(label, id);
    }
    blocks.push({
      id,
      label,
      instructions: slice,
      predecessors: [],
      successors: [],
      reachable: false,
    });
  }

  const blockMap = new Map<string, BasicBlock>(blocks.map((b) => [b.id, b]));
  const edges: CFGEdge[] = [];

  const addEdge = (from: string, to: string, kind: EdgeKind) => {
    edges.push({ from, to, kind });
    const fromBlock = blockMap.get(from);
    const toBlock = blockMap.get(to);
    if (fromBlock && toBlock) {
      if (!fromBlock.successors.includes(to)) fromBlock.successors.push(to);
      if (!toBlock.predecessors.includes(from)) toBlock.predecessors.push(from);
    }
  };

  for (let bIdx = 0; bIdx < blocks.length; bIdx++) {
    const block = blocks[bIdx];
    const last = block.instructions[block.instructions.length - 1];
    const nextBlock = bIdx + 1 < blocks.length ? blocks[bIdx + 1] : undefined;

    if (!last) {
      if (nextBlock) addEdge(block.id, nextBlock.id, 'fallthrough');
      continue;
    }

    if (last.op === 'RETURN') {
      continue;
    }

    if (last.op === 'JUMP') {
      const target = labelToBlock.get(last.label);
      if (target) addEdge(block.id, target, 'jump');
      continue;
    }

    if (last.op === 'JUMP_IF_FALSE') {
      if (nextBlock) addEdge(block.id, nextBlock.id, 'true');
      const target = labelToBlock.get(last.label);
      if (target) addEdge(block.id, target, 'false');
      continue;
    }

    if (last.op === 'JUMP_IF_TRUE') {
      const target = labelToBlock.get(last.label);
      if (target) addEdge(block.id, target, 'true');
      if (nextBlock) addEdge(block.id, nextBlock.id, 'false');
      continue;
    }

    if (nextBlock) {
      addEdge(block.id, nextBlock.id, 'fallthrough');
    }
  }

  // BFS de alcanzabilidad desde el bloque de entrada BB0
  const queue: string[] = [blocks[0].id];
  blocks[0].reachable = true;
  while (queue.length > 0) {
    const curId = queue.shift()!;
    const cur = blockMap.get(curId);
    if (!cur) continue;
    for (const succId of cur.successors) {
      const succ = blockMap.get(succId);
      if (succ && !succ.reachable) {
        succ.reachable = true;
        queue.push(succId);
      }
    }
  }

  const unreachableBlockIds = blocks.filter((b) => !b.reachable).map((b) => b.id);

  return {
    blocks,
    edges,
    entryBlockId: blocks[0].id,
    unreachableBlockIds,
  };
}

export function generateIR(program: ProgramNode, semantic: SemanticResult): IRProgram {
  const generator = new IRGenerator(semantic);
  return generator.generate(program);
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export type TACInstructionInput = DistributiveOmit<TACInstruction, 'id'>;

class IRGenerator {
  private readonly semantic: SemanticResult;
  private tempCounter = 0;
  private labelCounter = 0;
  private instrIdCounter = 0;
  private nextLocalSlot = 0;
  private currentInstrs: TACInstruction[] = [];
  private loopStack: Array<{ breakLabel: string; continueLabel: string }> = [];

  constructor(semantic: SemanticResult) {
    this.semantic = semantic;
  }

  private newTemp(type: BianType): IROperand {
    const slot = this.nextLocalSlot++;
    const name = `t${this.tempCounter++}`;
    return { kind: 'temp', name, slot, type };
  }

  private newLabel(prefix = 'L'): string {
    return `${prefix}${this.labelCounter++}`;
  }

  private emit(instr: TACInstructionInput): void {
    this.currentInstrs.push({ ...instr, id: this.instrIdCounter++ } as TACInstruction);
  }

  generate(program: ProgramNode): IRProgram {
    const functions: IRFunction[] = [];
    const topStmts: Stmt[] = [];
    const fnDecls: FnDecl[] = [];

    for (const item of program.items) {
      if (item.kind === 'FnDecl') fnDecls.push(item);
      else topStmts.push(item);
    }

    // 1. Función sintética de inicialización global '__top__'
    this.tempCounter = 0;
    this.nextLocalSlot = 0;
    this.currentInstrs = [];
    this.loopStack = [];

    for (const stmt of topStmts) {
      this.genStmt(stmt);
    }
    if (
      this.currentInstrs.length === 0 ||
      this.currentInstrs[this.currentInstrs.length - 1].op !== 'RETURN'
    ) {
      this.emit({ op: 'RETURN', line: 1 });
    }

    functions.push({
      name: '__top__',
      params: [],
      returnType: VOID_TYPE,
      localCount: this.nextLocalSlot,
      instructions: this.currentInstrs,
      cfg: buildCFG(this.currentInstrs),
    });

    // 2. Funciones declaradas por el usuario
    for (const fn of fnDecls) {
      functions.push(this.genFunction(fn));
    }

    return summarizeIRProgram(functions, this.semantic.globalCount);
  }

  private genFunction(fn: FnDecl): IRFunction {
    this.tempCounter = 0;
    this.nextLocalSlot = fn.localCount ?? fn.params.length;
    this.currentInstrs = [];
    this.loopStack = [];

    for (const stmt of fn.body) {
      this.genStmt(stmt);
    }

    if (
      isPrimitiveType(fn.returnType, 'void') &&
      (this.currentInstrs.length === 0 ||
        this.currentInstrs[this.currentInstrs.length - 1].op !== 'RETURN')
    ) {
      this.emit({ op: 'RETURN', line: fn.line });
    }

    return {
      name: fn.name,
      params: fn.params.map((p, idx) => ({
        name: p.name,
        slot: idx,
        type: p.typeAnnotation,
      })),
      returnType: fn.returnType,
      localCount: this.nextLocalSlot,
      instructions: this.currentInstrs,
      cfg: buildCFG(this.currentInstrs),
    };
  }

  private genStmt(stmt: Stmt): void {
    switch (stmt.kind) {
      case 'VarDecl': {
        const val = this.genExprWithPromotion(stmt.initializer);
        const dest: IROperand = {
          kind: 'var',
          name: stmt.name,
          slot: stmt.slotOffset ?? 0,
          isGlobal: stmt.isGlobal ?? false,
          type: stmt.resolvedType ?? INT_TYPE,
        };
        this.emit({ op: 'COPY', dest, src: val, line: stmt.line });
        return;
      }

      case 'Assign': {
        const val = this.genExprWithPromotion(stmt.value);
        const dest: IROperand = {
          kind: 'var',
          name: stmt.name,
          slot: stmt.slotOffset ?? 0,
          isGlobal: stmt.isGlobal ?? false,
          type: stmt.targetType ?? INT_TYPE,
        };
        this.emit({ op: 'COPY', dest, src: val, line: stmt.line });
        return;
      }

      case 'ArrayAssign': {
        const arrSym: IROperand = {
          kind: 'var',
          name: stmt.arrayName,
          slot: stmt.slotOffset ?? 0,
          isGlobal: stmt.isGlobal ?? false,
          type: { kind: 'array', element: stmt.elementType ?? INT_TYPE },
        };
        const idx = this.genExprWithPromotion(stmt.index);
        const val = this.genExprWithPromotion(stmt.value);
        this.emit({ op: 'ARRAY_SET', array: arrSym, index: idx, value: val, line: stmt.line });
        return;
      }

      case 'CallStmt': {
        this.genCallExpr(stmt.call, false);
        return;
      }

      case 'If': {
        const endLabel = this.newLabel('L_endif_');
        for (let i = 0; i < stmt.branches.length; i++) {
          const branch = stmt.branches[i];
          const hasNext = i + 1 < stmt.branches.length || stmt.elseBody !== null;
          const nextLabel = hasNext ? this.newLabel('L_else_') : endLabel;
          const condOp = this.genExprWithPromotion(branch.condition);
          this.emit({ op: 'JUMP_IF_FALSE', cond: condOp, label: nextLabel, line: branch.line });
          for (const s of branch.body) {
            this.genStmt(s);
          }
          if (hasNext) {
            this.emit({ op: 'JUMP', label: endLabel, line: branch.line });
            this.emit({ op: 'LABEL', label: nextLabel, line: branch.line });
          }
        }
        if (stmt.elseBody !== null) {
          for (const s of stmt.elseBody) {
            this.genStmt(s);
          }
        }
        this.emit({ op: 'LABEL', label: endLabel, line: stmt.line });
        return;
      }

      case 'While': {
        const startLabel = this.newLabel('L_while_');
        const endLabel = this.newLabel('L_endwhile_');
        this.emit({ op: 'LABEL', label: startLabel, line: stmt.line });
        const condOp = this.genExprWithPromotion(stmt.condition);
        this.emit({ op: 'JUMP_IF_FALSE', cond: condOp, label: endLabel, line: stmt.condition.line });
        this.loopStack.push({ breakLabel: endLabel, continueLabel: startLabel });
        for (const s of stmt.body) {
          this.genStmt(s);
        }
        this.loopStack.pop();
        this.emit({ op: 'JUMP', label: startLabel, line: stmt.line });
        this.emit({ op: 'LABEL', label: endLabel, line: stmt.line });
        return;
      }

      case 'For': {
        const loopVar: IROperand = {
          kind: 'var',
          name: stmt.varName,
          slot: stmt.slotOffset ?? 0,
          isGlobal: stmt.isGlobal ?? false,
          type: INT_TYPE,
        };
        const startOp = this.genExprWithPromotion(stmt.start);
        this.emit({ op: 'COPY', dest: loopVar, src: startOp, line: stmt.line });

        const limitRaw = this.genExprWithPromotion(stmt.limit);
        const limitSlot = this.newTemp(INT_TYPE);
        this.emit({ op: 'COPY', dest: limitSlot, src: limitRaw, line: stmt.line });

        let stepSlot: IROperand;
        let knownStepSign: 'pos' | 'neg' | 'unknown' = 'pos';
        if (stmt.step) {
          const stepRaw = this.genExprWithPromotion(stmt.step);
          stepSlot = this.newTemp(INT_TYPE);
          this.emit({ op: 'COPY', dest: stepSlot, src: stepRaw, line: stmt.line });
          if (stmt.step.kind === 'IntLiteral') {
            knownStepSign = stmt.step.value >= 0 ? 'pos' : 'neg';
          } else if (
            stmt.step.kind === 'Unary' &&
            stmt.step.operator === '-' &&
            stmt.step.operand.kind === 'IntLiteral'
          ) {
            knownStepSign = 'neg';
          } else {
            knownStepSign = 'unknown';
          }
        } else {
          stepSlot = this.newTemp(INT_TYPE);
          this.emit({ op: 'CONST', dest: stepSlot, value: 1, type: INT_TYPE, line: stmt.line });
          knownStepSign = 'pos';
        }

        const condLabel = this.newLabel('L_for_cond_');
        const stepLabel = this.newLabel('L_for_step_');
        const endLabel = this.newLabel('L_endfor_');

        this.emit({ op: 'LABEL', label: condLabel, line: stmt.line });

        if (knownStepSign === 'pos') {
          const cmpTmp = this.newTemp(BOOL_TYPE);
          this.emit({
            op: 'BINOP',
            opName: '<',
            dest: cmpTmp,
            left: loopVar,
            right: limitSlot,
            type: BOOL_TYPE,
            line: stmt.line,
          });
          this.emit({ op: 'JUMP_IF_FALSE', cond: cmpTmp, label: endLabel, line: stmt.line });
        } else if (knownStepSign === 'neg') {
          const cmpTmp = this.newTemp(BOOL_TYPE);
          this.emit({
            op: 'BINOP',
            opName: '>',
            dest: cmpTmp,
            left: loopVar,
            right: limitSlot,
            type: BOOL_TYPE,
            line: stmt.line,
          });
          this.emit({ op: 'JUMP_IF_FALSE', cond: cmpTmp, label: endLabel, line: stmt.line });
        } else {
          const zeroOp = this.newTemp(INT_TYPE);
          this.emit({ op: 'CONST', dest: zeroOp, value: 0, type: INT_TYPE, line: stmt.line });
          const isPos = this.newTemp(BOOL_TYPE);
          this.emit({
            op: 'BINOP',
            opName: '>=',
            dest: isPos,
            left: stepSlot,
            right: zeroOp,
            type: BOOL_TYPE,
            line: stmt.line,
          });
          const negLabel = this.newLabel('L_for_neg_');
          const bodyLabel = this.newLabel('L_for_body_');
          const cmpTmp = this.newTemp(BOOL_TYPE);
          this.emit({ op: 'JUMP_IF_FALSE', cond: isPos, label: negLabel, line: stmt.line });
          this.emit({
            op: 'BINOP',
            opName: '<',
            dest: cmpTmp,
            left: loopVar,
            right: limitSlot,
            type: BOOL_TYPE,
            line: stmt.line,
          });
          this.emit({ op: 'JUMP', label: bodyLabel, line: stmt.line });
          this.emit({ op: 'LABEL', label: negLabel, line: stmt.line });
          this.emit({
            op: 'BINOP',
            opName: '>',
            dest: cmpTmp,
            left: loopVar,
            right: limitSlot,
            type: BOOL_TYPE,
            line: stmt.line,
          });
          this.emit({ op: 'LABEL', label: bodyLabel, line: stmt.line });
          this.emit({ op: 'JUMP_IF_FALSE', cond: cmpTmp, label: endLabel, line: stmt.line });
        }

        this.loopStack.push({ breakLabel: endLabel, continueLabel: stepLabel });
        for (const s of stmt.body) {
          this.genStmt(s);
        }
        this.loopStack.pop();

        this.emit({ op: 'LABEL', label: stepLabel, line: stmt.line });
        const nextVal = this.newTemp(INT_TYPE);
        this.emit({
          op: 'BINOP',
          opName: '+',
          dest: nextVal,
          left: loopVar,
          right: stepSlot,
          type: INT_TYPE,
          line: stmt.line,
        });
        this.emit({ op: 'COPY', dest: loopVar, src: nextVal, line: stmt.line });
        this.emit({ op: 'JUMP', label: condLabel, line: stmt.line });
        this.emit({ op: 'LABEL', label: endLabel, line: stmt.line });
        return;
      }

      case 'Return': {
        if (stmt.value) {
          const val = this.genExprWithPromotion(stmt.value);
          this.emit({ op: 'RETURN', src: val, line: stmt.line });
        } else {
          this.emit({ op: 'RETURN', line: stmt.line });
        }
        return;
      }

      case 'Break': {
        const top = this.loopStack[this.loopStack.length - 1];
        if (top) {
          this.emit({ op: 'JUMP', label: top.breakLabel, line: stmt.line });
        }
        return;
      }

      case 'Continue': {
        const top = this.loopStack[this.loopStack.length - 1];
        if (top) {
          this.emit({ op: 'JUMP', label: top.continueLabel, line: stmt.line });
        }
        return;
      }
    }
  }

  private genExprWithPromotion(expr: Expr): IROperand {
    const raw = this.genExpr(expr);
    if (expr.promotedTo && isPrimitiveType(expr.promotedTo, 'float')) {
      const fTemp = this.newTemp(FLOAT_TYPE);
      this.emit({
        op: 'UNARY',
        opName: 'i2f',
        dest: fTemp,
        src: raw,
        type: FLOAT_TYPE,
        line: expr.line,
      });
      return fTemp;
    }
    return raw;
  }

  private genExpr(expr: Expr): IROperand {
    const type = expr.resolvedType ?? INT_TYPE;
    switch (expr.kind) {
      case 'IntLiteral': {
        const dest = this.newTemp(INT_TYPE);
        this.emit({ op: 'CONST', dest, value: expr.value, type: INT_TYPE, line: expr.line });
        return dest;
      }
      case 'FloatLiteral': {
        const dest = this.newTemp(FLOAT_TYPE);
        this.emit({ op: 'CONST', dest, value: expr.value, type: FLOAT_TYPE, line: expr.line });
        return dest;
      }
      case 'BoolLiteral': {
        const dest = this.newTemp(BOOL_TYPE);
        this.emit({ op: 'CONST', dest, value: expr.value, type: BOOL_TYPE, line: expr.line });
        return dest;
      }
      case 'StrLiteral': {
        const dest = this.newTemp(type);
        this.emit({ op: 'CONST', dest, value: expr.value, type, line: expr.line });
        return dest;
      }
      case 'Identifier': {
        return {
          kind: 'var',
          name: expr.name,
          slot: expr.slotOffset ?? 0,
          isGlobal: expr.isGlobal ?? false,
          type,
        };
      }
      case 'Unary': {
        const src = this.genExprWithPromotion(expr.operand);
        const dest = this.newTemp(type);
        this.emit({
          op: 'UNARY',
          opName: expr.operator,
          dest,
          src,
          type,
          line: expr.line,
        });
        return dest;
      }
      case 'Binary': {
        // Cortocircuito explícito en TAC/CFG para 'and' y 'or'
        if (expr.operator === 'and') {
          const res = this.newTemp(BOOL_TYPE);
          const falseLabel = this.newLabel('L_and_false_');
          const endLabel = this.newLabel('L_and_end_');
          const lhs = this.genExprWithPromotion(expr.left);
          this.emit({ op: 'JUMP_IF_FALSE', cond: lhs, label: falseLabel, line: expr.line });
          const rhs = this.genExprWithPromotion(expr.right);
          this.emit({ op: 'COPY', dest: res, src: rhs, line: expr.line });
          this.emit({ op: 'JUMP', label: endLabel, line: expr.line });
          this.emit({ op: 'LABEL', label: falseLabel, line: expr.line });
          this.emit({ op: 'CONST', dest: res, value: false, type: BOOL_TYPE, line: expr.line });
          this.emit({ op: 'LABEL', label: endLabel, line: expr.line });
          return res;
        }
        if (expr.operator === 'or') {
          const res = this.newTemp(BOOL_TYPE);
          const trueLabel = this.newLabel('L_or_true_');
          const endLabel = this.newLabel('L_or_end_');
          const lhs = this.genExprWithPromotion(expr.left);
          this.emit({ op: 'JUMP_IF_TRUE', cond: lhs, label: trueLabel, line: expr.line });
          const rhs = this.genExprWithPromotion(expr.right);
          this.emit({ op: 'COPY', dest: res, src: rhs, line: expr.line });
          this.emit({ op: 'JUMP', label: endLabel, line: expr.line });
          this.emit({ op: 'LABEL', label: trueLabel, line: expr.line });
          this.emit({ op: 'CONST', dest: res, value: true, type: BOOL_TYPE, line: expr.line });
          this.emit({ op: 'LABEL', label: endLabel, line: expr.line });
          return res;
        }

        const left = this.genExprWithPromotion(expr.left);
        const right = this.genExprWithPromotion(expr.right);
        const dest = this.newTemp(type);
        const opName =
          expr.operator === '+' && isPrimitiveType(type, 'str') ? 'concat' : expr.operator;
        this.emit({
          op: 'BINOP',
          opName,
          dest,
          left,
          right,
          type,
          line: expr.line,
        });
        return dest;
      }
      case 'Call':
        return this.genCallExpr(expr, true)!;

      case 'Index': {
        const arrOp = this.genExprWithPromotion(expr.target);
        const idxOp = this.genExprWithPromotion(expr.index);
        const dest = this.newTemp(type);
        this.emit({
          op: 'ARRAY_GET',
          dest,
          array: arrOp,
          index: idxOp,
          elemType: type,
          line: expr.line,
        });
        return dest;
      }

      case 'NewArray': {
        const sizeOp = this.genExprWithPromotion(expr.size);
        const dest = this.newTemp(type);
        this.emit({
          op: 'ARRAY_NEW',
          dest,
          size: sizeOp,
          elemType: expr.elementType,
          line: expr.line,
        });
        return dest;
      }
    }
  }

  private genCallExpr(call: Extract<Expr, { kind: 'Call' }>, needResult: boolean): IROperand | undefined {
    const argOps = call.args.map((arg) => this.genExprWithPromotion(arg));
    for (const argOp of argOps) {
      this.emit({ op: 'PARAM', src: argOp, line: call.line });
    }
    const retType = call.resolvedType ?? VOID_TYPE;
    const dest =
      needResult && !isPrimitiveType(retType, 'void') ? this.newTemp(retType) : undefined;
    this.emit({
      op: call.isSyscall ? 'SYSCALL' : 'CALL',
      dest,
      callee: call.callee,
      argCount: argOps.length,
      returnType: retType,
      line: call.line,
    });
    return dest;
  }
}

export function summarizeIRProgram(functions: IRFunction[], globalCount: number): IRProgram {
  let totalInstructions = 0;
  let totalBlocks = 0;
  let unreachableBlocks = 0;
  for (const fn of functions) {
    totalInstructions += fn.instructions.length;
    totalBlocks += fn.cfg.blocks.length;
    unreachableBlocks += fn.cfg.unreachableBlockIds.length;
  }
  return {
    functions,
    globalCount,
    totalInstructions,
    totalBlocks,
    unreachableBlocks,
  };
}
