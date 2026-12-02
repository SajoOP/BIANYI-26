/**
 * Orquestador unificado del compilador de 5 fases de BianScript.
 * Conecta: Léxico -> Sintáctico (GLC + FIRST/FOLLOW + Pratt AST) ->
 * Semántico (Tabla de Símbolos, Tipos, Etiquetas, Flujo) ->
 * IR (TAC + CFG) -> Optimizador (AST/TAC/CFG) -> Generador de Bytecode.
 */

import { BytecodeProgram } from '../vm/opcodes.ts';
import { generateBytecode } from './codegen.ts';
import { analyzeGrammar, BIANSCRIPT_GRAMMAR_ANALYSIS, GrammarAnalysis } from './grammar.ts';
import { generateIR, IRProgram } from './ir.ts';
import { LEXICAL_DEFINITIONS, LexError, LexResult, tokenize } from './lexer.ts';
import { optimizeAST, optimizeIR, OptimizationResult } from './optimizer.ts';
import { ParseError, parseTokens, ParseResult } from './parser.ts';
import { analyzeSemantics, SemanticDiagnostic, SemanticResult } from './semantic.ts';

export interface CompileDiagnostic {
  phase: 'Léxico' | 'Sintáctico' | 'Semántico';
  severity: 'error' | 'warning';
  message: string;
  line: number;
  column: number;
  formatted: string;
}

export interface BytecodeComparisonMetrics {
  before: number;
  after: number;
  reduced: number;
  reductionPct: number;
}

export interface CompileResult {
  success: boolean;
  optimizeEnabled: boolean;
  lexicalDefinitions: typeof LEXICAL_DEFINITIONS;
  grammarAnalysis: GrammarAnalysis;
  lexResult: LexResult;
  parseResult: ParseResult | null;
  semanticResult: SemanticResult | null;
  unoptimizedIR: IRProgram | null;
  optimizationResult: OptimizationResult | null;
  activeIR: IRProgram | null;
  unoptimizedBytecode: BytecodeProgram | null;
  optimizedBytecode: BytecodeProgram | null;
  activeBytecode: BytecodeProgram | null;
  bytecodeMetrics: BytecodeComparisonMetrics | null;
  errors: CompileDiagnostic[];
  warnings: CompileDiagnostic[];
}

export function compileBianScript(source: string, optimizeEnabled = true): CompileResult {
  const errors: CompileDiagnostic[] = [];
  const warnings: CompileDiagnostic[] = [];

  // Fase 1: Análisis Léxico
  const lexResult = tokenize(source);
  for (const le of lexResult.errors) {
    errors.push({
      phase: 'Léxico',
      severity: 'error',
      message: le.message,
      line: le.line,
      column: le.column,
      formatted: le.formatted,
    });
  }

  const grammarAnalysis = BIANSCRIPT_GRAMMAR_ANALYSIS;

  if (lexResult.errors.length > 0) {
    return {
      success: false,
      optimizeEnabled,
      lexicalDefinitions: LEXICAL_DEFINITIONS,
      grammarAnalysis,
      lexResult,
      parseResult: null,
      semanticResult: null,
      unoptimizedIR: null,
      optimizationResult: null,
      activeIR: null,
      unoptimizedBytecode: null,
      optimizedBytecode: null,
      activeBytecode: null,
      bytecodeMetrics: null,
      errors,
      warnings,
    };
  }

  // Fase 2: Análisis Sintáctico
  const parseResult = parseTokens(lexResult.tokens);
  for (const pe of parseResult.errors) {
    errors.push({
      phase: 'Sintáctico',
      severity: 'error',
      message: pe.message,
      line: pe.line,
      column: pe.column,
      formatted: pe.formatted,
    });
  }

  if (parseResult.errors.length > 0) {
    return {
      success: false,
      optimizeEnabled,
      lexicalDefinitions: LEXICAL_DEFINITIONS,
      grammarAnalysis,
      lexResult,
      parseResult,
      semanticResult: null,
      unoptimizedIR: null,
      optimizationResult: null,
      activeIR: null,
      unoptimizedBytecode: null,
      optimizedBytecode: null,
      activeBytecode: null,
      bytecodeMetrics: null,
      errors,
      warnings,
    };
  }

  // Fase 3: Análisis Semántico y Decoración del AST
  const semanticResult = analyzeSemantics(parseResult.ast);
  for (const se of semanticResult.errors) {
    errors.push({
      phase: 'Semántico',
      severity: 'error',
      message: se.message,
      line: se.line,
      column: se.column,
      formatted: se.formatted,
    });
  }
  for (const sw of semanticResult.warnings) {
    warnings.push({
      phase: 'Semántico',
      severity: 'warning',
      message: sw.message,
      line: sw.line,
      column: sw.column,
      formatted: sw.formatted,
    });
  }

  if (semanticResult.errors.length > 0) {
    return {
      success: false,
      optimizeEnabled,
      lexicalDefinitions: LEXICAL_DEFINITIONS,
      grammarAnalysis,
      lexResult,
      parseResult,
      semanticResult,
      unoptimizedIR: null,
      optimizationResult: null,
      activeIR: null,
      unoptimizedBytecode: null,
      optimizedBytecode: null,
      activeBytecode: null,
      bytecodeMetrics: null,
      errors,
      warnings,
    };
  }

  // Fase 4: Generación de IR (TAC + CFG) sin optimizar
  const unoptimizedIR = generateIR(semanticResult.decoratedAst, semanticResult);

  // Fase 5a: Optimización sobre AST, TAC y CFG (siempre se calcula para comparativa en inspector)
  const astOpt = optimizeAST(semanticResult.decoratedAst);
  const optimizationResult = optimizeIR(unoptimizedIR, astOpt.optimizationsApplied);

  // Fase 5b: Generación de Bytecode (sin optimizar y optimizado para comparativa lado a lado)
  const unoptimizedBytecode = generateBytecode(unoptimizedIR);
  const optimizedBytecode = generateBytecode(optimizationResult.optimizedIR);

  const beforeLen = unoptimizedBytecode.instructions.length;
  const afterLen = optimizedBytecode.instructions.length;
  const reduced = Math.max(0, beforeLen - afterLen);
  const reductionPct = beforeLen > 0 ? Math.round((reduced / beforeLen) * 1000) / 10 : 0;

  return {
    success: true,
    optimizeEnabled,
    lexicalDefinitions: LEXICAL_DEFINITIONS,
    grammarAnalysis,
    lexResult,
    parseResult,
    semanticResult,
    unoptimizedIR,
    optimizationResult,
    activeIR: optimizeEnabled ? optimizationResult.optimizedIR : unoptimizedIR,
    unoptimizedBytecode,
    optimizedBytecode,
    activeBytecode: optimizeEnabled ? optimizedBytecode : unoptimizedBytecode,
    bytecodeMetrics: {
      before: beforeLen,
      after: afterLen,
      reduced,
      reductionPct,
    },
    errors,
    warnings,
  };
}

export { analyzeGrammar };
export type { LexError, ParseError, SemanticDiagnostic };
