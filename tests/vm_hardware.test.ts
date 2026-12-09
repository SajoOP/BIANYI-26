import { describe, expect, it } from 'vitest';
import { compileBianScript } from '../src/compiler/pipeline.ts';
import { createEmptySprites } from '../src/cartridge/shuParser.ts';
import { VirtualHardware } from '../src/console/hardware.ts';
import { BianVM } from '../src/vm/vm.ts';

describe('Máquina Virtual (VM) y Hardware Virtual 128x128', () => {
  it('ejecuta recursión, arreglos, syscalls gráficas y entrada de botones', () => {
    const code = `
let buf: int[] = new int[4]
fn fact(n: int) -> int
  if n <= 1
    return 1
  end
  return n * fact(n - 1)
end

fn _init()
  buf[0] = fact(5)
  cls(1)
  rectfill(10, 10, 8, 8, 8)
  circfill(40, 40, 4, 11)
  line(0, 0, 5, 5, 7)
  spr(0, 20, 20)
  print("OK " + tostr(buf[0]), 2, 2, 7)
end

fn _update()
  if btnp(4)
    pset(0, 0, 10)
  end
end
`;
    const res = compileBianScript(code, true);
    expect(res.success).toBe(true);

    const sprites = createEmptySprites(4);
    sprites[0][0] = 9;
    const hw = new VirtualHardware(42);
    hw.setSprites(sprites);

    const vm = new BianVM(res.activeBytecode!, hw);
    vm.boot();
    expect(vm.getError()).toBeNull();

    expect(hw.pget(12, 12)).toBe(8);
    expect(hw.pget(40, 40)).toBe(11);
    expect(hw.pget(3, 3)).toBe(7);
    expect(hw.pget(20, 20)).toBe(9);
    expect(hw.printHistory).toContain('OK 120');

    hw.setButton(4, true);
    vm.tickFrame();
    expect(hw.pget(0, 0)).toBe(10);
  });

  it('activa el watchdog ante bucles infinitos y detecta errores en tiempo de ejecución', () => {
    const loopCode = `
fn _init()
  let x: int = 0
  while true do
    x = x + 1
  end
end
`;
    const res = compileBianScript(loopCode, true);
    expect(res.success).toBe(true);
    const vm = new BianVM(res.activeBytecode!, new VirtualHardware(), 500);
    vm.boot();
    expect(vm.getError()).toContain('Watchdog');
  });

  it('detecta superposición de rectángulos y excluye el contacto entre bordes', () => {
    const code = `
fn overlaps_test(x1: float, y1: float, w1: float, h1: float, x2: float, y2: float, w2: float, h2: float) -> bool
  return overlaps(x1, y1, w1, h1, x2, y2, w2, h2)
end

fn overlaps_int_args() -> bool
  return overlaps(0, 0, 10, 10, 9, 9, 2, 2)
end
`;
    const res = compileBianScript(code, true);
    expect(res.success).toBe(true);

    const vm = new BianVM(res.activeBytecode!, new VirtualHardware());
    expect(vm.callFunction('overlaps_test', [0, 0, 10, 10, 9, 9, 2, 2])).toBe(true);
    expect(vm.callFunction('overlaps_test', [0, 0, 10, 10, 10, 0, 4, 4])).toBe(false);
    expect(vm.callFunction('overlaps_test', [0, 0, 10, 10, 20, 0, 4, 4])).toBe(false);
    expect(vm.callFunction('overlaps_int_args')).toBe(true);
    expect(vm.getError()).toBeNull();
  });

  it('detecta rectángulos completamente fuera de pantalla', () => {
    const code = `
fn is_offscreen(x: float, y: float, w: float, h: float) -> bool
  return offscreen(x, y, w, h)
end
`;
    const res = compileBianScript(code, true);
    expect(res.success).toBe(true);

    const vm = new BianVM(res.activeBytecode!, new VirtualHardware());
    expect(vm.callFunction('is_offscreen', [0, 0, 8, 8])).toBe(false);
    expect(vm.callFunction('is_offscreen', [124, 0, 8, 8])).toBe(false);
    expect(vm.callFunction('is_offscreen', [128, 0, 8, 8])).toBe(true);
    expect(vm.callFunction('is_offscreen', [-8, 0, 8, 8])).toBe(true);
    expect(vm.callFunction('is_offscreen', [0, 128, 8, 8])).toBe(true);
    expect(vm.getError()).toBeNull();
  });

  it('genera enteros aleatorios con límites inclusivos y rechaza rangos invertidos', () => {
    const code = `
fn random_between(min: int, max: int) -> int
  return random_int(min, max)
end
`;
    const res = compileBianScript(code, true);
    expect(res.success).toBe(true);

    const vm = new BianVM(res.activeBytecode!, new VirtualHardware(0x80000000));
    expect(vm.callFunction('random_between', [0, 1])).toBe(1);
    for (let i = 0; i < 20; i++) {
      const value = vm.callFunction('random_between', [-3, 5]);
      expect(Number.isInteger(value)).toBe(true);
      expect(Number(value)).toBeGreaterThanOrEqual(-3);
      expect(Number(value)).toBeLessThanOrEqual(5);
    }
    expect(vm.callFunction('random_between', [4, 4])).toBe(4);
    expect(vm.getError()).toBeNull();

    const invalidVm = new BianVM(res.activeBytecode!, new VirtualHardware(42));
    expect(invalidVm.callFunction('random_between', [2, 1])).toBeNull();
    expect(invalidVm.getError()).toContain('requiere min <= max');
  });

  it('permite ejecución paso a paso (STEP) exponiendo la pila y el IP en vivo', () => {
    const code = `
fn suma(a: int, b: int) -> int
  return a + b
end
`;
    const res = compileBianScript(code, false);
    expect(res.success).toBe(true);
    const vm = new BianVM(res.activeBytecode!, new VirtualHardware());
    expect(vm.prepareCall('suma', [12, 30])).toBe(true);
    let steps = 0;
    while (!vm.isHalted() && steps < 200) {
      vm.step();
      steps++;
    }
    const snap = vm.getSnapshot();
    expect(snap.halted).toBe(true);
    expect(snap.stack[snap.stack.length - 1]).toBe(42);
  });
});
