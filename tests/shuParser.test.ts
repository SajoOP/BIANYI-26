import { describe, expect, it } from 'vitest';
import { createEmptySprites, parseShu, serializeShu, ShuParseError } from '../src/cartridge/shuParser.ts';

describe('Formato .shu (shuParser)', () => {
  it('parsea correctamente un cartucho .shu completo con metadatos, código y sprites 8x8', () => {
    const raw = `__bianyi26__ 1.0
__meta__
title: Demo Test
author: Equipo BIANYI
description: Prueba de cartucho
__code__
let x: int = 10
fn _init()
  cls(0)
end
__gfx__
-- sprite 0
00111100
01777710
01788710
01777710
01777710
01777710
01777710
00111100
`;
    const cart = parseShu(raw);
    expect(cart.formatVersion).toBe('1.0');
    expect(cart.meta.title).toBe('Demo Test');
    expect(cart.meta.author).toBe('Equipo BIANYI');
    expect(cart.meta.description).toBe('Prueba de cartucho');
    expect(cart.code).toContain('let x: int = 10');
    expect(cart.code).toContain('fn _init()');
    expect(cart.sprites[0].slice(0, 8)).toEqual([0, 0, 1, 1, 1, 1, 0, 0]);
    expect(cart.sprites[0][2 * 8 + 3]).toBe(8);
  });

  it('conserva la integridad en ida y vuelta (serializeShu -> parseShu)', () => {
    const sprites = createEmptySprites(16);
    sprites[2][0] = 15;
    sprites[2][63] = 11;
    const original = {
      formatVersion: '1.0',
      meta: {
        title: 'Round Trip',
        author: 'UNAL',
        description: 'Cartucho simétrico',
        version: '1.0',
      },
      code: 'let score: int = 0\nfn _draw()\n  cls(1)\nend',
      sprites,
    };

    const text = serializeShu(original);
    const reparsed = parseShu(text);
    expect(reparsed.meta.title).toBe('Round Trip');
    expect(reparsed.code).toBe(original.code);
    expect(reparsed.sprites[2][0]).toBe(15);
    expect(reparsed.sprites[2][63]).toBe(11);
  });

  it('lanza ShuParseError ante encabezados inválidos o caracteres no hexadecimales', () => {
    expect(() => parseShu('invalido\n__code__\nlet a = 1')).toThrow(ShuParseError);
    expect(() =>
      parseShu('__bianyi26__ 1.0\n__code__\nlet a = 1\n__gfx__\n0011zz00'),
    ).toThrow(ShuParseError);
  });
});
