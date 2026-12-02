/**
 * Definición del repertorio de instrucciones (ISA) de Bytecode
 * para la Máquina Virtual de pila de BIANYI 26.
 */

import { PrimitiveTypeName } from '../compiler/ast.ts';

export enum Opcode {
  // Pila y constantes
  PUSH_INT = 'PUSH_INT',
  PUSH_FLOAT = 'PUSH_FLOAT',
  PUSH_BOOL = 'PUSH_BOOL',
  PUSH_STR = 'PUSH_STR',
  PUSH_VOID = 'PUSH_VOID',
  POP = 'POP',
  DUP = 'DUP',

  // Memoria global y marcos locales
  LOAD_GLOBAL = 'LOAD_GLOBAL',
  STORE_GLOBAL = 'STORE_GLOBAL',
  LOAD_LOCAL = 'LOAD_LOCAL',
  STORE_LOCAL = 'STORE_LOCAL',

  // Arreglos en heap de la VM
  NEW_ARRAY = 'NEW_ARRAY',
  ARRAY_GET = 'ARRAY_GET',
  ARRAY_SET = 'ARRAY_SET',

  // Aritmética entera
  ADD_INT = 'ADD_INT',
  SUB_INT = 'SUB_INT',
  MUL_INT = 'MUL_INT',
  DIV_INT = 'DIV_INT',
  MOD_INT = 'MOD_INT',
  NEG_INT = 'NEG_INT',

  // Aritmética de punto flotante
  ADD_FLOAT = 'ADD_FLOAT',
  SUB_FLOAT = 'SUB_FLOAT',
  MUL_FLOAT = 'MUL_FLOAT',
  DIV_FLOAT = 'DIV_FLOAT',
  NEG_FLOAT = 'NEG_FLOAT',

  // Cadenas y conversiones
  CONCAT_STR = 'CONCAT_STR',
  INT_TO_FLOAT = 'INT_TO_FLOAT',

  // Comparaciones y lógica
  CMP_EQ = 'CMP_EQ',
  CMP_NEQ = 'CMP_NEQ',
  CMP_LT = 'CMP_LT',
  CMP_LE = 'CMP_LE',
  CMP_GT = 'CMP_GT',
  CMP_GE = 'CMP_GE',
  AND = 'AND',
  OR = 'OR',
  NOT = 'NOT',

  // Control de flujo y subrutinas
  JMP = 'JMP',
  JMP_IF_FALSE = 'JMP_IF_FALSE',
  JMP_IF_TRUE = 'JMP_IF_TRUE',
  CALL = 'CALL',
  RET = 'RET',
  SYSCALL = 'SYSCALL',
  HALT = 'HALT',
}

export interface BytecodeInstruction {
  addr: number;
  op: Opcode;
  arg1?: number | string | boolean;
  arg2?: number | string;
  line: number;
  fnName: string;
  comment?: string;
}

export interface CompiledFunctionInfo {
  index: number;
  name: string;
  entryAddr: number;
  arity: number;
  localCount: number;
  returnsVoid: boolean;
  returnTypeName: PrimitiveTypeName | 'array';
}

export interface BytecodeProgram {
  instructions: BytecodeInstruction[];
  stringPool: string[];
  functions: CompiledFunctionInfo[];
  functionIndexByName: Record<string, number>;
  globalCount: number;
  entryAddr: number;
}

export function formatBytecodeInstruction(instr: BytecodeInstruction, stringPool?: string[]): string {
  const addrStr = String(instr.addr).padStart(4, '0');
  let operandStr = '';
  if (instr.arg1 !== undefined) {
    if (instr.op === Opcode.PUSH_STR && stringPool && typeof instr.arg1 === 'number') {
      operandStr = ` #${instr.arg1} (${JSON.stringify(stringPool[instr.arg1] ?? '')})`;
    } else {
      operandStr = ` ${instr.arg1}`;
    }
  }
  if (instr.arg2 !== undefined) {
    operandStr += `, ${instr.arg2}`;
  }
  const commentStr = instr.comment ? `  ; ${instr.comment}` : '';
  return `${addrStr}: ${instr.op.padEnd(13, ' ')}${operandStr}${commentStr}`;
}
