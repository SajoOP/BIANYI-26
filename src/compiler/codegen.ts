/**
 * Fase 5 (Generación de Código): Traduce la Representación Intermedia (TAC)
 * al Bytecode de pila propio de la consola virtual BIANYI 26.
 */

import { isArrayType, isPrimitiveType, PrimitiveTypeName } from './ast.ts';
import { IRFunction, IROperand, IRProgram, TACInstruction } from './ir.ts';
import { SYSCALL_MAP } from './semantic.ts';
import { BytecodeInstruction, BytecodeProgram, CompiledFunctionInfo, Opcode } from '../vm/opcodes.ts';

export function generateBytecode(ir: IRProgram): BytecodeProgram {
  const instructions: BytecodeInstruction[] = [];
  const stringPool: string[] = [];
  const stringMap = new Map<string, number>();

  const functions: CompiledFunctionInfo[] = [];
  const functionIndexByName: Record<string, number> = {};

  const internString = (str: string): number => {
    const existing = stringMap.get(str);
    if (existing !== undefined) return existing;
    const idx = stringPool.length;
    stringPool.push(str);
    stringMap.set(str, idx);
    return idx;
  };

  // Pre-registrar índices de todas las funciones para permitir llamadas adelantadas / recursivas
  ir.functions.forEach((fn, idx) => {
    functionIndexByName[fn.name] = idx;
    const returnTypeName: PrimitiveTypeName | 'array' = isArrayType(fn.returnType)
      ? 'array'
      : fn.returnType.kind === 'primitive'
        ? fn.returnType.name
        : 'void';
    functions.push({
      index: idx,
      name: fn.name,
      entryAddr: 0,
      arity: fn.params.length,
      localCount: fn.localCount,
      returnsVoid: isPrimitiveType(fn.returnType, 'void'),
      returnTypeName,
    });
  });

  const emit = (
    fnName: string,
    line: number,
    op: Opcode,
    arg1?: number | string | boolean,
    arg2?: number | string,
    comment?: string,
  ): number => {
    const addr = instructions.length;
    instructions.push({ addr, op, arg1, arg2, line, fnName, comment });
    return addr;
  };

  const emitLoad = (fnName: string, line: number, op: IROperand) => {
    if (op.kind === 'const') {
      if (isPrimitiveType(op.type, 'int') && typeof op.value === 'number') {
        emit(fnName, line, Opcode.PUSH_INT, Math.trunc(op.value));
      } else if (isPrimitiveType(op.type, 'float') && typeof op.value === 'number') {
        emit(fnName, line, Opcode.PUSH_FLOAT, op.value);
      } else if (isPrimitiveType(op.type, 'bool') && typeof op.value === 'boolean') {
        emit(fnName, line, Opcode.PUSH_BOOL, op.value);
      } else {
        const poolIdx = internString(String(op.value));
        emit(fnName, line, Opcode.PUSH_STR, poolIdx);
      }
      return;
    }
    if (op.kind === 'temp') {
      emit(fnName, line, Opcode.LOAD_LOCAL, op.slot, undefined, op.name);
      return;
    }
    if (op.isGlobal) {
      emit(fnName, line, Opcode.LOAD_GLOBAL, op.slot, undefined, op.name);
    } else {
      emit(fnName, line, Opcode.LOAD_LOCAL, op.slot, undefined, op.name);
    }
  };

  const emitStore = (fnName: string, line: number, dest: IROperand) => {
    if (dest.kind === 'temp') {
      emit(fnName, line, Opcode.STORE_LOCAL, dest.slot, undefined, dest.name);
      return;
    }
    if (dest.kind === 'var') {
      if (dest.isGlobal) {
        emit(fnName, line, Opcode.STORE_GLOBAL, dest.slot, undefined, dest.name);
      } else {
        emit(fnName, line, Opcode.STORE_LOCAL, dest.slot, undefined, dest.name);
      }
    }
  };

  const compileFunction = (fn: IRFunction, fnIndex: number) => {
    functions[fnIndex].entryAddr = instructions.length;
    const labelAddr = new Map<string, number>();
    const pendingJumps: Array<{ instrIdx: number; label: string }> = [];

    for (const tac of fn.instructions) {
      compileTacInstruction(tac, fn.name, labelAddr, pendingJumps);
    }

    for (const pj of pendingJumps) {
      const target = labelAddr.get(pj.label);
      if (target !== undefined) {
        instructions[pj.instrIdx].arg1 = target;
      }
    }
  };

  const compileTacInstruction = (
    tac: TACInstruction,
    fnName: string,
    labelAddr: Map<string, number>,
    pendingJumps: Array<{ instrIdx: number; label: string }>,
  ) => {
    const line = tac.line;
    switch (tac.op) {
      case 'CONST': {
        if (isPrimitiveType(tac.type, 'int') && typeof tac.value === 'number') {
          emit(fnName, line, Opcode.PUSH_INT, Math.trunc(tac.value));
        } else if (isPrimitiveType(tac.type, 'float') && typeof tac.value === 'number') {
          emit(fnName, line, Opcode.PUSH_FLOAT, tac.value);
        } else if (isPrimitiveType(tac.type, 'bool') && typeof tac.value === 'boolean') {
          emit(fnName, line, Opcode.PUSH_BOOL, tac.value);
        } else {
          const poolIdx = internString(String(tac.value));
          emit(fnName, line, Opcode.PUSH_STR, poolIdx);
        }
        emitStore(fnName, line, tac.dest);
        return;
      }
      case 'COPY': {
        emitLoad(fnName, line, tac.src);
        emitStore(fnName, line, tac.dest);
        return;
      }
      case 'UNARY': {
        emitLoad(fnName, line, tac.src);
        if (tac.opName === 'i2f') {
          emit(fnName, line, Opcode.INT_TO_FLOAT);
        } else if (tac.opName === '-') {
          emit(fnName, line, isPrimitiveType(tac.type, 'float') ? Opcode.NEG_FLOAT : Opcode.NEG_INT);
        } else if (tac.opName === 'not') {
          emit(fnName, line, Opcode.NOT);
        }
        emitStore(fnName, line, tac.dest);
        return;
      }
      case 'BINOP': {
        emitLoad(fnName, line, tac.left);
        emitLoad(fnName, line, tac.right);
        const isFloat =
          isPrimitiveType(tac.type, 'float') ||
          isPrimitiveType(tac.left.type, 'float') ||
          isPrimitiveType(tac.right.type, 'float');
        switch (tac.opName) {
          case 'concat':
            emit(fnName, line, Opcode.CONCAT_STR);
            break;
          case '+':
            emit(fnName, line, isFloat ? Opcode.ADD_FLOAT : Opcode.ADD_INT);
            break;
          case '-':
            emit(fnName, line, isFloat ? Opcode.SUB_FLOAT : Opcode.SUB_INT);
            break;
          case '*':
            emit(fnName, line, isFloat ? Opcode.MUL_FLOAT : Opcode.MUL_INT);
            break;
          case '/':
            emit(fnName, line, isFloat ? Opcode.DIV_FLOAT : Opcode.DIV_INT);
            break;
          case '%':
            emit(fnName, line, Opcode.MOD_INT);
            break;
          case '==':
            emit(fnName, line, Opcode.CMP_EQ);
            break;
          case '!=':
            emit(fnName, line, Opcode.CMP_NEQ);
            break;
          case '<':
            emit(fnName, line, Opcode.CMP_LT);
            break;
          case '<=':
            emit(fnName, line, Opcode.CMP_LE);
            break;
          case '>':
            emit(fnName, line, Opcode.CMP_GT);
            break;
          case '>=':
            emit(fnName, line, Opcode.CMP_GE);
            break;
          case 'and':
            emit(fnName, line, Opcode.AND);
            break;
          case 'or':
            emit(fnName, line, Opcode.OR);
            break;
        }
        emitStore(fnName, line, tac.dest);
        return;
      }
      case 'ARRAY_NEW': {
        emitLoad(fnName, line, tac.size);
        const elemKind = isPrimitiveType(tac.elemType, 'float')
          ? 'float'
          : isPrimitiveType(tac.elemType, 'bool')
            ? 'bool'
            : isPrimitiveType(tac.elemType, 'str')
              ? 'str'
              : 'int';
        emit(fnName, line, Opcode.NEW_ARRAY, elemKind);
        emitStore(fnName, line, tac.dest);
        return;
      }
      case 'ARRAY_GET': {
        emitLoad(fnName, line, tac.array);
        emitLoad(fnName, line, tac.index);
        emit(fnName, line, Opcode.ARRAY_GET);
        emitStore(fnName, line, tac.dest);
        return;
      }
      case 'ARRAY_SET': {
        emitLoad(fnName, line, tac.array);
        emitLoad(fnName, line, tac.index);
        emitLoad(fnName, line, tac.value);
        emit(fnName, line, Opcode.ARRAY_SET);
        return;
      }
      case 'LABEL': {
        labelAddr.set(tac.label, instructions.length);
        return;
      }
      case 'JUMP': {
        const idx = emit(fnName, line, Opcode.JMP, 0, undefined, tac.label);
        pendingJumps.push({ instrIdx: idx, label: tac.label });
        return;
      }
      case 'JUMP_IF_FALSE': {
        emitLoad(fnName, line, tac.cond);
        const idx = emit(fnName, line, Opcode.JMP_IF_FALSE, 0, undefined, tac.label);
        pendingJumps.push({ instrIdx: idx, label: tac.label });
        return;
      }
      case 'JUMP_IF_TRUE': {
        emitLoad(fnName, line, tac.cond);
        const idx = emit(fnName, line, Opcode.JMP_IF_TRUE, 0, undefined, tac.label);
        pendingJumps.push({ instrIdx: idx, label: tac.label });
        return;
      }
      case 'PARAM': {
        emitLoad(fnName, line, tac.src);
        return;
      }
      case 'CALL': {
        const targetIdx = functionIndexByName[tac.callee] ?? 0;
        emit(fnName, line, Opcode.CALL, targetIdx, tac.argCount, tac.callee);
        if (tac.dest) {
          emitStore(fnName, line, tac.dest);
        } else if (!isPrimitiveType(tac.returnType, 'void')) {
          emit(fnName, line, Opcode.POP, undefined, undefined, 'Descartar retorno no usado');
        }
        return;
      }
      case 'SYSCALL': {
        const sysSpec = SYSCALL_MAP.get(tac.callee);
        const sysId = sysSpec ? sysSpec.id : 0;
        emit(fnName, line, Opcode.SYSCALL, sysId, tac.argCount, tac.callee);
        if (tac.dest) {
          emitStore(fnName, line, tac.dest);
        } else if (!isPrimitiveType(tac.returnType, 'void')) {
          emit(fnName, line, Opcode.POP, undefined, undefined, 'Descartar retorno syscall no usado');
        }
        return;
      }
      case 'RETURN': {
        if (tac.src) {
          emitLoad(fnName, line, tac.src);
        }
        emit(fnName, line, Opcode.RET);
        return;
      }
    }
  };

  ir.functions.forEach((fn, idx) => compileFunction(fn, idx));

  const topIdx = functionIndexByName['__top__'] ?? 0;
  return {
    instructions,
    stringPool,
    functions,
    functionIndexByName,
    globalCount: ir.globalCount,
    entryAddr: functions[topIdx]?.entryAddr ?? 0,
  };
}
