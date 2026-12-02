/**
 * Renderizador SVG del Grafo de Flujo de Control (CFG) por Bloques Básicos.
 * Estilizado con la paleta BIANYI 26 (#A30015, #BD2D87, #D664BE, #DF99F0, #B191FF).
 */

import { BasicBlock, ControlFlowGraph, EdgeKind, formatTACInstruction } from '../compiler/ir.ts';

function escXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function edgeColor(kind: EdgeKind): string {
  switch (kind) {
    case 'true':
      return '#b191ff';
    case 'false':
      return '#a30015';
    case 'jump':
      return '#d664be';
    case 'fallthrough':
      return '#9b91ab';
  }
}

export function renderCFGToSvg(cfg: ControlFlowGraph, title: string): string {
  const blocks = cfg.blocks;
  if (blocks.length === 0) {
    return '<div style="color:#aba2ba;padding:12px;">CFG vacío</div>';
  }

  const layerMap = new Map<string, number>();
  const queue: string[] = [cfg.entryBlockId];
  layerMap.set(cfg.entryBlockId, 0);

  const blockMap = new Map<string, BasicBlock>(blocks.map((b) => [b.id, b]));
  while (queue.length > 0) {
    const id = queue.shift()!;
    const layer = layerMap.get(id)!;
    const blk = blockMap.get(id);
    if (!blk) continue;
    for (const succ of blk.successors) {
      if (!layerMap.has(succ)) {
        layerMap.set(succ, layer + 1);
        queue.push(succ);
      }
    }
  }

  let maxLayer = 0;
  for (const l of layerMap.values()) {
    if (l > maxLayer) maxLayer = l;
  }
  let orphanLayer = maxLayer + 1;
  for (const b of blocks) {
    if (!layerMap.has(b.id)) {
      layerMap.set(b.id, orphanLayer++);
    }
  }

  const layers = new Map<number, BasicBlock[]>();
  for (const b of blocks) {
    const l = layerMap.get(b.id) ?? 0;
    if (!layers.has(l)) layers.set(l, []);
    layers.get(l)!.push(b);
  }

  const boxWidth = 232;
  const lineH = 14;
  const headerH = 24;
  const padX = 36;
  const padY = 44;

  const boxHeight = new Map<string, number>();
  for (const b of blocks) {
    const lines = Math.min(b.instructions.length, 10);
    const extra = b.instructions.length > 10 ? 1 : 0;
    const h = headerH + Math.max(1, lines + extra) * lineH + 12;
    boxHeight.set(b.id, h);
  }

  const sortedLayerNums = Array.from(layers.keys()).sort((a, b) => a - b);
  let maxRowWidth = 0;
  for (const l of sortedLayerNums) {
    const row = layers.get(l)!;
    const w = row.length * boxWidth + Math.max(0, row.length - 1) * padX;
    if (w > maxRowWidth) maxRowWidth = w;
  }

  const margin = 36;
  const svgWidth = Math.max(360, maxRowWidth + margin * 2);
  const pos = new Map<string, { x: number; y: number; w: number; h: number }>();

  let curY = 44;
  for (const l of sortedLayerNums) {
    const row = layers.get(l)!;
    const rowW = row.length * boxWidth + Math.max(0, row.length - 1) * padX;
    let curX = (svgWidth - rowW) / 2;
    let maxH = 0;
    for (const b of row) {
      const h = boxHeight.get(b.id)!;
      pos.set(b.id, { x: curX, y: curY, w: boxWidth, h });
      if (h > maxH) maxH = h;
      curX += boxWidth + padX;
    }
    curY += maxH + padY;
  }

  const svgHeight = Math.max(200, curY + 20);

  const defs = `
    <defs>
      <marker id="arr-true" markerWidth="8" markerHeight="8" refX="7" refY="3" orient="auto">
        <path d="M0,0 L0,6 L7,3 z" fill="#b191ff" />
      </marker>
      <marker id="arr-false" markerWidth="8" markerHeight="8" refX="7" refY="3" orient="auto">
        <path d="M0,0 L0,6 L7,3 z" fill="#a30015" />
      </marker>
      <marker id="arr-jump" markerWidth="8" markerHeight="8" refX="7" refY="3" orient="auto">
        <path d="M0,0 L0,6 L7,3 z" fill="#d664be" />
      </marker>
      <marker id="arr-fallthrough" markerWidth="8" markerHeight="8" refX="7" refY="3" orient="auto">
        <path d="M0,0 L0,6 L7,3 z" fill="#9b91ab" />
      </marker>
    </defs>`;

  const edgesSvg: string[] = [];
  for (const edge of cfg.edges) {
    const pFrom = pos.get(edge.from);
    const pTo = pos.get(edge.to);
    if (!pFrom || !pTo) continue;

    const color = edgeColor(edge.kind);
    const marker = `url(#arr-${edge.kind})`;

    const x1 = pFrom.x + pFrom.w / 2;
    const y1 = pFrom.y + pFrom.h;
    const x2 = pTo.x + pTo.w / 2;
    const y2 = pTo.y;

    let pathD: string;
    let lx: number;
    let ly: number;

    if (edge.from === edge.to) {
      pathD = `M ${pFrom.x + pFrom.w} ${pFrom.y + 18} C ${pFrom.x + pFrom.w + 46} ${pFrom.y - 10}, ${pFrom.x + pFrom.w + 46} ${pFrom.y + pFrom.h + 10}, ${pFrom.x + pFrom.w} ${pFrom.y + pFrom.h - 14}`;
      lx = pFrom.x + pFrom.w + 34;
      ly = pFrom.y + pFrom.h / 2;
    } else if (y2 <= pFrom.y) {
      const detourX = Math.max(pFrom.x + pFrom.w, pTo.x + pTo.w) + 32;
      pathD = `M ${pFrom.x + pFrom.w} ${pFrom.y + pFrom.h / 2} C ${detourX} ${pFrom.y + pFrom.h / 2}, ${detourX} ${pTo.y + pTo.h / 2}, ${pTo.x + pTo.w} ${pTo.y + pTo.h / 2}`;
      lx = detourX - 6;
      ly = (pFrom.y + pTo.y + pTo.h) / 2;
    } else {
      const midY = (y1 + y2) / 2;
      pathD = `M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`;
      lx = (x1 + x2) / 2;
      ly = midY - 4;
    }

    edgesSvg.push(
      `<path d="${pathD}" fill="none" stroke="${color}" stroke-width="1.9" marker-end="${marker}" opacity="0.95"/>`,
    );
    edgesSvg.push(
      `<text x="${lx}" y="${ly}" fill="${color === '#a30015' ? '#ff6b7d' : color}" font-size="10" font-family="monospace" text-anchor="middle">${edge.kind}</text>`,
    );
  }

  const nodesSvg: string[] = [];
  for (const b of blocks) {
    const p = pos.get(b.id)!;
    const isDead = !b.reachable;
    const isEntry = b.id === cfg.entryBlockId;
    const stroke = isDead ? '#a30015' : isEntry ? '#b191ff' : '#bd2d87';
    const fill = isDead ? '#281016' : '#1b1822';
    const headerFill = isDead ? '#69000f' : isEntry ? '#4a357d' : '#4a1b3e';
    const dash = isDead ? ' stroke-dasharray="5,4"' : '';

    const shownLines = b.instructions.slice(0, 10).map((ins) => formatTACInstruction(ins));
    if (b.instructions.length > 10) {
      shownLines.push(`... (+${b.instructions.length - 10} instr.)`);
    }
    if (shownLines.length === 0) {
      shownLines.push('(vacío)');
    }

    const linesSvg = shownLines
      .map((line, idx) => {
        const truncated = line.length > 31 ? line.slice(0, 30) + '…' : line;
        return `<text x="${p.x + 8}" y="${p.y + headerH + 14 + idx * lineH}" fill="${isDead ? '#ffb3be' : '#f4effa'}" font-size="10.5" font-family="monospace">${escXml(truncated)}</text>`;
      })
      .join('');

    const tag = isDead ? ' [MUERTO]' : isEntry ? ' [ENTRY]' : '';
    nodesSvg.push(`
      <g>
        <rect x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" rx="3" fill="${fill}" stroke="${stroke}" stroke-width="1.6"${dash} />
        <rect x="${p.x}" y="${p.y}" width="${p.w}" height="${headerH}" rx="2" fill="${headerFill}" />
        <text x="${p.x + 8}" y="${p.y + 16}" fill="#ffffff" font-size="11" font-weight="bold" font-family="monospace">${escXml(b.id + tag)}</text>
        ${linesSvg}
      </g>
    `);
  }

  return `
    <svg viewBox="0 0 ${svgWidth} ${svgHeight}" width="${svgWidth}" height="${svgHeight}" xmlns="http://www.w3.org/2000/svg">
      ${defs}
      <text x="14" y="22" fill="#df99f0" font-size="12" font-weight="bold" font-family="sans-serif">${escXml(title)} (${blocks.length} bloques, ${cfg.unreachableBlockIds.length} muertos)</text>
      ${edgesSvg.join('\n')}
      ${nodesSvg.join('\n')}
    </svg>
  `;
}
