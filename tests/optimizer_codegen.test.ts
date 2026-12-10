import { describe, expect, it } from 'vitest';
import { compileBianScript } from '../src/compiler/pipeline.ts';
import { VirtualHardware } from '../src/console/hardware.ts';
import { BianVM } from '../src/vm/vm.ts';

describe('Fases 4 y 5: IR (TAC + CFG), Optimizador y Codegen', () => {
  it('aplica Constant Folding, Constant Propagation, Algebraic Simplification y Dead Block Elimination', () => {
    const code = `
fn demo(x: int) -> int
  let a: int = 2 + 3 * 4
  let b: int = a + 0
  let c: int = b * 1
  let d: int = x * 0
  if 10 < 5
    return 999
  else
    return c + d
  end
end
`;
    const res = compileBianScript(code, true);
    expect(res.success).toBe(true);
    expect(res.optimizationResult).not.toBeNull();
    const m = res.optimizationResult!.metrics;

    expect(m.constantFolds).toBeGreaterThanOrEqual(2);
    expect(m.constantPropagations).toBeGreaterThanOrEqual(2);
    expect(m.algebraicSimplifications).toBeGreaterThanOrEqual(1);
    expect(m.deadBlocksRemoved).toBeGreaterThanOrEqual(1);
    expect(m.tacAfter).toBeLessThan(m.tacBefore);
    expect(res.bytecodeMetrics!.after).toBeLessThan(res.bytecodeMetrics!.before);

    // Equivalencia semántica: sin optimizar y optimizado deben retornar exactamente 14
    const hw1 = new VirtualHardware();
    const vmUnopt = new BianVM(res.unoptimizedBytecode!, hw1);
    const r1 = vmUnopt.callFunction('demo', [77]);

    const hw2 = new VirtualHardware();
    const vmOpt = new BianVM(res.optimizedBytecode!, hw2);
    const r2 = vmOpt.callFunction('demo', [77]);

    expect(r1).toBe(14);
    expect(r2).toBe(14);
  });

  it('preserva la semántica exacta de ciclos while y for sin plegar erróneamente contadores mutables', () => {
    const code = `
fn suma_n(n: int) -> int
  let acc: int = 0
  for i: int = 1, n + 1 do
    if i == 3
      continue
    end
    acc = acc + i
  end
  let k: int = 0
  while k < 3 do
    acc = acc + 10
    k = k + 1
  end
  return acc
end
`;
    const res = compileBianScript(code, true);
    expect(res.success).toBe(true);

    // 1 + 2 + 4 + 5 + 30 = 42
    const vmUnopt = new BianVM(res.unoptimizedBytecode!, new VirtualHardware());
    const vmOpt = new BianVM(res.optimizedBytecode!, new VirtualHardware());
    expect(vmUnopt.callFunction('suma_n', [5])).toBe(42);
    expect(vmOpt.callFunction('suma_n', [5])).toBe(42);
  });

  it('no propaga como constante globales mutables en ramas de control', () => {
    const code = `
let bullet_live: int = 0
let bullet_y: int = 0

fn update(fire: bool)
  if bullet_live == 0 and fire
    bullet_live = 1
  end
  if bullet_live == 1
    bullet_y = bullet_y + 1
  end
end

fn read_y() -> int
  return bullet_y
end
`;
    const res = compileBianScript(code, true);
    expect(res.success).toBe(true);

    const vmUnopt = new BianVM(res.unoptimizedBytecode!, new VirtualHardware());
    const vmOpt = new BianVM(res.optimizedBytecode!, new VirtualHardware());

    vmUnopt.runTopLevel();
    vmOpt.runTopLevel();
    vmUnopt.callFunction('update', [false]);
    vmOpt.callFunction('update', [false]);

    expect(vmUnopt.callFunction('read_y')).toBe(0);
    expect(vmOpt.callFunction('read_y')).toBe(0);
  });
});
