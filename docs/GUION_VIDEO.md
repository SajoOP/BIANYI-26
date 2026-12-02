# Guion de Video de Sustentación — BIANYI 26 (Máx. 5:00 min)

**Duración objetivo:** `4:45` (margen de seguridad de 15 segundos respecto al límite de 5:00).  
**Participantes:** Juan Luis Arteaga Mantovani · Luis Rodrigo Rivera · Juan Manuel Cristancho Alvarez.  
**Preparación previa:** Abrir `npm run dev` en el navegador (`http://localhost:5173`), ventana maximizada con zoom al 100%, y tener listos un archivo `.shu` exportado en el escritorio para mostrar la importación.

---

## Segmento 1 — Introducción y Demo de Cartuchos `.shu` (`0:00 – 1:10`)
**Narrador:** *Juan Manuel Cristancho Alvarez*

- **`0:00 – 0:20` | Presentación:**
  - *En pantalla:* Pestaña **`1. Consola & Juego`** con **`snake.shu`** corriendo en vivo.
  - *Diálogo:* "Hola, somos el equipo de **BIANYI 26 (编译器 26)**, una consola virtual estilo PICO-8 de `128×128` píxeles y 16 colores construida desde cero para Compiladores 2026-II. Su lenguaje nativo es **`BianScript`**, un lenguaje imperativo estáticamente tipado cuyo compilador completo y máquina virtual de pila ejecutamos directamente en el navegador sin generadores externos."
- **`0:20 – 0:50` | Juegos en `.shu` y Hardware:**
  - *Acción:* Jugar unos segundos `snake.shu` con las flechas, cambiar en el selector a **`breakout.shu`** (lanzar pelota con `Z`) y luego a **`pong.shu`**.
  - *Diálogo:* "Cada programa se empaqueta como un cartucho **`.shu`** (*shū*, libro), con metadatos, código `BianScript` y sprites `8×8`. Aquí vemos `Snake 26`, `Breakout 26` con física en punto flotante y `Pong 26` contra IA, todos escritos 100% en `BianScript`."
- **`0:50 – 1:10` | Editor `.shu`, Sprites e Importar/Exportar:**
  - *Acción:* Ir a **`3. Editor de Sprites (8×8)`**, pintar un píxel en el sprite `#0` mostrando el hex `__gfx__` en vivo, volver a **`1. Consola`** y hacer clic en **`Exportar .shu`** (e indicar **`Importar .shu`**).
  - *Diálogo:* "Podemos editar sprites `8×8` en tiempo real actualizando la sección `__gfx__` y exportar o importar cualquier cartucho `.shu` desde disco."

---

## Segmento 2 — Detección de Errores en las Fases y Watchdog (`1:10 – 2:05`)
**Narrador:** *Juan Luis Arteaga Mantovani*

- **`1:10 – 1:25` | `errores_demo.shu`:**
  - *Acción:* Seleccionar **`errores_demo.shu`** en el menú desplegable y observar el panel de diagnósticos y el borde LED rojo.
  - *Diálogo:* "Al cargar `errores_demo.shu`, el compilador detecta y reporta con línea y columna exactas múltiples errores simultáneos: concatenación ilegal `str + int`, una condición entera en `if 42`, un `break` fuera de ciclo y una función no-`void` sin `return` garantizado junto a código inalcanzable."
- **`1:25 – 2:05` | Presets Léxico, Sintáctico y Watchdog:**
  - *Acción:* Ir a **`2. Editor .shu (Código)`**, hacer clic en **`1. Léxico`** (`3.`, `@`, cadena sin cerrar), luego **`2. Sintáctico`** (falta `:` y paréntesis sin cerrar con recuperación en modo pánico), y por último **`6. Watchdog VM`**.
  - *Diálogo:* "Con nuestros casos rápidos comprobamos también el `[Error Léxico L:C]`, el `[Error Sintáctico L:C]` con recuperación para reportar múltiples fallos, y finalmente el **Watchdog de la VM**, que detiene bucles infinitos protegiendo el navegador."

---

## Segmento 3 — Recorrido por el Inspector de las 5 Fases (`2:05 – 3:35`)
**Narrador:** *Juan Luis Arteaga Mantovani (Fases 1–2) y Luis Rodrigo Rivera (Fases 3–5)*

- **`2:05 – 2:25` | Fase 1 (Léxico) y Fase 2 (Sintáctico & FIRST/FOLLOW):**
  - *Acción:* Restaurar **`opt_demo.shu`** y abrir **`4. Inspector del Compilador`**. Mostrar sub-pestaña **`1. Léxico`** (tabla de tokens + RegEx + AFD) y luego **`2. Sintáctico & FIRST/FOLLOW`**.
  - *Diálogo (Juan Luis):* "En el Inspector observamos primero los tokens con su tabla de expresiones regulares y modelo AFD. En la fase 2 vemos la gramática LL(1) sin recursión por la izquierda y los conjuntos **FIRST**, **FOLLOW** y **PREDICT** calculados automáticamente por nuestro algoritmo de punto fijo."
- **`2:25 – 2:55` | Fase 3 (AST Decorado y Tabla de Símbolos):**
  - *Acción:* Abrir sub-pestaña **`3. AST Decorado & Tabla Símbolos`**, expandir un nodo `FnDecl` mostrando `: int`, promociones y la bitácora semántica.
  - *Diálogo (Luis):* "En la fase 3 inspeccionamos el **AST Decorado** con tipos inferidos, promociones implícitas `int → float` y marcas de código inalcanzable, junto a la tabla de símbolos jerárquica con ámbitos y *offsets* y el log de verificación de etiquetas y rutas de retorno."
- **`2:55 – 3:35` | Fase 5 (Bytecode & VM Paso a Paso):**
  - *Acción:* Abrir sub-pestaña **`5. Bytecode & VM`**, pulsar **`Prep calcular_optimizable`**, dar 3 clics en **`STEP (1 instr.)`** mostrando cómo avanza el `IP` y cambia la Pila de Operandos y variables locales.
  - *Diálogo (Luis):* "Y en la fase 5 podemos depurar el bytecode en vivo instrucción por instrucción con el botón **STEP**, observando el Instruction Pointer, la pila de operandos y los marcos locales de la Máquina Virtual."

---

## Segmento 4 — Extensiones: Comparativa Antes/Después de Optimización (`3:35 – 4:30`)
**Narrador:** *Luis Rodrigo Rivera*

- **`3:35 – 4:10` | TAC y CFG antes vs. después en `opt_demo.shu`:**
  - *Acción:* Abrir sub-pestaña **`4. IR (TAC) & CFG`**, seleccionar la función `evaluar_ramas` y luego `calcular_optimizable`. Mostrar la comparativa lado a lado del TAC y los dos diagramas SVG del CFG (el bloque `[MUERTO]` en rojo antes, eliminado después).
  - *Diálogo:* "Nuestra extensión principal es el pipeline de optimización sobre AST, TAC y CFG con **Constant Folding**, **Constant Propagation** por retículo de flujo de datos de Kildall, **Simplificación Algebraica** y **Eliminación de Bloques Muertos**. En `opt_demo.shu` pasamos de **195 a 87 instrucciones TAC**, eliminamos **4 bloques básicos muertos** visibles en el CFG y redujimos el bytecode de **353 a 114 instrucciones**, un **67.7% de reducción**, manteniendo exactamente el mismo resultado en pantalla (`20` y `42`)."
- **`4:10 – 4:30` | Interruptor ON / OFF en vivo:**
  - *Acción:* Alternar **`Optimizaciones: ON / OFF`** en la barra superior mientras se muestra `snake.shu` o `opt_demo.shu` ejecutándose, verificando la equivalencia semántica y la reducción de bytecode (`-29%` en `snake.shu`).
  - *Diálogo:* "Al alternar el interruptor **Optimizaciones ON / OFF**, la consola recompila en caliente comparando ambos bytecodes en ejecución."

---

## Segmento 5 — Pruebas Automatizadas y Cierre (`4:30 – 4:45`)
**Narrador:** *Juan Manuel Cristancho Alvarez*

- **`4:30 – 4:45` | Cierre y Referencias:**
  - *Acción:* Mostrar brevemente la terminal con `npm test` (8 suites, 24 pruebas pasando al 100%) y el `README.md` / `REPORTE_TECNICO.md`.
  - *Diálogo:* "Todo el pipeline está respaldado por 24 pruebas automatizadas en Vitest, documentación técnica completa basada en el *Dragon Book*, Cooper & Torczon y *Crafting Interpreters*, y código 100% abierto en el repositorio. ¡Muchas gracias!"
