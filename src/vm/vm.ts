/**
 * Máquina Virtual (VM) de pila para ejecutar el Bytecode de BIANYI 26.
 *
 * Características:
 * - Pila de operandos y pila de marcos de activación (CallFrames).
 * - Heap para arreglos tipados con verificación de límites.
 * - Watchdog contra bucles infinitos (`maxSteps`).
 * - Modo de ejecución continua y modo paso a paso (`step()`) con inspección en vivo.
 */

import { VirtualHardware } from '../console/hardware.ts';
import { BytecodeInstruction, BytecodeProgram, Opcode } from './opcodes.ts';

export interface VMArray {
  kind: 'array';
  elemType: string;
  data: VMValue[];
}

export type VMValue = number | boolean | string | VMArray | null;

export interface CallFrame {
  fnIndex: number;
  fnName: string;
  returnIp: number;
  locals: VMValue[];
}

export interface VMSnapshot {
  ip: number;
  currentInstruction: BytecodeInstruction | null;
  currentLine: number;
  currentFunction: string;
  stack: VMValue[];
  callStack: Array<{ fnName: string; returnIp: number; locals: VMValue[] }>;
  globals: VMValue[];
  stepCount: number;
  totalStepsExecuted: number;
  halted: boolean;
  error: string | null;
}

export function isVMArray(val: VMValue): val is VMArray {
  return typeof val === 'object' && val !== null && 'kind' in val && val.kind === 'array';
}

export function formatVMValue(val: VMValue): string {
  if (val === null) return 'void';
  if (isVMArray(val)) return `${val.elemType}[${val.data.length}]`;
  if (typeof val === 'string') return JSON.stringify(val);
  return String(val);
}

export class BianVM {
  private readonly program: BytecodeProgram;
  private readonly hardware: VirtualHardware;
  private readonly maxStepsPerCall: number;

  private ip = 0;
  private stack: VMValue[] = [];
  private callStack: CallFrame[] = [];
  private globals: VMValue[] = [];
  private stepCount = 0;
  private totalStepsExecuted = 0;
  private halted = true;
  private error: string | null = null;

  constructor(
    program: BytecodeProgram,
    hardware: VirtualHardware,
    maxStepsPerCall = 200_000,
  ) {
    this.program = program;
    this.hardware = hardware;
    this.maxStepsPerCall = maxStepsPerCall;
    this.resetMemory();
  }

  resetMemory(): void {
    this.globals = new Array<VMValue>(this.program.globalCount).fill(0);
    this.stack = [];
    this.callStack = [];
    this.ip = this.program.entryAddr;
    this.stepCount = 0;
    this.totalStepsExecuted = 0;
    this.halted = true;
    this.error = null;
  }

  hasFunction(name: string): boolean {
    return Object.prototype.hasOwnProperty.call(this.program.functionIndexByName, name);
  }

  getError(): string | null {
    return this.error;
  }

  isHalted(): boolean {
    return this.halted;
  }

  getGlobals(): VMValue[] {
    return [...this.globals];
  }

  /** Prepara la ejecución paso a paso (STEP) o completa de una función por nombre. */
  prepareCall(fnName: string, args: VMValue[] = []): boolean {
    const fnIdx = this.program.functionIndexByName[fnName];
    if (fnIdx === undefined) {
      return false;
    }
    const fnInfo = this.program.functions[fnIdx];
    const locals = new Array<VMValue>(fnInfo.localCount).fill(0);
    for (let i = 0; i < Math.min(args.length, fnInfo.arity); i++) {
      locals[i] = args[i];
    }

    this.stack = [];
    this.callStack = [
      {
        fnIndex: fnIdx,
        fnName: fnInfo.name,
        returnIp: -1,
        locals,
      },
    ];
    this.ip = fnInfo.entryAddr;
    this.stepCount = 0;
    this.halted = false;
    this.error = null;
    return true;
  }

  callFunction(fnName: string, args: VMValue[] = []): VMValue {
    if (!this.prepareCall(fnName, args)) {
      return null;
    }
    return this.runUntilHalt();
  }

  runTopLevel(): void {
    if (this.hasFunction('__top__')) {
      this.callFunction('__top__');
    }
  }

  boot(): void {
    this.resetMemory();
    this.runTopLevel();
    if (!this.error && this.hasFunction('_init')) {
      this.callFunction('_init');
    }
  }

  tickFrame(): void {
    if (this.error) return;
    if (this.hasFunction('_update')) {
      this.callFunction('_update');
    }
    this.hardware.endInputFrame();
    if (!this.error && this.hasFunction('_draw')) {
      this.callFunction('_draw');
    }
  }

  runUntilHalt(): VMValue {
    while (!this.halted && !this.error) {
      this.step();
    }
    return this.stack.length > 0 ? this.stack[this.stack.length - 1] : null;
  }

  private fail(msg: string, line = 0): void {
    const fn = this.callStack.length > 0 ? this.callStack[this.callStack.length - 1].fnName : '<vm>';
    this.error = `[Error de Ejecución L${line} en ${fn}]: ${msg}`;
    this.halted = true;
  }

  private pop(): VMValue {
    if (this.stack.length === 0) {
      this.fail('Subdesbordamiento de pila de operandos');
      return 0;
    }
    return this.stack.pop()!;
  }

  step(): boolean {
    if (this.halted || this.error) return false;

    if (this.stepCount >= this.maxStepsPerCall) {
      const curInstr = this.program.instructions[this.ip];
      this.fail(
        `Watchdog activado: límite de ${this.maxStepsPerCall} instrucciones excedido (posible bucle infinito)`,
        curInstr?.line ?? 0,
      );
      return false;
    }

    if (this.ip < 0 || this.ip >= this.program.instructions.length) {
      this.halted = true;
      return false;
    }

    const instr = this.program.instructions[this.ip];
    const frame = this.callStack[this.callStack.length - 1];
    this.stepCount++;
    this.totalStepsExecuted++;
    this.ip++;

    switch (instr.op) {
      case Opcode.PUSH_INT:
        this.stack.push(Math.trunc(Number(instr.arg1 ?? 0)));
        break;
      case Opcode.PUSH_FLOAT:
        this.stack.push(Number(instr.arg1 ?? 0));
        break;
      case Opcode.PUSH_BOOL:
        this.stack.push(Boolean(instr.arg1));
        break;
      case Opcode.PUSH_STR: {
        const poolIdx = Number(instr.arg1 ?? 0);
        this.stack.push(this.program.stringPool[poolIdx] ?? '');
        break;
      }
      case Opcode.PUSH_VOID:
        this.stack.push(null);
        break;
      case Opcode.POP:
        if (this.stack.length > 0) this.stack.pop();
        break;
      case Opcode.DUP: {
        const top = this.stack[this.stack.length - 1] ?? null;
        this.stack.push(top);
        break;
      }

      case Opcode.LOAD_GLOBAL: {
        const slot = Number(instr.arg1 ?? 0);
        this.stack.push(this.globals[slot] ?? 0);
        break;
      }
      case Opcode.STORE_GLOBAL: {
        const slot = Number(instr.arg1 ?? 0);
        this.globals[slot] = this.pop();
        break;
      }
      case Opcode.LOAD_LOCAL: {
        const slot = Number(instr.arg1 ?? 0);
        this.stack.push(frame ? frame.locals[slot] ?? 0 : 0);
        break;
      }
      case Opcode.STORE_LOCAL: {
        const slot = Number(instr.arg1 ?? 0);
        const val = this.pop();
        if (frame) frame.locals[slot] = val;
        break;
      }

      case Opcode.NEW_ARRAY: {
        const size = Math.trunc(Number(this.pop()));
        if (size < 0 || size > 65536) {
          this.fail(`Tamaño de arreglo inválido: ${size}`, instr.line);
          return false;
        }
        const elemType = String(instr.arg1 ?? 'int');
        const defaultVal: VMValue =
          elemType === 'bool' ? false : elemType === 'str' ? '' : 0;
        const data = new Array<VMValue>(size).fill(defaultVal);
        this.stack.push({ kind: 'array', elemType, data });
        break;
      }
      case Opcode.ARRAY_GET: {
        const idx = Math.trunc(Number(this.pop()));
        const arr = this.pop();
        if (!isVMArray(arr)) {
          this.fail('Intento de indexar un valor que no es arreglo', instr.line);
          return false;
        }
        if (idx < 0 || idx >= arr.data.length) {
          this.fail(`Índice fuera de rango: ${idx} (tamaño ${arr.data.length})`, instr.line);
          return false;
        }
        this.stack.push(arr.data[idx]);
        break;
      }
      case Opcode.ARRAY_SET: {
        const val = this.pop();
        const idx = Math.trunc(Number(this.pop()));
        const arr = this.pop();
        if (!isVMArray(arr)) {
          this.fail('Intento de asignar en un valor que no es arreglo', instr.line);
          return false;
        }
        if (idx < 0 || idx >= arr.data.length) {
          this.fail(`Índice de escritura fuera de rango: ${idx} (tamaño ${arr.data.length})`, instr.line);
          return false;
        }
        arr.data[idx] = val;
        break;
      }

      case Opcode.ADD_INT: {
        const b = Math.trunc(Number(this.pop()));
        const a = Math.trunc(Number(this.pop()));
        this.stack.push(Math.trunc(a + b));
        break;
      }
      case Opcode.SUB_INT: {
        const b = Math.trunc(Number(this.pop()));
        const a = Math.trunc(Number(this.pop()));
        this.stack.push(Math.trunc(a - b));
        break;
      }
      case Opcode.MUL_INT: {
        const b = Math.trunc(Number(this.pop()));
        const a = Math.trunc(Number(this.pop()));
        this.stack.push(Math.trunc(a * b));
        break;
      }
      case Opcode.DIV_INT: {
        const b = Math.trunc(Number(this.pop()));
        const a = Math.trunc(Number(this.pop()));
        if (b === 0) {
          this.fail('División entera por cero', instr.line);
          return false;
        }
        this.stack.push(Math.trunc(a / b));
        break;
      }
      case Opcode.MOD_INT: {
        const b = Math.trunc(Number(this.pop()));
        const a = Math.trunc(Number(this.pop()));
        if (b === 0) {
          this.fail('Módulo entero por cero', instr.line);
          return false;
        }
        this.stack.push(a % b);
        break;
      }
      case Opcode.NEG_INT: {
        const a = Math.trunc(Number(this.pop()));
        this.stack.push(-a);
        break;
      }

      case Opcode.ADD_FLOAT: {
        const b = Number(this.pop());
        const a = Number(this.pop());
        this.stack.push(a + b);
        break;
      }
      case Opcode.SUB_FLOAT: {
        const b = Number(this.pop());
        const a = Number(this.pop());
        this.stack.push(a - b);
        break;
      }
      case Opcode.MUL_FLOAT: {
        const b = Number(this.pop());
        const a = Number(this.pop());
        this.stack.push(a * b);
        break;
      }
      case Opcode.DIV_FLOAT: {
        const b = Number(this.pop());
        const a = Number(this.pop());
        if (b === 0) {
          this.fail('División flotante por cero', instr.line);
          return false;
        }
        this.stack.push(a / b);
        break;
      }
      case Opcode.NEG_FLOAT: {
        this.stack.push(-Number(this.pop()));
        break;
      }

      case Opcode.CONCAT_STR: {
        const b = String(this.pop());
        const a = String(this.pop());
        this.stack.push(a + b);
        break;
      }
      case Opcode.INT_TO_FLOAT: {
        this.stack.push(Number(this.pop()));
        break;
      }

      case Opcode.CMP_EQ: {
        const b = this.pop();
        const a = this.pop();
        this.stack.push(a === b);
        break;
      }
      case Opcode.CMP_NEQ: {
        const b = this.pop();
        const a = this.pop();
        this.stack.push(a !== b);
        break;
      }
      case Opcode.CMP_LT: {
        const b = Number(this.pop());
        const a = Number(this.pop());
        this.stack.push(a < b);
        break;
      }
      case Opcode.CMP_LE: {
        const b = Number(this.pop());
        const a = Number(this.pop());
        this.stack.push(a <= b);
        break;
      }
      case Opcode.CMP_GT: {
        const b = Number(this.pop());
        const a = Number(this.pop());
        this.stack.push(a > b);
        break;
      }
      case Opcode.CMP_GE: {
        const b = Number(this.pop());
        const a = Number(this.pop());
        this.stack.push(a >= b);
        break;
      }

      case Opcode.AND: {
        const b = Boolean(this.pop());
        const a = Boolean(this.pop());
        this.stack.push(a && b);
        break;
      }
      case Opcode.OR: {
        const b = Boolean(this.pop());
        const a = Boolean(this.pop());
        this.stack.push(a || b);
        break;
      }
      case Opcode.NOT: {
        this.stack.push(!Boolean(this.pop()));
        break;
      }

      case Opcode.JMP: {
        this.ip = Number(instr.arg1 ?? 0);
        break;
      }
      case Opcode.JMP_IF_FALSE: {
        const cond = Boolean(this.pop());
        if (!cond) {
          this.ip = Number(instr.arg1 ?? 0);
        }
        break;
      }
      case Opcode.JMP_IF_TRUE: {
        const cond = Boolean(this.pop());
        if (cond) {
          this.ip = Number(instr.arg1 ?? 0);
        }
        break;
      }

      case Opcode.CALL: {
        const fnIdx = Number(instr.arg1 ?? 0);
        const arity = Number(instr.arg2 ?? 0);
        const fnInfo = this.program.functions[fnIdx];
        if (!fnInfo) {
          this.fail(`Índice de función inválido: ${fnIdx}`, instr.line);
          return false;
        }
        if (this.callStack.length >= 256) {
          this.fail('Desbordamiento de pila de llamadas (stack overflow)', instr.line);
          return false;
        }
        const newLocals = new Array<VMValue>(fnInfo.localCount).fill(0);
        for (let i = arity - 1; i >= 0; i--) {
          newLocals[i] = this.pop();
        }
        this.callStack.push({
          fnIndex: fnIdx,
          fnName: fnInfo.name,
          returnIp: this.ip,
          locals: newLocals,
        });
        this.ip = fnInfo.entryAddr;
        break;
      }

      case Opcode.RET: {
        const popped = this.callStack.pop();
        if (!popped || popped.returnIp === -1) {
          this.halted = true;
          return false;
        }
        this.ip = popped.returnIp;
        break;
      }

      case Opcode.SYSCALL: {
        const sysId = Number(instr.arg1 ?? 0);
        const arity = Number(instr.arg2 ?? 0);
        this.execSyscall(sysId, arity, instr.line);
        break;
      }

      case Opcode.HALT:
        this.halted = true;
        return false;
    }

    return true;
  }

  private execSyscall(sysId: number, arity: number, line: number): void {
    const args = new Array<VMValue>(arity);
    for (let i = arity - 1; i >= 0; i--) {
      args[i] = this.pop();
    }

    switch (sysId) {
      case 0: // cls(col)
        this.hardware.cls(Number(args[0] ?? 0));
        break;
      case 1: // pset(x, y, col)
        this.hardware.pset(Number(args[0] ?? 0), Number(args[1] ?? 0), Number(args[2] ?? 0));
        break;
      case 2: // pget(x, y)
        this.stack.push(this.hardware.pget(Number(args[0] ?? 0), Number(args[1] ?? 0)));
        break;
      case 3: // rect(x, y, w, h, col)
        this.hardware.rect(
          Number(args[0] ?? 0),
          Number(args[1] ?? 0),
          Number(args[2] ?? 0),
          Number(args[3] ?? 0),
          Number(args[4] ?? 0),
        );
        break;
      case 4: // rectfill(x, y, w, h, col)
        this.hardware.rectfill(
          Number(args[0] ?? 0),
          Number(args[1] ?? 0),
          Number(args[2] ?? 0),
          Number(args[3] ?? 0),
          Number(args[4] ?? 0),
        );
        break;
      case 5: // circ(x, y, r, col)
        this.hardware.circ(
          Number(args[0] ?? 0),
          Number(args[1] ?? 0),
          Number(args[2] ?? 0),
          Number(args[3] ?? 0),
        );
        break;
      case 6: // circfill(x, y, r, col)
        this.hardware.circfill(
          Number(args[0] ?? 0),
          Number(args[1] ?? 0),
          Number(args[2] ?? 0),
          Number(args[3] ?? 0),
        );
        break;
      case 7: // line(x0, y0, x1, y1, col)
        this.hardware.line(
          Number(args[0] ?? 0),
          Number(args[1] ?? 0),
          Number(args[2] ?? 0),
          Number(args[3] ?? 0),
          Number(args[4] ?? 0),
        );
        break;
      case 8: // spr(id, x, y)
        this.hardware.spr(Number(args[0] ?? 0), Number(args[1] ?? 0), Number(args[2] ?? 0));
        break;
      case 9: // print(str, x, y, col)
        this.hardware.print(
          String(args[0] ?? ''),
          Number(args[1] ?? 0),
          Number(args[2] ?? 0),
          Number(args[3] ?? 0),
        );
        break;
      case 10: // btn(id)
        this.stack.push(this.hardware.btn(Number(args[0] ?? 0)));
        break;
      case 11: // btnp(id)
        this.stack.push(this.hardware.btnp(Number(args[0] ?? 0)));
        break;
      case 12: // rnd(max)
        this.stack.push(this.hardware.rnd(Number(args[0] ?? 1)));
        break;
      case 13: // flr(n)
        this.stack.push(Math.floor(Number(args[0] ?? 0)));
        break;
      case 14: // abs(n)
        this.stack.push(Math.abs(Number(args[0] ?? 0)));
        break;
      case 15: // min(a, b)
        this.stack.push(Math.min(Number(args[0] ?? 0), Number(args[1] ?? 0)));
        break;
      case 16: // max(a, b)
        this.stack.push(Math.max(Number(args[0] ?? 0), Number(args[1] ?? 0)));
        break;
      case 17: // tostr(val)
        this.stack.push(String(args[0] ?? ''));
        break;
      case 18: {
        // len(arr | str)
        const v = args[0];
        if (isVMArray(v)) this.stack.push(v.data.length);
        else if (typeof v === 'string') this.stack.push(v.length);
        else {
          this.fail("Syscall 'len' recibió un tipo no medible", line);
        }
        break;
      }
      case 19: {
        const [x1, y1, w1, h1, x2, y2, w2, h2] = args.map(Number);
        this.stack.push(x1 < x2 + w2 && x1 + w1 > x2 && y1 < y2 + h2 && y1 + h1 > y2);
        break;
      }
      case 20: {
        const [x, y, w, h] = args.map(Number);
        this.stack.push(
          x + w <= 0 || y + h <= 0 || x >= this.hardware.width || y >= this.hardware.height,
        );
        break;
      }
      case 21: {
        const min = Math.trunc(Number(args[0]));
        const max = Math.trunc(Number(args[1]));
        if (min > max) {
          this.fail("Syscall 'random_int' requiere min <= max", line);
          break;
        }
        this.stack.push(min + Math.floor(this.hardware.rnd(max - min + 1)));
        break;
      }
      default:
        this.fail(`Syscall desconocida id=${sysId}`, line);
    }
  }

  getSnapshot(): VMSnapshot {
    const instr =
      this.ip >= 0 && this.ip < this.program.instructions.length
        ? this.program.instructions[this.ip]
        : null;
    const topFrame = this.callStack[this.callStack.length - 1];
    return {
      ip: this.ip,
      currentInstruction: instr,
      currentLine: instr?.line ?? 0,
      currentFunction: topFrame?.fnName ?? (this.halted ? 'HALTED' : '<none>'),
      stack: [...this.stack],
      callStack: this.callStack.map((f) => ({
        fnName: f.fnName,
        returnIp: f.returnIp,
        locals: [...f.locals],
      })),
      globals: [...this.globals],
      stepCount: this.stepCount,
      totalStepsExecuted: this.totalStepsExecuted,
      halted: this.halted,
      error: this.error,
    };
  }
}
