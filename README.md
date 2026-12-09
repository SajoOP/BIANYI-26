# BIANYI 26 (编译器 26)

> Consola virtual minimalista estilo PICO-8 (`128×128` píxeles, 16 colores, formato de cartuchos `.shu`) impulsada por su propio lenguaje estáticamente tipado (**`BianScript`**), un **compilador completo de 5 fases construido desde cero** en TypeScript, un **optimizador sobre AST/TAC/CFG**, y una **Máquina Virtual (VM) de pila**.

**Equipo — Universidad Nacional de Colombia (Compiladores 2026-II):**
- Juan Luis Arteaga Mantovani
- Luis Rodrigo Rivera
- Juan Manuel Cristancho Alvarez

---

## Instalación y Ejecución

Requisitos: **Node.js ≥ 20** y **npm**.

```bash
# 1. Instalar dependencias
npm install

# 2. Iniciar entorno de desarrollo (Vite)
npm run dev

# 3. Ejecutar suite completa de pruebas unitarias (Vitest)
npm test

# 4. Verificar tipos TypeScript y compilar bundle de producción
npm run build
```

*(En Windows con políticas de ejecución restringidas en PowerShell, usar `npm.cmd` en lugar de `npm`.)*

---

## Arquitectura del Proyecto

```text
/src
  /cartridge/shuParser.ts     # Parser y serializador del formato nativo .shu (书)
  /compiler
    lexer.ts                  # Fase 1: RegEx, modelo AFD conceptual y tokenizador (L:C)
    grammar.ts                # Fase 2a: GLC LL(1) y cálculo automático de FIRST y FOLLOW
    ast.ts                    # Nodos AST y AST Decorado con tipos e inferencia
    parser.ts                 # Fase 2b: Parser Recursivo Descendente LL(1) + Pratt Parsing
    semantic.ts               # Fase 3: Tabla de símbolos, tipos, etiquetas y flujo de control
    ir.ts                     # Fase 4: Generador TAC + Bloques Básicos y CFG
    optimizer.ts              # Extensión 1: Constant Folding, Propagation, Algebraic Simp., DCE
    codegen.ts                # Fase 5: Generador de Bytecode de pila para BIANYI 26
    pipeline.ts               # Orquestador unificado con comparativa sin/con optimización
  /vm
    opcodes.ts                # Set de instrucciones ISA de BIANYI 26
    vm.ts                     # Máquina Virtual de pila, heap de arreglos, watchdog y modo STEP
  /console/hardware.ts        # Framebuffer 128x128, paleta 16 colores, fuente 4x6, 6 botones
  /cartridges                 # snake.shu, breakout.shu, pong.shu, opt_demo.shu, errores_demo.shu
  /ui                         # Carcasa consola, Editor .shu, Editor Sprites 8x8, Inspector 5 Fases
/tests                        # 8 suites de pruebas unitarias e integración en Vitest
/docs                         # REPORTE_TECNICO.md, reporte_tecnico.tex, GUION_VIDEO.md
```

---

## Formato Nativo de Cartucho `.shu` (书, "libro")

Cada cartucho `.shu` empaqueta metadatos, código `BianScript` y matriz hexadecimal de sprites `8×8` (índices `0–f`):

```text
__bianyi26__ 1.0
__meta__
title: Snake 26
author: Equipo BIANYI
description: Clasico arcade en BianScript
__code__
-- Codigo fuente en BianScript
__gfx__
-- Matriz hexadecimal de sprites 8x8 (paleta 0-f)
-- sprite 0
0bbbbbb0
...
```

La interfaz permite **Importar `.shu`** desde disco y **Exportar `.shu`** preservando las ediciones realizadas en el editor de código, metadatos y editor de sprites `8×8`.

---

## Especificación Léxica de `BianScript` (Expresiones Regulares)

| ID | Categoría | Expresión Regular | Notas |
|---|---|---|---|
| R1 | Espacios | `[ \t\r\n]+` | Actualiza línea y columna |
| R2 | Comentario | `--[^\n]*` | Desambiguado frente a `-` y `->` |
| R3 | Palabras reservadas | `let\|fn\|return\|if\|elif\|else\|while\|for\|do\|end\|break\|continue\|new\|int\|float\|bool\|str\|void\|and\|or\|not\|true\|false` | Prioridad sobre `IDENT` |
| R4 | Identificador | `[a-zA-Z_][a-zA-Z0-9_]*` | Nombres de variables/funciones |
| R5 | Literal flotante | `[0-9]+\.[0-9]+` | Maximal Munch sobre `INT_LIT` |
| R6 | Literal entero | `[0-9]+` | Entero base 10 |
| R7 | Literal cadena | `"([^"\\\n]\|\\["\\ntr])*"` | Soporta escapes `\n`, `\t`, `\r`, `\"`, `\\` |
| R8 | Flecha retorno | `->` | Prioridad sobre `-` |
| R9 | Relacionales | `==\|!=\|<=\|>=\|<\|>` | Maximal Munch de 2 caracteres |
| R10 | Aritméticos | `\+\|-\|\*\|/\|%` | División entera truncada para `int/int` |
| R11 | Delimitadores | `=\|\(\|\)\|\[\|\]\|:\|,` | Asignación y puntuación |

---

## Gramática Libre de Contexto (GLC LL(1) sin recursión por la izquierda)

```ebnf
Program       -> TopItemList $
TopItemList   -> TopItem TopItemList | ε
TopItem       -> FnDecl | Stmt

FnDecl        -> 'fn' IDENT '(' ParamListOpt ')' ReturnTypeOpt Block 'end'
ParamListOpt  -> Param ParamListTail | ε
ParamListTail -> ',' Param ParamListTail | ε
Param         -> IDENT ':' Type
ReturnTypeOpt -> '->' Type | ε

Type          -> BaseType ArraySuffixOpt
BaseType      -> 'int' | 'float' | 'bool' | 'str' | 'void'
ArraySuffixOpt-> '[' ']' | ε

Block         -> StmtList
StmtList      -> Stmt StmtList | ε
Stmt          -> VarDecl | IfStmt | WhileStmt | ForStmt | ReturnStmt | BreakStmt | ContinueStmt | IdentStmt

VarDecl       -> 'let' IDENT TypeAnnotOpt '=' Expr
TypeAnnotOpt  -> ':' Type | ε
IfStmt        -> 'if' Expr Block ElifList ElseOpt 'end'
ElifList      -> 'elif' Expr Block ElifList | ε
ElseOpt       -> 'else' Block | ε
WhileStmt     -> 'while' Expr 'do' Block 'end'
ForStmt       -> 'for' IDENT TypeAnnotOpt '=' Expr ',' Expr ForStepOpt 'do' Block 'end'
ForStepOpt    -> ',' Expr | ε
ReturnStmt    -> 'return' ExprOpt
ExprOpt       -> Expr | ε
BreakStmt     -> 'break'
ContinueStmt  -> 'continue'

IdentStmt     -> IDENT IdentStmtTail
IdentStmtTail -> '=' Expr | '[' Expr ']' '=' Expr | '(' ArgListOpt ')'
ArgListOpt    -> Expr ArgListTail | ε
ArgListTail   -> ',' Expr ArgListTail | ε

Expr          -> OrExpr
OrExpr        -> AndExpr OrTail
OrTail        -> 'or' AndExpr OrTail | ε
AndExpr       -> NotExpr AndTail
AndTail       -> 'and' NotExpr AndTail | ε
NotExpr       -> 'not' NotExpr | CmpExpr
CmpExpr       -> AddExpr CmpTail
CmpTail       -> CmpOp AddExpr | ε
CmpOp         -> '==' | '!=' | '<' | '<=' | '>' | '>='
AddExpr       -> MulExpr AddTail
AddTail       -> ('+' | '-') MulExpr AddTail | ε
MulExpr       -> UnaryExpr MulTail
MulTail       -> ('*' | '/' | '%') UnaryExpr MulTail | ε
UnaryExpr     -> '-' UnaryExpr | PostfixExpr
PostfixExpr   -> Primary PostfixTail
PostfixTail   -> '(' ArgListOpt ')' PostfixTail | '[' Expr ']' PostfixTail | ε
Primary       -> INT_LIT | FLOAT_LIT | STR_LIT | 'true' | 'false' | IDENT | '(' Expr ')' | 'new' BaseType '[' Expr ']'
```

Nota de semántica de bucles: `for i: int = inicio, limite [, paso] do ... end` utiliza intervalo semiabierto `[inicio, limite)` (`i < limite` con paso positivo, `i > limite` con paso negativo), facilitando la indexación segura sobre arreglos base 0 (`new int[64]`).

---

## Referencia de Syscalls Nativas

| Syscall | Firma tipada | Descripción |
|---|---|---|
| `cls` | `cls(col: int) -> void` | Limpia el framebuffer `128×128` con color `0..15` |
| `pset` | `pset(x: int, y: int, col: int) -> void` | Dibuja un píxel en `(x, y)` |
| `pget` | `pget(x: int, y: int) -> int` | Lee el índice de paleta del píxel `(x, y)` |
| `rect` | `rect(x: int, y: int, w: int, h: int, col: int) -> void` | Dibuja contorno rectangular |
| `rectfill` | `rectfill(x: int, y: int, w: int, h: int, col: int) -> void` | Dibuja rectángulo relleno |
| `circ` | `circ(x: int, y: int, r: int, col: int) -> void` | Dibuja circunferencia (Bresenham) |
| `circfill` | `circfill(x: int, y: int, r: int, col: int) -> void` | Dibuja círculo relleno |
| `line` | `line(x0: int, y0: int, x1: int, y1: int, col: int) -> void` | Dibuja línea recta |
| `spr` | `spr(id: int, x: int, y: int) -> void` | Dibuja sprite `8×8` (el color `0` es transparente) |
| `print` | `print(s: str, x: int, y: int, col: int) -> void` | Renderiza texto con fuente bitmap `4×6` |
| `btn` | `btn(id: int) -> bool` | Estado mantenido (`0:Izq, 1:Der, 2:Arr, 3:Abj, 4:Z, 5:X`) |
| `btnp` | `btnp(id: int) -> bool` | Pulsación por flanco (edge-triggered) |
| `rnd` | `rnd(max: float) -> float` | Número pseudoaleatorio en `[0, max)` |
| `flr` | `flr(n: float) -> int` | Truncamiento entero hacia abajo (`Math.floor`) |
| `abs` | `abs(n: int \| float) -> int \| float` | Valor absoluto polimórfico |
| `min` | `min(a: num, b: num) -> num` | Mínimo entre dos números |
| `max` | `max(a: num, b: num) -> num` | Máximo entre dos números |
| `tostr` | `tostr(v: int \| float \| bool \| str) -> str` | Conversión explícita a cadena (sin violar `str + int` prohibido) |
| `len` | `len(x: T[] \| str) -> int` | Longitud de un arreglo o cadena |
| `overlaps` | `overlaps(x1: float, y1: float, w1: float, h1: float, x2: float, y2: float, w2: float, h2: float) -> bool` | Comprueba si dos rectángulos axis-aligned se superponen; tocar bordes no cuenta |
| `offscreen` | `offscreen(x: float, y: float, w: float, h: float) -> bool` | Comprueba si el rectángulo está completamente fuera de la pantalla `128×128`; si solo cruza un borde, devuelve `false` |
| `random_int` | `random_int(min: int, max: int) -> int` | Entero pseudoaleatorio en `[min, max]` (ambos extremos incluidos); requiere `min <= max` |

---

## Cartuchos `.shu` Incluidos

1. **`snake.shu`**: Juego Snake completo con tablero `16×14`, crecimiento con arreglos `int[]`, colisiones, puntaje y sprites `8×8`.
2. **`breakout.shu`**: Juego Breakout con matriz destructible `8×5`, física en `float`, vidas, sprites y rebote angular.
3. **`pong.shu`**: Pong clásico contra IA con aceleración progresiva y marcador.
4. **`opt_demo.shu`**: Caso demostrativo de *Constant Folding*, *Constant Propagation*, *Algebraic Simplification* y eliminación de bloques muertos en CFG (`-67.7%` de bytecode).
5. **`errores_demo.shu`**: Banco de pruebas de errores léxicos, sintácticos y semánticos (`str + int`, condición no `bool`, `break` fuera de ciclo, retorno incompleto y código inalcanzable).
