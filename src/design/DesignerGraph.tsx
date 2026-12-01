import { useLayoutEffect, useRef, useState } from 'react';
import type { Connection } from '@xyflow/react';
import { SelectField } from '@/components/SelectField';
import { useUIStore } from '@/stores/ui';
import { DesignCanvas } from './DesignCanvas';
import { NodeInspector } from './NodeInspector';
import { childEdges, connectionTargets, edgeNames, gridPosition, interactionPorts, nodeNames, portNames, ports } from './graphEditor';
import type { DesignGraph, DesignLayout, DesignNode, EdgeKind, NodeKind } from './types';

type Props = {
  graph: DesignGraph;
  layout: DesignLayout;
  selected: string | null;
  onSelect: (id: string | null) => void;
  onChange: (
    graph: DesignGraph,
    layout?: DesignLayout
  ) => void;
  onLayout: (layout: DesignLayout) => void;
  onUpload: (
    nodeId: string,
    file: File
  ) => void;
  locked: boolean;
};
export function DesignerGraph({
  graph,
  layout,
  selected,
  onSelect,
  onChange,
  onLayout,
  onUpload,
  locked,
}: Props) {
  const [kind, setKind] = useState<NodeKind>('button');
  const [relation, setRelation] = useState<EdgeKind>('interaction');
  const [edgeId, setEdgeId] = useState<string | null>(null);
  const [to, setTo] = useState('');
  const [out, setOut] = useState('');
  const [view, setView] = useState<'properties' | 'connections'>('properties');
  const nameInput = useRef<HTMLInputElement>(null);
  const nodeToName = useRef<string | null>(null);
  const inspector = useRef<HTMLElement>(null);
  const nextConnectionFocus = useRef<'added' | 'target' | null>(null);
  const node = graph.nodes.find((n) => n.id === selected);
  const edge = graph.edges.find((e) => e.id === edgeId);
  useLayoutEffect(() => {
    if (!selected || nodeToName.current !== selected) return;
    nodeToName.current = null;
    nameInput.current?.focus();
    nameInput.current?.select();
  }, [selected]);
  useLayoutEffect(() => {
    const next = nextConnectionFocus.current;
    if (!next) return;
    nextConnectionFocus.current = null;
    const selector = next === 'added'
      ? '.design-connections li:last-child'
      : '.design-connection-target [role="combobox"]';
    const control = inspector.current?.querySelector<HTMLElement>(selector)
      ?? inspector.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]');
    control?.focus();
  }, [graph.edges]);
  const showNode = (id: string | null) => {
    setEdgeId(null);
    onSelect(id);
    setTo('');
    setOut('');
  };
  function changeRelation(next: string) {
    setRelation(next as EdgeKind);
    setOut('');
    setTo('');
  }
  const label = (id: string) => graph.nodes.find((n) => n.id === id)?.label ?? id;
  function addNode() {
    const id = kind + '-' + crypto.randomUUID();
    const props: Record<string, unknown> = {};
    if (kind === 'page' && !graph.nodes.some((n) => n.type === 'page')) props.entry = true;
    const next = { ...graph, nodes: [...graph.nodes, { id, type: kind, label: nodeNames[kind], props }] };
    nodeToName.current = id;
    setView('properties');
    onChange(next, { ...layout, [id]: gridPosition(graph.nodes.length) });
    showNode(id);
  }
  function updateNode(next: DesignNode) {
    onChange({
      ...graph,
      nodes: graph.nodes.map((n) => {
        if (n.id === next.id) return next;
        if (n.type === 'page' && next.type === 'page' && next.props.entry === true && n.props.entry)
          return { ...n, props: { ...n.props, entry: false } };
        return n;
      }),
    });
  }
  function removeNode() {
    if (!node) return;
    const count = graph.edges.filter((e) => e.source === node.id || e.target === node.id).length;
    if (!window.confirm('移除「' + node.label + '」及关联的 ' + count + ' 条连线？')) return;
    const nextLayout = { ...layout };
    delete nextLayout[node.id];
    onChange(
      {
        ...graph,
        nodes: graph.nodes.filter((n) => n.id !== node.id),
        edges: graph.edges.filter((e) => e.source !== node.id && e.target !== node.id),
      },
      nextLayout,
    );
    onSelect(null);
  }
  function connect(
    connection: Connection,
    fromPanel = false
  ) {
    const { source, target } = connection;
    const from = graph.nodes.find((n) => n.id === source);
    const destination = graph.nodes.find((n) => n.id === target);
    const sourcePort = relation === 'interaction' ? (connection.sourceHandle?.replace(/^interaction:/, '') ?? ports(from)[0]) : relation;
    if (!from || !destination) return;
    if (!connectionTargets(graph, source).some((node) => node.id === target)) {
      useUIStore.getState().showToast('error', '这条线会连回起点，形成循环。');
      return;
    }
    if (fromPanel) nextConnectionFocus.current = 'added';
    onChange({
      ...graph,
      edges: [
        ...graph.edges,
        { id: 'edge-' + crypto.randomUUID(), type: relation, source, target, sourcePort, targetPort: 'in' },
      ],
    });
    setTo('');
  }
  const parentIds = new Set(graph.edges
    .filter((edge) => edge.type === 'contains' && edge.target === selected)
    .map((edge) => edge.source));
  function moveSibling(
    siblings: DesignGraph['edges'],
    order: number,
    delta: number
  ) {
    const from = siblings[order];
    const to = siblings[order + delta];
    if (!from || !to) return;
    const edges = graph.edges.slice();
    const a = edges.indexOf(from),
      b = edges.indexOf(to);
    [edges[a], edges[b]] = [edges[b], edges[a]];
    onChange({ ...graph, edges });
  }
  const exits = interactionPorts(graph, node);
  const activePort = relation === 'interaction' ? (exits.includes(out) ? out : exits[0] ?? '') : relation;
  const targets = node && view === 'connections' ? connectionTargets(graph, node.id) : [];
  const targetId = targets.some(n => n.id === to) ? to : '';
  const outgoing = graph.edges.filter(e => e.source === selected && e.type === relation);
  const relationOptions = Object.entries(edgeNames).map(([value, label]) => ({ value, label }));
  return (
    <>
      <div className="design-tools">
        <SelectField
          label="节点"
          value={kind}
          options={Object.entries(nodeNames).map(([value, label]) => ({ value, label }))}
          onChange={(value) => setKind(value as NodeKind)}
          disabled={locked}
        />
        <SelectField
          label="连线"
          value={relation}
          options={relationOptions}
          onChange={changeRelation}
          disabled={locked}
        />
        <button
          className="design-add-node primary"
          type="button"
          onClick={addNode}
          disabled={locked}
        >
          <span aria-hidden="true">+</span>
          添加节点
        </button>
      </div>
      <div className="design-board">
        <DesignCanvas
          graph={graph}
          layout={layout}
          selected={selected}
          relation={relation}
          onSelect={showNode}
          onConnect={locked ? undefined : connect}
          onLayout={locked ? undefined : onLayout}
          onEdge={(id) => {
            setEdgeId(id);
            onSelect(null);
          }}
        />
        <aside
          ref={inspector}
          className="design-inspector button-group-container"
        >
          {graph.nodes.length > 0 && (
            <SelectField
              label="选择节点"
              value={selected ?? ''}
              options={[
                { value: '', label: '选择要编辑的节点' },
                ...graph.nodes.map((n) => ({ value: n.id, label: n.label })),
              ]}
              onChange={(value) => showNode(value || null)}
              disabled={locked}
            />
          )}
          {node && (
            <>
              <div
                className="design-inspector-views"
                role="group"
                aria-label="节点编辑视图"
              >
                <button
                  type="button"
                  aria-pressed={view === 'properties'}
                  onClick={() => setView('properties')}
                >
                  属性
                </button>
                <button
                  type="button"
                  aria-pressed={view === 'connections'}
                  onClick={() => setView('connections')}
                >
                  连线
                </button>
              </div>
              {view === 'properties' && (
                <NodeInspector
                  node={node}
                  graph={graph}
                  nameRef={nameInput}
                  onChange={updateNode}
                  onUpload={(file) => onUpload(node.id, file)}
                  locked={locked}
                />
              )}
              {view === 'properties' && [...parentIds].map((parentId) => {
                const siblings = childEdges(graph, parentId);
                if (siblings.length < 2) return null;
                const order = siblings.findIndex((edge) => edge.target === selected);
                return (
                  <div
                    className="design-fields"
                    key={parentId}
                  >
                    <h3>在{label(parentId)}中的显示顺序</h3>
                    <p>试用时，内容按这里的顺序从上到下排列。点击「上移一项」或「下移一项」可调整位置。</p>
                    <p>第 {order + 1} 项，共 {siblings.length} 项</p>
                    <div className="button-group">
                      <button
                        disabled={order <= 0}
                        onClick={() => moveSibling(siblings, order, -1)}
                      >
                        上移一项
                      </button>
                      <button
                        disabled={order >= siblings.length - 1}
                        onClick={() => moveSibling(siblings, order, 1)}
                      >
                        下移一项
                      </button>
                    </div>
                  </div>
                );
              })}
              {view === 'properties' && (
                <button
                  type="button"
                  className="design-danger"
                  onClick={removeNode}
                >
                  移除节点及其连线
                </button>
              )}
              {view === 'connections' && (
                <div className="design-fields">
                  <SelectField
                    label="连线类型"
                    value={relation}
                    options={relationOptions}
                    onChange={changeRelation}
                    disabled={locked}
                  />
                  {relation === 'interaction' && exits.length > 1 && (
                    <SelectField
                      label="触发条件"
                      value={activePort}
                      options={exits.map(value => ({ value, label: portNames[value] ?? value }))}
                      onChange={value => {
                        setOut(value);
                        setTo('');
                      }}
                      disabled={locked}
                    />
                  )}
                  {relation === 'interaction' && exits.length === 1 && targets.length > 0 && (
                    <p className="design-connection-hint">触发条件 · {portNames[activePort] ?? activePort}</p>
                  )}
                  {targets.length ? (
                    <>
                      <SelectField
                        label="目标节点"
                        className="design-connection-target"
                        value={targetId}
                        options={[
                          { value: '', label: '选择目标' },
                          ...targets.map(n => ({ value: n.id, label: n.label || nodeNames[n.type] })),
                        ]}
                        onChange={setTo}
                        disabled={locked}
                      />
                      <button
                        type="button"
                        disabled={!targetId || locked}
                        onClick={() => connect({
                          source: node.id,
                          target: targetId,
                          sourceHandle: activePort,
                          targetHandle: 'in',
                        }, true)}
                      >
                        添加{edgeNames[relation]}连线
                      </button>
                    </>
                  ) : (
                    <p className="design-connection-hint">
                      没有可连接的目标。连线不能连回起点或形成循环。
                    </p>
                  )}
                  <div aria-live="polite">
                    {outgoing.length > 0 && (
                      <>
                        <h3>已有连线</h3>
                        <ul
                          className="design-connections"
                          aria-label="已有连线"
                        >
                          {outgoing.map(e => (
                            <li
                              key={e.id}
                              tabIndex={-1}
                            >
                              <span>{relation === 'interaction' ? portNames[e.sourcePort] ?? e.sourcePort : edgeNames[relation]} → {label(e.target)}</span>
                              <button
                                type="button"
                                className="design-danger"
                                aria-label={`移除从${label(e.source)}的${portNames[e.sourcePort] ?? edgeNames[relation]}到${label(e.target)}的连线`}
                                onClick={() => {
                                  nextConnectionFocus.current = 'target';
                                  if (relation === 'interaction') setOut(e.sourcePort);
                                  setTo('');
                                  onChange({ ...graph, edges: graph.edges.filter(item => item.id !== e.id) });
                                }}
                              >
                                移除
                              </button>
                            </li>
                          ))}
                        </ul>
                      </>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
          {edge && (
            <div className="design-fields">
              <h3>{edgeNames[edge.type]}连线</h3>
              <p>
                {label(edge.source)} → {label(edge.target)}
              </p>
              <button
                className="design-danger"
                onClick={() => {
                  onChange({ ...graph, edges: graph.edges.filter((e) => e.id !== edge.id) });
                  setEdgeId(null);
                }}
              >
                移除连线
              </button>
            </div>
          )}
          {!node && !edge && <p>添加或选择一个节点，编辑属性与连线。</p>}
        </aside>
      </div>
    </>
  );
}
