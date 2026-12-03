import snakeRaw from './snake.shu?raw';
import breakoutRaw from './breakout.shu?raw';
import pongRaw from './pong.shu?raw';
import optDemoRaw from './opt_demo.shu?raw';
import erroresDemoRaw from './errores_demo.shu?raw';
import invasoresRaw from './invasores.shu?raw';

export interface BuiltinCartridgeEntry {
  id: string;
  filename: string;
  raw: string;
}

export const BUILTIN_CARTRIDGES: BuiltinCartridgeEntry[] = [
  { id: 'snake', filename: 'snake.shu', raw: snakeRaw },
  { id: 'breakout', filename: 'breakout.shu', raw: breakoutRaw },
  { id: 'pong', filename: 'pong.shu', raw: pongRaw },
  { id: 'invasores', filename: 'invasores.shu', raw: invasoresRaw },
  { id: 'opt_demo', filename: 'opt_demo.shu', raw: optDemoRaw },
  { id: 'errores_demo', filename: 'errores_demo.shu', raw: erroresDemoRaw },
];

export const ERROR_SNIPPET_PRESETS: Array<{ label: string; description: string; code: string }> = [
  {
    label: '1. Léxico',
    description: 'Carácter ilegal (@), flotante malformado (3.) y cadena sin cerrar',
    code: `-- Prueba de Error Léxico (Fase 1)\nlet x: int = 3.\nlet bad: int = 10 @ 2\nlet msg: str = "sin cerrar\n`,
  },
  {
    label: '2. Sintáctico',
    description: 'Falta ":" en parámetro, paréntesis sin cerrar y falta "end"',
    code: `-- Prueba de Error Sintáctico (Fase 2)\nfn mover(dx int) -> int\n  let y = (1 + 2\n  return y\n`,
  },
  {
    label: '3. Tipos (str + int)',
    description: 'Rechazo de str + int y condición no booleana en if',
    code: `-- Prueba de Error Semántico de Tipos (Fase 3)\nlet s: str = "Puntos: " + 10\nfn check()\n  if 123\n    cls(0)\n  end\nend\n`,
  },
  {
    label: '4. Break fuera',
    description: 'Etiqueta break/continue fuera de ciclo while/for',
    code: `-- Prueba de Error de Etiquetas y Ámbitos (Fase 3)\nfn ilegal()\n  let a: int = 1\n  let a: int = 2\n  break\nend\n`,
  },
  {
    label: '5. Falta return',
    description: 'Función no-void sin retorno garantizado y código inalcanzable',
    code: `-- Prueba de Control de Flujo (Fase 3)\nfn parcial(x: int) -> int\n  if x > 0\n    return x\n    let muerto: int = 1\n  end\nend\n`,
  },
  {
    label: '6. Watchdog VM',
    description: 'Bucle infinito detenido por el watchdog de la VM',
    code: `-- Prueba de Watchdog en Tiempo de Ejecución\nfn _init()\n  let c: int = 0\n  while true do\n    c = c + 1\n  end\nend\n`,
  },
];
