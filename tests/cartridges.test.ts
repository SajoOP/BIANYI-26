import { describe, expect, it } from 'vitest';
import { parseShu } from '../src/cartridge/shuParser.ts';
import { BUILTIN_CARTRIDGES, ERROR_SNIPPET_PRESETS } from '../src/cartridges/index.ts';
import { compileBianScript } from '../src/compiler/pipeline.ts';
import { VirtualHardware } from '../src/console/hardware.ts';
import { BianVM } from '../src/vm/vm.ts';

describe('Validación de Cartuchos .shu precargados', () => {
  it('incluye los 5 cartuchos obligatorios y los parsea sin error', () => {
    const filenames = BUILTIN_CARTRIDGES.map((c) => c.filename);
    expect(filenames).toEqual([
      'snake.shu',
      'breakout.shu',
      'pong.shu',
      'opt_demo.shu',
      'errores_demo.shu',
    ]);
    for (const entry of BUILTIN_CARTRIDGES) {
      const cart = parseShu(entry.raw);
      expect(cart.meta.title.length).toBeGreaterThan(0);
      expect(cart.code.length).toBeGreaterThan(20);
    }
  });

  it('compila y ejecuta 30 cuadros sin errores en snake.shu, breakout.shu y pong.shu', () => {
    for (const id of ['snake', 'breakout', 'pong']) {
      const entry = BUILTIN_CARTRIDGES.find((c) => c.id === id)!;
      const cart = parseShu(entry.raw);

      for (const optimize of [false, true]) {
        const comp = compileBianScript(cart.code, optimize);
        expect(comp.errors, `${id}.shu (opt=${optimize}) errores`).toEqual([]);
        expect(comp.success).toBe(true);

        const hw = new VirtualHardware(1234);
        hw.setSprites(cart.sprites);
        const vm = new BianVM(comp.activeBytecode!, hw);
        vm.boot();
        expect(vm.getError()).toBeNull();

        // Simular interacciones de juego durante 30 cuadros
        for (let frame = 0; frame < 30; frame++) {
          if (id === 'breakout' && frame === 2) hw.setButton(4, true);
          else hw.setButton(4, false);
          if (frame % 7 === 0) hw.setButton(1, true);
          else hw.setButton(1, false);
          if (frame % 5 === 0) hw.setButton(2, true);
          else hw.setButton(2, false);

          vm.tickFrame();
          expect(vm.getError()).toBeNull();
        }

        // Debe haber contenido renderizado en el framebuffer
        let nonZeroPixels = 0;
        for (let i = 0; i < hw.framebuffer.length; i++) {
          if (hw.framebuffer[i] !== 0) nonZeroPixels++;
        }
        expect(nonZeroPixels).toBeGreaterThan(100);
      }
    }
  });

  it('conserva las vidas de invasores tras recibir un disparo', () => {
    const entry = BUILTIN_CARTRIDGES.find((c) => c.id === 'invasores')!;
    const cart = parseShu(entry.raw);
    const code = `${cart.code}
fn force_player_hit()
  enemy_bullet_live = 1
  enemy_bullet_x = player_x + 2.0
  enemy_bullet_y = 114.0
end

fn read_lives() -> int
  return lives
end
`;

    for (const optimize of [false, true]) {
      const comp = compileBianScript(code, optimize);
      expect(comp.success).toBe(true);

      const hw = new VirtualHardware(1234);
      const vm = new BianVM(comp.activeBytecode!, hw);
      vm.boot();
      vm.callFunction('force_player_hit');
      vm.tickFrame();

      expect(vm.getError()).toBeNull();
      expect(vm.callFunction('read_lives')).toBe(2);
      expect(hw.printHistory).toContain('VID:2');
    }
  });

  it('mantiene la misma pérdida de vidas en invasores con y sin optimizaciones', () => {
    const entry = BUILTIN_CARTRIDGES.find((c) => c.id === 'invasores')!;
    const cart = parseShu(entry.raw);
    const code = `${cart.code}
fn read_lives() -> int
  return lives
end
`;
    const lifeTimelines: number[][] = [];

    for (const optimize of [false, true]) {
      const comp = compileBianScript(code, optimize);
      expect(comp.success).toBe(true);

      const vm = new BianVM(comp.activeBytecode!, new VirtualHardware(1234));
      vm.boot();
      const timeline: number[] = [];
      for (let frame = 0; frame < 320; frame++) {
        vm.tickFrame();
        expect(vm.getError()).toBeNull();
        timeline.push(Number(vm.callFunction('read_lives')));
      }
      lifeTimelines.push(timeline);
    }

    expect(lifeTimelines[0]).toContain(2);
    expect(lifeTimelines[1]).toEqual(lifeTimelines[0]);
  });

  it('opt_demo.shu produce exactamente los mismos resultados (20 y 42) con reducciones medibles de TAC, bloques muertos y Bytecode', () => {
    const entry = BUILTIN_CARTRIDGES.find((c) => c.id === 'opt_demo')!;
    const cart = parseShu(entry.raw);
    const comp = compileBianScript(cart.code, true);
    expect(comp.success).toBe(true);
    expect(comp.optimizationResult).not.toBeNull();

    const m = comp.optimizationResult!.metrics;
    expect(m.tacEliminated).toBeGreaterThan(10);
    expect(m.deadBlocksRemoved).toBeGreaterThanOrEqual(2);
    expect(m.constantFolds).toBeGreaterThanOrEqual(3);
    expect(m.constantPropagations).toBeGreaterThanOrEqual(2);
    expect(m.algebraicSimplifications).toBeGreaterThanOrEqual(3);
    expect(comp.bytecodeMetrics!.reduced).toBeGreaterThan(15);

    const hwUnopt = new VirtualHardware();
    const vmUnopt = new BianVM(comp.unoptimizedBytecode!, hwUnopt);
    vmUnopt.boot();
    vmUnopt.tickFrame();

    const hwOpt = new VirtualHardware();
    const vmOpt = new BianVM(comp.optimizedBytecode!, hwOpt);
    vmOpt.boot();
    vmOpt.tickFrame();

    expect(hwUnopt.printHistory).toContain('CALCULO = 20');
    expect(hwUnopt.printHistory).toContain('RAMA    = 42');
    expect(hwOpt.printHistory).toContain('CALCULO = 20');
    expect(hwOpt.printHistory).toContain('RAMA    = 42');
  });

  it('errores_demo.shu y los presets de error detectan cada categoría esperada', () => {
    const entry = BUILTIN_CARTRIDGES.find((c) => c.id === 'errores_demo')!;
    const cart = parseShu(entry.raw);
    const comp = compileBianScript(cart.code, true);
    expect(comp.success).toBe(false);
    expect(comp.errors.length).toBeGreaterThanOrEqual(4);
    expect(comp.warnings.length).toBeGreaterThanOrEqual(1);

    // Verificar todos los presets interactivos
    const lexPreset = compileBianScript(ERROR_SNIPPET_PRESETS[0].code);
    expect(lexPreset.errors[0].phase).toBe('Léxico');

    const synPreset = compileBianScript(ERROR_SNIPPET_PRESETS[1].code);
    expect(synPreset.errors[0].phase).toBe('Sintáctico');

    const typePreset = compileBianScript(ERROR_SNIPPET_PRESETS[2].code);
    expect(typePreset.errors[0].phase).toBe('Semántico');

    const breakPreset = compileBianScript(ERROR_SNIPPET_PRESETS[3].code);
    expect(breakPreset.errors.some((e) => e.message.includes('break'))).toBe(true);

    const flowPreset = compileBianScript(ERROR_SNIPPET_PRESETS[4].code);
    expect(flowPreset.errors.some((e) => e.message.includes('rutas de ejecución'))).toBe(true);
    expect(flowPreset.warnings.some((w) => w.message.includes('inalcanzable'))).toBe(true);
  });
});
