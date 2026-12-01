import * as React from 'react';

// Fill in the application endpoint when integrating the downloaded component.
const LOGIN_ENDPOINT = '';

function addTo(
  map,
  key,
  value
) {
  if (!map.has(key)) map.set(key, []);
  map.get(key).push(value);
}

function buildIndex(manifest) {
  const index = {
    entry: manifest.entryNodeId,
    nodes: new Map(),
    children: new Map(),
    parents: new Map(),
    links: new Map(),
  };
  for (const node of manifest.graph.nodes) {
    const props = { ...manifest.presentation?.[node.id], ...node.props };
    index.nodes.set(node.id, { ...node, label: typeof props.label === 'string' ? props.label : node.label, props });
  }
  for (const edge of manifest.graph.edges) {
    if (edge.type === 'contains') {
      addTo(index.children, edge.source, edge.target);
      addTo(index.parents, edge.target, edge.source);
    } else if (edge.type === 'interaction') {
      addTo(index.links, edge.source, edge);
    }
  }
  return index;
}

function reachable(
  start,
  next
) {
  const seen = new Set();
  const pending = [start];
  for (let i = 0; i < pending.length; i++) {
    const id = pending[i];
    if (seen.has(id)) continue;
    seen.add(id);
    pending.push(...next(id));
  }
  return seen;
}

function initialBoard(page) {
  return {
    page,
    values: new Map(),
    feedback: new Set(),
    results: new Set(),
    loginOutcome: 'success',
    missingField: null,
  };
}

function createView(
  index,
  board
) {
  const entries = new Map();
  const roots = [];
  function add(
    id,
    list,
    formId = null,
    parent = null
  ) {
    const node = index.nodes.get(id);
    if (!node || entries.has(id)) return;
    const entry = { node, list, parent, formId, children: [] };
    entries.set(id, entry);
    list.push(entry);
    for (const child of index.children.get(id) || []) {
      add(child, entry.children, node.type === 'form' ? id : formId, entry);
    }
  }

  if (board.page) add(board.page, roots);
  if (board.page === index.entry || !board.page) {
    for (const node of index.nodes.values()) {
      if (node.type !== 'page' && !index.parents.has(node.id)) add(node.id, roots);
    }
  }
  for (const id of board.feedback) add(id, roots);

  for (const entry of entries.values()) {
    const { node } = entry;
    const placement = node.props.placement;
    if (node.type !== 'feedback' || typeof placement !== 'string' || !placement.startsWith('after:')) continue;
    const anchor = entries.get(placement.slice(6));
    if (!anchor || anchor === entry) continue;
    let parent = anchor.parent;
    while (parent && parent !== entry) parent = parent.parent;
    if (parent === entry) continue;
    entry.list.splice(entry.list.indexOf(entry), 1);
    anchor.list.splice(anchor.list.indexOf(anchor) + 1, 0, entry);
    entry.list = anchor.list;
    entry.parent = anchor.parent;
  }
  return { roots, entries };
}

const isInput = node => node?.type === 'input' || node?.type === 'upload';
const isLogin = node => node?.type === 'action' && node.props.action === 'login';

function canTryLogin(
  index,
  view
) {
  if (LOGIN_ENDPOINT) return false;
  for (const { node } of view.entries.values()) {
    if (node.type !== 'button' && !isInput(node)) continue;
    const next = reachable(node.id, id => (index.links.get(id) || []).map(edge => edge.target));
    if ([...next].some(id => isLogin(index.nodes.get(id)))) return true;
  }
  return false;
}

async function requestLogin(
  fields,
  outcome
) {
  if (!LOGIN_ENDPOINT) return outcome === 'success';
  const response = await fetch(LOGIN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify(fields),
  });
  return response.ok;
}

function matchingEdges(
  index,
  node,
  port
) {
  const conditional = node.type === 'rule' ? ['valid', 'invalid'] : isLogin(node) ? ['success', 'failure'] : [];
  return (index.links.get(node.id) || []).filter(edge => !conditional.includes(edge.sourcePort) || edge.sourcePort === port);
}

async function execute(
  index,
  start,
  previous
) {
  const next = { ...previous, feedback: new Set(), results: new Set(), missingField: null };
  const seen = new Set();
  const pending = [start];
  let inputs;
  for (let cursor = 0; cursor < pending.length; cursor++) {
    const id = pending[cursor];
    const node = index.nodes.get(id);
    if (!node || seen.has(id)) continue;
    seen.add(id);
    let port = 'next';
    switch (node.type) {
      case 'button': port = 'click'; break;
      case 'input':
      case 'upload': port = 'change'; break;
      case 'rule':
        port = isInput(index.nodes.get(node.props.fieldId)) && !previous.values.get(node.props.fieldId)?.trim() ? 'invalid' : 'valid';
        break;
      case 'action':
        port = 'done';
        if (isLogin(node)) {
          if (!inputs) {
            const { entries } = createView(index, previous);
            const formId = entries.get(start)?.formId;
            inputs = [...entries.values()].filter(entry => isInput(entry.node) && (!formId || entry.formId === formId));
          }
          const missing = inputs.find(({ node }) => node.props.required === true && !previous.values.get(node.id)?.trim());
          next.missingField = missing?.node.id ?? null;
          const values = Object.fromEntries(inputs.map(({ node }) => [node.id, previous.values.get(node.id) || '']));
          port = !missing && await requestLogin(values, previous.loginOutcome).catch(() => false) ? 'success' : 'failure';
        }
        break;
      case 'page':
        port = 'enter';
        next.page = id;
        next.feedback.clear();
        next.results.clear();
        break;
      case 'feedback':
        port = 'show';
        next.feedback.add(id);
        break;
    }
    const edges = matchingEdges(index, node, port);
    for (const edge of edges) {
      pending.push(edge.target);
    }
    if (node.type === 'action' && !edges.length) next.results.add(id);
  }
  return next;
}

function nodeStyle(props) {
  return {
    color: typeof props.color === 'string' ? props.color : undefined,
    backgroundColor: typeof props.backgroundColor === 'string' ? props.backgroundColor : undefined,
    gap: Number.isInteger(props.spacing) && props.spacing >= 0 && props.spacing <= 64 ? props.spacing : undefined,
    textAlign: ['left', 'center', 'right'].includes(props.align) ? props.align : undefined,
  };
}

export function DesignPrototype({ manifest, styles }) {
  const index = React.useMemo(() => buildIndex(manifest), [manifest]);
  const [board, setBoard] = React.useState(() => initialBoard(index.entry));
  const [interactionError, setInteractionError] = React.useState(null);
  const current = React.useRef(board);
  const action = React.useRef(0);
  const previousFieldValues = React.useRef(new Map());
  const root = React.useRef(null);
  const view = createView(index, board);

  const commit = React.useCallback((next) => {
    current.current = next;
    setBoard(next);
  }, []);

  if (interactionError) throw interactionError;

  async function run(
    id,
    start = current.current
  ) {
    const key = ++action.current;
    const next = await execute(index, id, start).catch(error => {
      if (key === action.current) setInteractionError(new Error('这次交互无法完成。', { cause: error }));
      return null;
    });
    if (!next || key !== action.current) return;
    if (next.missingField) {
      root.current?.querySelector('[data-field-id="' + CSS.escape(next.missingField) + '"]')?.reportValidity();
    }
    commit({ ...next, values: current.current.values, loginOutcome: current.current.loginOutcome });
  }

  function writeField(
    id,
    value,
    trigger = false
  ) {
    const start = { ...current.current, values: new Map(current.current.values).set(id, value) };
    commit(start);
    if (trigger && index.links.has(id)) void run(id, start);
  }

  function renderNode({ node, children }) {
    const id = node.id;
    const props = node.props;
    const content = typeof props.text === 'string' ? props.text : node.label;
    const nested = children.map(renderNode);
    const style = nodeStyle(props);
    let item;
    switch (node.type) {
      case 'page':
        return (
          <section
            key={id}
            style={style}
          >
            <h1>{content}</h1>
            {nested}
          </section>
        );
      case 'form':
        return (
          <fieldset
            key={id}
            style={style}
          >
            <legend>{node.label}</legend>
            {nested}
          </fieldset>
        );
      case 'input':
      case 'upload': {
        const value = board.values.get(id) || '';
        const file = node.type === 'upload';
        const required = props.required === true;
        item = (
          <label style={style}>
            {node.label}
            {required && (
              <span
                className="design-prototype__required"
                aria-hidden="true"
              >
                {file ? '必须上传' : '必填'}
              </span>
            )}
            {file ? (
              <>
                <input
                  type="file"
                  data-field-id={id}
                  required={required}
                  onChange={event => writeField(id, event.currentTarget.files[0]?.name || '', true)}
                />
                <span className="design-prototype__filename">{value}</span>
              </>
            ) : (
              <input
                type={props.inputType === 'password' ? 'password' : 'text'}
                data-field-id={id}
                required={required}
                value={value}
                placeholder={typeof props.placeholder === 'string' ? props.placeholder : ''}
                onFocus={event => { previousFieldValues.current.set(id, event.currentTarget.value); }}
                onBlur={event => {
                  const previous = previousFieldValues.current.get(id);
                  previousFieldValues.current.delete(id);
                  if (previous !== event.currentTarget.value && index.links.has(id)) void run(id);
                }}
                onChange={event => writeField(id, event.currentTarget.value)}
              />
            )}
          </label>
        );
        break;
      }
      case 'button':
        item = (
          <button
            type="button"
            style={style}
            onClick={() => void run(id)}
          >
            {content}
          </button>
        );
        break;
      case 'text': item = <p style={style}>{content}</p>; break;
      case 'feedback':
        item = (
          <p
            style={style}
            role="status"
            hidden={!board.feedback.has(id)}
          >
            {content}
          </p>
        );
        break;
    }
    if (!item && !nested.length) return null;
    if (!nested.length) return <React.Fragment key={id}>{item}</React.Fragment>;
    return <section key={id}>{item}{nested}</section>;
  }

  const content = view.roots.map(renderNode).filter(Boolean);
  return (
    <main
      ref={root}
      className="design-prototype"
    >
      <style>{styles}</style>
      {content.length ? content : <p>此原型还没有可展示的内容。</p>}
      {[...board.results].map(id => {
        const node = index.nodes.get(id);
        return (
          <p
            key={id}
            role="status"
          >
            {typeof node.props.text === 'string' ? node.props.text : node.label}
          </p>
        );
      })}
      {canTryLogin(index, view) && (
        <label className="design-prototype__simulation">
          试玩登录结果
          <select
            value={board.loginOutcome}
            onChange={event => commit({ ...current.current, loginOutcome: event.currentTarget.value })}
          >
            <option value="success">成功</option>
            <option value="failure">失败</option>
          </select>
        </label>
      )}
    </main>
  );
}
