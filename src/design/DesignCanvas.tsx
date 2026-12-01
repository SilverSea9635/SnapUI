import {
  applyNodeChanges,
  Background,
  Controls,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  useUpdateNodeInternals,
  type Connection,
  type Node,
  type NodeChange,
  type NodeProps,
} from '@xyflow/react';
import { useLayoutEffect, useState } from 'react';
import '@xyflow/react/dist/style.css';
import { edgeNames, gridPosition, nodeNames, interactionPorts, portNames } from './graphEditor';
import type { DesignGraph, DesignLayout, DesignNode, EdgeKind } from './types';

type Card = Node<{ node: DesignNode; relation: EdgeKind; exits: string[]; active: boolean }, 'design'>;
function DesignCard({ data, id }: NodeProps<Card>) {
  const exits = data.exits;
  const handles = [
    ...exits.map((port) => ({ id: 'interaction:' + port, label: portNames[port] ?? port, relation: 'interaction' })),
    { id: 'contains', label: edgeNames.contains, relation: 'contains' },
    { id: 'reference', label: edgeNames.reference, relation: 'reference' },
  ];
  const updateInternals = useUpdateNodeInternals();
  const handleIds = JSON.stringify(exits);
  useLayoutEffect(() => updateInternals(id), [id, handleIds, updateInternals]);
  return (
    <div className={'design-card' + (data.active ? ' selected' : '')}>
      <Handle
        type="target"
        position={Position.Left}
        id="in"
      />
      <small>{nodeNames[data.node.type]}</small>
      <strong>{data.node.label}</strong>
      {handles.map((
        handle,
        i
      ) => (
        <Handle
          key={handle.id}
          type="source"
          id={handle.id}
          position={Position.Right}
          isConnectableStart={data.relation === handle.relation}
          title={handle.label}
          style={{
            top: ((i + 1) / (handles.length + 1)) * 100 + '%',
            opacity: data.relation === handle.relation ? 1 : 0.18,
          }}
        />
      ))}
      {data.relation === 'interaction' && exits.length > 1 && (
        <span className="card-ports">{exits.map((port) => portNames[port] ?? port).join(' / ')}</span>
      )}
    </div>
  );
}
const nodeTypes = { design: DesignCard };
type Props = {
  graph: DesignGraph;
  layout: DesignLayout;
  selected?: string | null;
  relation: EdgeKind;
  onSelect?: (id: string) => void;
  onLayout?: (layout: DesignLayout) => void;
  onConnect?: (connection: Connection) => void;
  onEdge?: (id: string) => void;
};
export function DesignCanvas({
  graph,
  layout,
  selected,
  relation,
  onSelect,
  onLayout,
  onConnect,
  onEdge,
}: Props) {
  const [canvasNodes, setCanvasNodes] = useState<Card[]>([]);

  function mergeCanvasNodes(previous: Card[]): Card[] {
    // 草稿提供节点和坐标，React Flow 的测量结果留在画布状态中。
    const previousById = new Map(previous.map(node => [node.id, node]));
    return graph.nodes.map((
      node,
      index
    ) => ({
      ...previousById.get(node.id),
      id: node.id,
      type: 'design',
      position: layout[node.id] ?? gridPosition(index),
      data: { node, relation, exits: interactionPorts(graph, node), active: node.id === selected },
    }));
  }

  const nodes = mergeCanvasNodes(canvasNodes);

  function handleNodesChange(changes: NodeChange<Card>[]) {
    setCanvasNodes(previous => applyNodeChanges(changes, mergeCanvasNodes(previous)));
    if (!onLayout) return;
    const nextLayout = { ...layout };
    let moved = false;
    for (const change of changes) {
      if (change.type !== 'position' || !change.position) continue;
      const { x, y } = change.position;
      const previous = nextLayout[change.id];
      if (previous?.x === x && previous.y === y) continue;
      nextLayout[change.id] = { x, y };
      moved = true;
    }
    if (moved) onLayout(nextLayout);
  }

  const edges = graph.edges.map((edge) => ({
    id: edge.id,
    source: edge.source,
    target: edge.target,
    sourceHandle: edge.type === 'interaction' ? 'interaction:' + edge.sourcePort : edge.type,
    targetHandle: 'in',
    label: edge.type === 'interaction' ? (portNames[edge.sourcePort] ?? edge.sourcePort) : edgeNames[edge.type],
    style: {
      strokeWidth: 1.2,
      stroke: edge.type === 'interaction' ? 'var(--accent)' : 'var(--text-secondary)',
      strokeDasharray: edge.type === 'reference' ? '5 4' : undefined,
    },
    labelStyle: { fill: 'var(--text)' },
    labelBgStyle: { fill: 'var(--bg-card)' },
    markerEnd: { type: MarkerType.ArrowClosed },
  }));
  return (
    <div
      className="design-canvas"
      aria-label="设计节点画布"
    >
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodesChange={handleNodesChange}
        onNodeClick={(
          _,
          node
        ) => onSelect?.(node.id)}
        onNodeDoubleClick={(
          _,
          node
        ) => onSelect?.(node.id)}
        onEdgeClick={(
          _,
          edge
        ) => onEdge?.(edge.id)}
        onConnect={onConnect}
        elementsSelectable={!!onSelect || !!onEdge}
        nodesDraggable={!!onLayout}
        nodesConnectable={!!onConnect}
        deleteKeyCode={null}
        fitView
        minZoom={0.15}
        fitViewOptions={{ padding: 0.12, maxZoom: 1 }}
        proOptions={{ hideAttribution: false }}
      >
        <Background gap={20} />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
}
