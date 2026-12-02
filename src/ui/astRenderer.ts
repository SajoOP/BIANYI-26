/**
 * Renderizador interactivo del Árbol Sintáctico Abstracto (AST) Decorado.
 */

import { Expr, FnDecl, ProgramNode, Stmt, typeToString } from '../compiler/ast.ts';

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function badgesForExpr(expr: Expr): string {
  const parts: string[] = [];
  if (expr.resolvedType) {
    parts.push(`<span class="badge badge-type">: ${esc(typeToString(expr.resolvedType))}</span>`);
  }
  if (expr.promotedTo) {
    parts.push(`<span class="badge badge-promo">int → ${esc(typeToString(expr.promotedTo))}</span>`);
  }
  return parts.join(' ');
}

function renderExprNode(expr: Expr, label?: string): string {
  const prefix = label ? `<span style="color:var(--text-muted)">${esc(label)}:</span> ` : '';
  const loc = `<span style="color:var(--text-dim)">[L${expr.line}:${expr.column}]</span>`;
  const badges = badgesForExpr(expr);

  switch (expr.kind) {
    case 'IntLiteral':
    case 'FloatLiteral':
    case 'BoolLiteral':
      return `<div class="ast-leaf">${prefix}<b>${expr.kind}</b>(${esc(String(expr.value))}) ${badges} ${loc}</div>`;
    case 'StrLiteral':
      return `<div class="ast-leaf">${prefix}<b>StrLiteral</b>(${esc(JSON.stringify(expr.value))}) ${badges} ${loc}</div>`;
    case 'Identifier':
      return `<div class="ast-leaf">${prefix}<b>Ident</b>(${esc(expr.name)}${expr.slotOffset !== undefined ? ` @${expr.isGlobal ? 'G' : 'L'}${expr.slotOffset}` : ''}) ${badges} ${loc}</div>`;
    case 'Unary':
      return `<div class="ast-node"><details open><summary class="ast-summary">${prefix}<b>Unary</b>(${esc(expr.operator)}) ${badges} ${loc}</summary>${renderExprNode(expr.operand, 'op')}</details></div>`;
    case 'Binary':
      return `<div class="ast-node"><details open><summary class="ast-summary">${prefix}<b>Binary</b>('${esc(expr.operator)}') ${badges} ${loc}</summary>${renderExprNode(expr.left, 'izq')}${renderExprNode(expr.right, 'der')}</details></div>`;
    case 'Call':
      return `<div class="ast-node"><details open><summary class="ast-summary">${prefix}<b>${expr.isSyscall ? 'Syscall' : 'Call'}</b>(${esc(expr.callee)}) ${badges} ${loc}</summary>${expr.args.map((a, idx) => renderExprNode(a, `arg${idx}`)).join('')}</details></div>`;
    case 'Index':
      return `<div class="ast-node"><details open><summary class="ast-summary">${prefix}<b>Index</b> ${badges} ${loc}</summary>${renderExprNode(expr.target, 'arr')}${renderExprNode(expr.index, 'idx')}</details></div>`;
    case 'NewArray':
      return `<div class="ast-node"><details open><summary class="ast-summary">${prefix}<b>NewArray</b>(${esc(typeToString(expr.elementType))}) ${badges} ${loc}</summary>${renderExprNode(expr.size, 'size')}</details></div>`;
  }
}

function renderStmtNode(stmt: Stmt): string {
  const loc = `<span style="color:var(--text-dim)">[L${stmt.line}:${stmt.column}]</span>`;
  const deadBadge = stmt.unreachable ? ` <span class="badge badge-dead">INALCANZABLE</span>` : '';

  switch (stmt.kind) {
    case 'VarDecl': {
      const tBadge = stmt.resolvedType
        ? `<span class="badge badge-type">: ${esc(typeToString(stmt.resolvedType))}</span>`
        : '';
      return `<div class="ast-node"><details open><summary class="ast-summary"><b>VarDecl</b>(${esc(stmt.name)}) ${tBadge}${deadBadge} ${loc}</summary>${renderExprNode(stmt.initializer, 'init')}</details></div>`;
    }
    case 'Assign': {
      const tBadge = stmt.targetType
        ? `<span class="badge badge-type">: ${esc(typeToString(stmt.targetType))}</span>`
        : '';
      return `<div class="ast-node"><details open><summary class="ast-summary"><b>Assign</b>(${esc(stmt.name)}) ${tBadge}${deadBadge} ${loc}</summary>${renderExprNode(stmt.value, 'val')}</details></div>`;
    }
    case 'ArrayAssign':
      return `<div class="ast-node"><details open><summary class="ast-summary"><b>ArrayAssign</b>(${esc(stmt.arrayName)}) ${deadBadge} ${loc}</summary>${renderExprNode(stmt.index, 'idx')}${renderExprNode(stmt.value, 'val')}</details></div>`;
    case 'CallStmt':
      return `<div class="ast-node"><details open><summary class="ast-summary"><b>CallStmt</b>${deadBadge} ${loc}</summary>${renderExprNode(stmt.call)}</details></div>`;
    case 'If': {
      const branchesHtml = stmt.branches
        .map(
          (b, idx) =>
            `<div class="ast-node"><details open><summary class="ast-summary"><b>${idx === 0 ? 'IfBranch' : 'ElifBranch'}</b></summary>${renderExprNode(b.condition, 'cond')}${b.body.map(renderStmtNode).join('')}</details></div>`,
        )
        .join('');
      const elseHtml = stmt.elseBody
        ? `<div class="ast-node"><details open><summary class="ast-summary"><b>ElseBranch</b></summary>${stmt.elseBody.map(renderStmtNode).join('')}</details></div>`
        : '';
      return `<div class="ast-node"><details open><summary class="ast-summary"><b>IfStmt</b>${deadBadge} ${loc}</summary>${branchesHtml}${elseHtml}</details></div>`;
    }
    case 'While':
      return `<div class="ast-node"><details open><summary class="ast-summary"><b>WhileStmt</b>${deadBadge} ${loc}</summary>${renderExprNode(stmt.condition, 'cond')}${stmt.body.map(renderStmtNode).join('')}</details></div>`;
    case 'For':
      return `<div class="ast-node"><details open><summary class="ast-summary"><b>ForStmt</b>(${esc(stmt.varName)}: int)${deadBadge} ${loc}</summary>${renderExprNode(stmt.start, 'start')}${renderExprNode(stmt.limit, 'limit')}${stmt.step ? renderExprNode(stmt.step, 'step') : ''}${stmt.body.map(renderStmtNode).join('')}</details></div>`;
    case 'Return':
      if (!stmt.value) {
        return `<div class="ast-leaf"><b>ReturnStmt</b>(void)${deadBadge} ${loc}</div>`;
      }
      return `<div class="ast-node"><details open><summary class="ast-summary"><b>ReturnStmt</b>${deadBadge} ${loc}</summary>${renderExprNode(stmt.value, 'val')}</details></div>`;
    case 'Break':
      return `<div class="ast-leaf"><b>BreakStmt</b>${deadBadge} ${loc}</div>`;
    case 'Continue':
      return `<div class="ast-leaf"><b>ContinueStmt</b>${deadBadge} ${loc}</div>`;
  }
}

function renderFnDecl(fn: FnDecl): string {
  const params = fn.params
    .map((p) => `${esc(p.name)}: ${esc(typeToString(p.typeAnnotation))}`)
    .join(', ');
  const ret = esc(typeToString(fn.returnType));
  return `<div class="ast-node"><details open><summary class="ast-summary"><b>FnDecl</b>(${esc(fn.name)}(${params})) <span class="badge badge-type">-> ${ret}</span> <span style="color:var(--text-dim)">[L${fn.line}]</span></summary>${fn.body.map(renderStmtNode).join('')}</details></div>`;
}

export function renderDecoratedASTHtml(program: ProgramNode): string {
  const children = program.items
    .map((item) => (item.kind === 'FnDecl' ? renderFnDecl(item) : renderStmtNode(item)))
    .join('');
  return `<div class="ast-tree"><div class="ast-node"><details open><summary class="ast-summary"><b>Program</b> (${program.items.length} elementos top-level)</summary>${children}</details></div></div>`;
}
