# Reporte Técnico — BIANYI 26 (编译器 26)

**Proyecto Final — Compiladores 2026-II**  
**Universidad Nacional de Colombia**  
**Autores:** Juan Luis Arteaga Mantovani · Luis Rodrigo Rivera · Juan Manuel Cristancho Alvarez

---

## 1. Descripción del problema y de la aplicación de compiladores abordada

Los entornos educativos de programación creativa estilo *fantasy console* (como PICO-8) suelen apoyarse en intérpretes de lenguajes dinámicos cuya maquinaria interna permanece oculta para el usuario. Esto oculta los errores de tipos hasta el tiempo de ejecución e impide observar cómo un programa de alto nivel se transforma en código ejecutable.

**BIANYI 26** (*biān-yì* 编-译, "compilar y traducir") resuelve este problema diseñando desde cero una consola virtual minimalista (`128×128` píxeles, paleta fija de 16 colores, entrada de 6 botones y cartuchos en formato nativo `.shu` — *shū* 书, "libro") impulsada por su propio lenguaje imperativo estáticamente tipado (**`BianScript`**), un **compilador completo de 5 fases sin generadores externos** y una **Máquina Virtual (VM) basada en pila**.

A diferencia de una consola convencional, BIANYI 26 integra en la misma aplicación un **entorno de inspección de compilación en tiempo real** y un **pipeline de optimización sobre AST, Código de Tres Direcciones (TAC) y Grafo de Flujo de Control (CFG)** con comparativa interactiva antes/después, cubriendo las cinco unidades fundamentales de la teoría de compiladores:
1. Análisis Léxico mediante Expresiones Regulares y Autómata Finito Determinista (AFD).
2. Análisis Sintáctico con Gramática Libre de Contexto (GLC) LL(1), cálculo automático de conjuntos **FIRST/FOLLOW** y Pratt Parsing.
3. Análisis Semántico con tabla de símbolos jerárquica, verificación/inferencia de tipos, verificación de etiquetas (`break`/`continue`) y control de flujo de retorno.
4. Generación de Representación Intermedia (TAC) y construcción de Bloques Básicos y CFG.
5. Optimización iterativa sobre IR/CFG y Generación de Bytecode para Máquina Virtual de pila.

---

## 2. Arquitectura y decisiones principales de diseño

### 2.1 Pipeline general del sistema

El proyecto está implementado en **TypeScript estricto + Vite**, organizado en cuatro capas desacopladas (`src/cartridge/`, `src/compiler/`, `src/vm/`, `src/console/`, `src/ui/`). El orquestador `compileBianScript` (`src/compiler/pipeline.ts`) ejecuta secuencialmente todas las fases y conserva simultáneamente los artefactos **sin optimizar** y **optimizados** para permitir la comparación interactiva en vivo.

### 2.2 Formato de cartucho `.shu` y Hardware Virtual
- **Serializador/Deserializador (`src/cartridge/shuParser.ts`):** Empaqueta las secciones `__bianyi26__ 1.0`, `__meta__`, `__code__` y `__gfx__` (sprites `8×8` en dígitos hexadecimales `0–f`). Garantiza simetría `parseShu(serializeShu(c))` y validación estricta con reporte de línea (`ShuParseError`).
- **Hardware Virtual (`src/console/hardware.ts`):** Implementa un framebuffer `Uint8Array(128 × 128)`, la paleta fija de 16 colores, una fuente bitmap `4×6` (`3×5` glifos ASCII completos), una API de 22 syscalls nativas (`cls`, `pset`, `pget`, `rect`, `rectfill`, `circ`, `circfill`, `line`, `spr`, `print`, `btn`, `btnp`, `rnd`, `flr`, `abs`, `min`, `max`, `tostr`, `len`, `overlaps`, `offscreen` y `random_int`) y manejo de botones con *edge-latching* para `btnp`.

### 2.3 Análisis Léxico (`src/compiler/lexer.ts`)
El lexer se construyó manualmente con estrategia **Maximal Munch** y rastreo exacto de `(línea, columna)`. Se formalizaron 11 definiciones regulares (`R1–R11`) y un modelo AFD de 14 estados (`q0–q13`) que resuelve conflictos clásicos como `--` (comentario) frente a `->` (flecha de tipo de retorno) y `-` (resta/negativo), así como `[0-9]+\.[0-9]+` frente a enteros (`INT_LIT`). Ante errores léxicos (`3.`, `@`, `!`, cadenas sin cerrar), el tokenizador emite `[Error Léxico L:C]` y continúa el escaneo para reportar múltiples fallos en una sola pasada.

### 2.4 Gramática Libre de Contexto, FIRST/FOLLOW y Parser (`src/compiler/grammar.ts`, `src/compiler/parser.ts`)
- **GLC LL(1) sin recursión por la izquierda:** Las reglas repetitivas de declaraciones y expresiones fueron factorizadas por la izquierda (ej. `IdentStmt -> IDENT IdentStmtTail` para distinguir asignación `x = e`, indexación `arr[i] = e` e invocación `f(...)` con lookahead $k=1$).
- **Cálculo automático de FIRST, FOLLOW y PREDICT:** `analyzeGrammar` implementa el algoritmo de punto fijo del *Dragon Book* para calcular automáticamente `FIRST(X)`, `FOLLOW(X)` y `PREDICT(A → α)` sobre los 47 no terminales y 98 producciones de `BianScript`. La única ambigüedad propia de lenguajes sin `;` (`ReturnStmt -> 'return' ExprOpt` seguido de `IDENT`) se resuelve determinísticamente mediante *newline lookahead* en el parser.
- **Parser híbrido LL(1) + Pratt:** Utiliza descenso recursivo LL(1) para declaraciones/sentencias y *Top-Down Operator Precedence* (Pratt Parsing) para expresiones con 8 niveles de precedencia, combinado con recuperación en modo pánico (`synchronize`).

### 2.5 Análisis Semántico y AST Decorado (`src/compiler/semantic.ts`, `src/compiler/ast.ts`)
El analizador semántico realiza dos pasadas (registro global de firmas de funciones y recorrido de sentencias/cuerpos) generando un **AST Decorado** con `resolvedType`, `promotedTo`, `slotOffset` y marcas `unreachable`:
1. **Tabla de símbolos jerárquica:** Ámbitos anidados (`syscalls`, `global`, `fn:<nombre>`, `if#k`, `while#k`, `for#k`) con cálculo de desplazamientos (*offsets*) secuenciales por marco de función. Se prohíbe la redeclaración en el mismo ámbito.
2. **Sistema de tipos:** Soporta `int`, `float`, `bool`, `str`, `void` y arreglos `T[]`. Implementa inferencia local (`let score = 0`), promoción implícita segura `int → float`, polimorfismo controlado en `abs`/`min`/`max`, y rechaza operaciones inválidas como `str + int`, condiciones no `bool` o truncamientos implícitos `float → int`.
3. **Verificación de etiquetas (`break`/`continue`):** Mantiene profundidad de ciclo (`loopDepth`) para rechazar saltos fuera de `while`/`for`.
4. **Verificación de control de flujo:** Analiza exhaustivamente las ramas `if/elif/else` de funciones no-`void` para garantizar que toda ruta ejecute `return`, y marca sentencias posteriores a `return`/`break`/`continue` como `unreachable: true` emitiendo advertencias semánticas.

### 2.6 IR (TAC + CFG) y Máquina Virtual (`src/compiler/ir.ts`, `src/compiler/codegen.ts`, `src/vm/vm.ts`)
- **TAC y CFG:** Baja el AST decorado a instrucciones de tres direcciones (`CONST`, `COPY`, `UNARY` incluyendo `i2f`, `BINOP`, `ARRAY_*`, `LABEL`, `JUMP*`, `PARAM`, `CALL`, `SYSCALL`, `RETURN`), implementando cortocircuito explícito para `and`/`or`. `buildCFG` particiona el TAC en líderes y Bloques Básicos (`BB0, BB1...`), enlaza aristas tipadas (`true`, `false`, `jump`, `fallthrough`) y calcula alcanzabilidad mediante BFS desde `BB0`.
- **Bytecode y VM de pila:** Compila el TAC a 45 opcodes de pila (`src/vm/opcodes.ts`). La VM (`BianVM`) administra pila de operandos, pila de marcos (`CallFrame`), verificación de límites de arreglos, división por cero, ejecución paso a paso (`step()`) y un **Watchdog** configurable (límite por defecto de 200,000 instrucciones por cuadro) contra bucles infinitos.

---

## 3. Descripción detallada de las extensiones implementadas

### Extensión 1: Pipeline de Optimización sobre AST, TAC y CFG con Comparativa Interactiva
Se implementó un optimizador iterativo (`src/compiler/optimizer.ts`) que combina transformaciones sobre AST (`optimizeAST`) con un ciclo de punto fijo hasta 10 iteraciones sobre TAC y CFG (`optimizeIR`):
1. **Constant Folding:** Evalúa en tiempo de compilación expresiones unarias, binarias aritméticas/relacionales/lógicas y promociones `i2f` sobre constantes.
2. **Constant Propagation por Flujo de Datos:** Implementa el algoritmo de Kildall sobre el CFG con retículo $\{\text{UNDEF}, \text{CONST}(v), \text{NAC}\}$. Al realizar *meet* en uniones de bloques y respetar mutaciones en cabeceras de bucles y llamadas (`CALL`), garantiza solidez semántica absoluta dentro de `while` y `for`.
3. **Algebraic Simplification:** Aplica identidades algebraicas ($x+0 \to x$, $x-0 \to x$, $x\cdot 1 \to x$, $x\cdot 0 \to 0$, $x/1 \to x$, $x-x \to 0$, $b == \text{true} \to b$).
4. **Dead Code Elimination (DCE):** Simplifica saltos condicionales con condición constante (`if_false false goto L` $\to$ `goto L`), elimina bloques básicos inalcanzables en el CFG y remueve asignaciones locales/temporales puras sin lecturas.

La consola incluye un interruptor **Optimizaciones: ON / OFF** que permite conmutar en tiempo real entre el bytecode sin optimizar y el optimizado, mostrando métricas lado a lado.

#### Resultados comparativos medidos (antes vs. después de la optimización)

| Cartucho `.shu` | Tokens | TAC (Antes → Después) | Bloques CFG (Antes → Después) | Bloques Muertos Eliminados | Bytecode VM (Antes → Después) | Reducción Bytecode |
|---|---:|---:|---:|---:|---:|---:|
| `snake.shu` | 726 | 515 → 371 (-144) | 95 → 91 | 0 | 974 → 692 (-282) | **-29.0%** |
| `breakout.shu` | 901 | 672 → 491 (-181) | 118 → 111 | 0 | 1258 → 907 (-351) | **-27.9%** |
| `pong.shu` | 650 | 482 → 346 (-136) | 77 → 75 | 1 | 888 → 618 (-270) | **-30.4%** |
| `opt_demo.shu` | 316 | 195 → 87 (-108) | 12 → 6 | **4** | 353 → 114 (-239) | **-67.7%** |

### Extensión 2: Entorno Integrado `.shu` e Inspector Visual de las 5 Fases
Para hacer observable cada etapa del compilador sin herramientas externas, se construyó una interfaz web completa (`src/ui/`):
- **Carcasa portátil BIANYI 26:** Pantalla pixel-perfect `128×128`, cruceta direccional y botones `Z`/`X` interactivos sincronizados con teclado, selector de 30/60 FPS y botones `Importar .shu` / `Exportar .shu`.
- **Editor `.shu` y Editor de Sprites `8×8`:** Resaltado léxico en vivo, numeración de líneas con marcado de errores, presets de prueba de errores y cuadrícula `8×8` conectada a `__gfx__`.
- **Inspector Visual de 5 Fases:**
  1. **Léxico:** Tabla filtrable de tokens, definiciones RegEx y tabla AFD.
  2. **Sintáctico:** Gramática GLC, tabla calculada de conjuntos `FIRST`/`FOLLOW` y `PREDICT`.
  3. **Semántico:** Árbol AST Decorado colapsable (con badges de tipo, promociones e inalcanzabilidad), tabla de símbolos jerárquica y bitácora de verificaciones.
  4. **IR & CFG:** Comparativa lado a lado de TAC, métricas de pases y **renderizado SVG del Grafo de Flujo de Control** resaltando bloques muertos en rojo punteado.
  5. **Bytecode & VM:** Comparativa de ensamblado antes/después, puntero `IP` resaltado, ejecución `STEP`, pila de operandos, `Call Stack` y globales en vivo.

---

## 4. Pruebas realizadas y resultados

Se diseñó una suite automatizada en **Vitest** (`/tests/`, 8 archivos, **27 pruebas unitarias e integración**). La verificación actual ejecuta 26/27 pruebas correctamente; la prueba restante tiene una expectativa desactualizada sobre la cantidad de cartuchos incluidos. La compilación `tsc --noEmit && vite build` finaliza sin errores.

| Archivo de pruebas | Cobertura verificada | Pruebas | Resultado |
|---|---|---:|---|
| `tests/shuParser.test.ts` | Lectura `.shu`, serialización simétrica, detección de errores en `__gfx__` y cabecera | 3 | Pasó (100%) |
| `tests/lexer.test.ts` | RegEx, AFD, maximal munch (`--`, `->`, `-`, floats), recuperación de errores léxicos `L:C` | 3 | Pasó (100%) |
| `tests/grammar_parser.test.ts` | Cálculo `FIRST`/`FOLLOW`, precedencia Pratt, AST y recuperación en modo pánico | 3 | Pasó (100%) |
| `tests/semantic.test.ts` | Inferencia, `int→float`, rechazo `str+int`, `break` ilegal, rutas `return`, código inalcanzable | 4 | Pasó (100%) |
| `tests/optimizer_codegen.test.ts` | Folding, propagation, simplificación algebraica, DCE y preservación exacta en ciclos `while`/`for` | 2 | Pasó (100%) |
| `tests/vm_hardware.test.ts` | Recursión, arreglos, 22 syscalls gráficas/entrada/utilidad, watchdog de bucle infinito y modo `STEP` | 6 | Pasó (100%) |
| `tests/cartridges.test.ts` | Validación de cartuchos `.shu` y simulación de 30 cuadros en Snake, Breakout y Pong | 4 | 3 pasaron; 1 espera 5 cartuchos y encuentra 6 |
| `tests/ui_renderers.test.ts` | Generación SVG de CFG con bloques muertos, HTML de AST decorado, resaltado y métricas reales | 2 | Pasó (100%) |

---

## 5. Limitaciones y trabajo futuro

1. **Tipos compuestos y estructuras:** Actualmente `BianScript` soporta tipos primitivos y arreglos unidimensionales (`T[]`); se plantea añadir `struct` y arreglos multidimensionales o diccionarios.
2. **Optimización interprocedural y asignación de registros:** El análisis de propagación de constantes es intraprocedural (conservador con variables globales tras `CALL`). Podría extenderse con *inlining* de funciones pequeñas y eliminación de almacenes redundantes en bytecode (*peephole* sobre `STORE_LOCAL`/`LOAD_LOCAL`).
3. **Subsistema de audio chiptune:** Incorporar síntesis WebAudio de 4 canales para efectos de sonido (`sfx`) y música (`music`) en los cartuchos `.shu`.
4. **Backend alternativo a WebAssembly (Wasm):** Añadir un segundo generador de código objeto que emita módulos binarios `.wasm` directamente desde el TAC optimizado para comparar rendimiento frente a la VM de pila.

---

## 6. Contribución de cada integrante

*(Tabla estructurada para trazabilidad directa con los commits del repositorio Git del grupo).*

| Integrante | Módulos principales asignados | Responsabilidades técnicas |
|---|---|---|
| **Juan Luis Arteaga Mantovani** | `src/compiler/lexer.ts`, `src/compiler/grammar.ts`, `src/compiler/parser.ts`, `src/compiler/ast.ts`, `tests/lexer.test.ts`, `tests/grammar_parser.test.ts` | Diseño léxico (RegEx y AFD), formalización GLC LL(1), algoritmo automático `FIRST`/`FOLLOW`/`PREDICT`, parser LL(1) + Pratt con recuperación de errores y definición del AST. |
| **Luis Rodrigo Rivera** | `src/compiler/semantic.ts`, `src/compiler/ir.ts`, `src/compiler/optimizer.ts`, `src/compiler/codegen.ts`, `tests/semantic.test.ts`, `tests/optimizer_codegen.test.ts` | Tabla de símbolos jerárquica, verificación de tipos/etiquetas/flujo, generador TAC y CFG, optimizador iterativo (Extensión 1: Folding, Kildall Propagation, Simplificación Algebraica, DCE) y generador de Bytecode. |
| **Juan Manuel Cristancho Alvarez** | `src/cartridge/shuParser.ts`, `src/vm/*`, `src/console/hardware.ts`, `src/ui/*`, `src/cartridges/*.shu`, `docs/*`, `tests/vm_hardware.test.ts`, `tests/cartridges.test.ts` | Formato `.shu`, VM de pila con Watchdog y paso a paso (`STEP`), hardware virtual `128×128` y fuente `4×6`, interfaz gráfica + Inspector Visual (Extensión 2), desarrollo de los 5 cartuchos en `BianScript` y documentación. |

---

## 7. Referencias bibliográficas y herramientas utilizadas

1. **Aho, A. V., Lam, M. S., Sethi, R., & Ullman, J. D.** (2006). *Compilers: Principles, Techniques, and Tools* (2nd ed., "Dragon Book"). Addison-Wesley. (Capítulos 3, 4, 6, 8 y 9: AFD, cálculo FIRST/FOLLOW, TAC, Bloques Básicos, CFG y propagación de constantes basada en flujo de datos).
2. **Cooper, K. D., & Torczon, L.** (2011). *Engineering a Compiler* (2nd ed.). Morgan Kaufmann. (Representaciones intermedias, análisis de alcanzabilidad y optimizaciones locales/globales).
3. **Nystrom, R.** (2021). *Crafting Interpreters*. Genever Benning. Disponible en: https://craftinginterpreters.com/ (Pratt Parsing y diseño de Máquinas Virtuales basadas en pila).
4. **Lexaloffle Games.** *PICO-8 Fantasy Console Manual & Technical Specifications*. Disponible en: https://www.lexaloffle.com/pico8.php (Inspiración de paleta de 16 colores, resolución `128×128`, ciclo `_init`/`_update`/`_draw` y API gráfica minimalista).
5. **Herramientas de desarrollo y pruebas:** TypeScript 5.7, Vite 6.1, Vitest 3.0.
6. **Uso de herramientas de IA:** Se emplearon asistentes de inteligencia artificial generativa como apoyo para acelerar la escritura modular de código TypeScript, la redacción de casos de prueba unitarios en Vitest, la estructuración de los juegos de demostración en `BianScript` y la revisión de formato de la documentación técnica; toda la arquitectura, gramática, algoritmos de análisis/optimización y resultados experimentales fueron validados mediante compilación y ejecución automatizada.
