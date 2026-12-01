import type { DesignGraph, DesignNode, EdgeKind, NodeKind } from './types';

export const nodeNames: Record<NodeKind, string> = {
  page: '页面',
  form: '表单',
  input: '文本输入',
  upload: '上传',
  button: '按钮',
  rule: '校验规则',
  feedback: '反馈',
  text: '文字',
  action: '动作',
  reference: '参考素材',
};
export const edgeNames: Record<EdgeKind, string> = {
  contains: '包含',
  interaction: '交互',
  reference: '参考',
};

export function designFields(graph: DesignGraph) {
  return graph.nodes.filter((node) => node.type === 'input' || node.type === 'upload');
}

export function ports(node?: DesignNode): string[] {
  switch (node?.type) {
    case 'button': return ['click'];
    case 'rule': return ['valid', 'invalid'];
    case 'action': return node.props.action === 'login' ? ['success', 'failure'] : ['done'];
    case 'feedback': return ['show'];
    case 'page': return ['enter'];
    case 'input':
    case 'upload': return ['change'];
    default: return ['next'];
  }
}

export const portNames: Record<string, string> = {
  click: '点击',
  valid: '通过',
  invalid: '未通过',
  success: '成功',
  failure: '失败',
  done: '完成',
  show: '显示后',
  enter: '进入后',
  change: '变更后',
  next: '继续',
};

export function connectionTargets(
  graph: DesignGraph,
  source: string
) {
  const incoming = new Map<string, string[]>();
  for (const edge of graph.edges) {
    const predecessors = incoming.get(edge.target);
    if (predecessors) predecessors.push(edge.source);
    else incoming.set(edge.target, [edge.source]);
  }
  const blocked = new Set<string>();
  const pending = [source];
  while (pending.length) {
    const id = pending.pop()!;
    if (blocked.has(id)) continue;
    blocked.add(id);
    pending.push(...(incoming.get(id) ?? []));
  }
  return graph.nodes.filter((node) => !blocked.has(node.id));
}

export function interactionPorts(
  graph: DesignGraph,
  node?: DesignNode
): string[] {
  const existing = graph.edges.filter((edge) => edge.source === node?.id && edge.type === 'interaction');
  return [...new Set([...ports(node), ...existing.map((edge) => edge.sourcePort)])];
}

export function childEdges(
  graph: DesignGraph,
  parentId: string
) {
  return graph.edges.filter((edge) => edge.type === 'contains' && edge.source === parentId);
}

export function orderChanges(
  before: DesignGraph,
  after: DesignGraph
) {
  const changes: { nodeIds: string[]; description: string }[] = [];
  for (const parent of after.nodes) {
    const oldIds = childEdges(before, parent.id).map((edge) => edge.target);
    const newIds = childEdges(after, parent.id).map((edge) => edge.target);
    const oldCommon = oldIds.filter((id) => newIds.includes(id));
    const newCommon = newIds.filter((id) => oldIds.includes(id));
    if (oldCommon.every((
      id,
      index
    ) => id === newCommon[index])) continue;
    const names = new Map(after.nodes.map((n) => [n.id, n.label]));
    const nodeIds = [parent.id, ...newCommon.filter((
      id,
      index
    ) => id !== oldCommon[index])];
    changes.push({
      nodeIds,
      description: parent.label + '内的顺序 · ' + newIds.map((id) => names.get(id) ?? id).join(' → '),
    });
  }
  return changes;
}

export function differences(
  before: DesignGraph,
  after: DesignGraph
): string[] {
  const updates: string[] = [];
  for (const node of after.nodes) {
    const old = before.nodes.find((item) => item.id === node.id);
    if (!old) updates.push('新增节点 · ' + node.label);
    else if (JSON.stringify(old) !== JSON.stringify(node)) {
      const attrs = new Set([...Object.keys(old.props), ...Object.keys(node.props)]);
      const changed = [...attrs].filter(
        (key) => JSON.stringify(old.props[key]) !== JSON.stringify(node.props[key]),
      );
      for (const key of changed)
        updates.push(
          node.label +
            ' · ' +
            key +
            '：' +
            (JSON.stringify(old.props[key]) ?? '未设置') +
            ' → ' +
            (JSON.stringify(node.props[key]) ?? '移除'),
        );
      if (old.label !== node.label) updates.push('名称 · ' + old.label + ' → ' + node.label);
      if (old.type !== node.type)
        updates.push('类型 · ' + nodeNames[old.type] + ' → ' + nodeNames[node.type]);
    }
  }
  const nodeLabel = (id: string) =>
    after.nodes.find((node) => node.id === id)?.label ??
    before.nodes.find((node) => node.id === id)?.label ??
    id;
  for (const node of before.nodes)
    if (!after.nodes.some((item) => item.id === node.id)) updates.push('移除节点 · ' + node.label);
  for (const edge of after.edges) {
    const old = before.edges.find((item) => item.id === edge.id);
    if (!old || JSON.stringify(old) !== JSON.stringify(edge))
      updates.push(
        (old ? '修改' : '新增') +
          edgeNames[edge.type] +
          ' · ' +
          nodeLabel(edge.source) +
          ' → ' +
          nodeLabel(edge.target),
      );
  }
  for (const edge of before.edges)
    if (!after.edges.some((item) => item.id === edge.id))
      updates.push(
        '移除' + edgeNames[edge.type] + ' · ' + nodeLabel(edge.source) + ' → ' + nodeLabel(edge.target),
      );
  return [...updates, ...orderChanges(before, after).map((change) => change.description)];
}

export const gridPosition = (index: number) => ({
  x: (index % 3) * 225 + 30,
  y: Math.floor(index / 3) * 130 + 30,
});
