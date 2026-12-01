import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useBlocker, useParams } from 'react-router-dom';
import { uploadImageAttachment } from '@/api/attachments';
import { SelectField } from '@/components/SelectField';
import { useUIStore } from '@/stores';
import { modelSettingsPath, preferredModel, usePersonalModels } from '@/stores/models';
import { readFileAsDataUrl } from '@/utils/file';
import { RequestError } from '@/utils/request';
import { designs, type Project, type Plan, type Run, type Version } from './api';
import DesignPlayer from './DesignPlayer';
import { createDesignSource } from './designSource';
import { DesignerGraph } from './DesignerGraph';
import { DesignCanvas } from './DesignCanvas';
import { differences, orderChanges } from './graphEditor';
import type { DesignGraph, DesignLayout, DesignManifest } from './types';
import './design.css';

type Snapshot = { versionId: string; manifest: DesignManifest };
type Mode = 'edit' | 'compare' | 'play';

function BackToWorkbench() {
  return (
    <Link
      className="design-back-link"
      to="/designs"
      aria-label="返回工作台"
      title="返回工作台"
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M9 7l-5 5 5 5M4 12h11" />
      </svg>
    </Link>
  );
}

const runLabels: Record<Run['status'], string> = {
  queued: '排队中',
  running: '生成中',
  failed: '生成失败',
  cancelled: '已取消',
  candidate_ready: '候选可试用',
  discarded: '候选已放弃',
  accepted: '已采用',
};
const pending = (run?: Run | null) => run?.status === 'queued' || run?.status === 'running';
const message = (error: unknown) => (error instanceof Error ? error.message : '请求失败，请重试');
const same = (
  a: unknown,
  b: unknown
) => JSON.stringify(a) === JSON.stringify(b);
const diagMessage = (value: unknown): string => {
  if (!value) return '';
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map(diagMessage).filter(Boolean).join('；');
  if (typeof value === 'object' && 'message' in value) return String(value.message);
  return JSON.stringify(value);
};

interface LeaveDialogProps {
  busy: boolean;
  onStay: () => void;
  onDiscard: () => void;
  onSave: () => void;
}

function LeaveDesignDialog({ busy, onStay, onDiscard, onSave }: LeaveDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className="design-leave-dialog button-group-container"
      role="alertdialog"
      aria-labelledby="design-leave-title"
      aria-describedby="design-leave-description"
      onCancel={(event) => {
        event.preventDefault();
        onStay();
      }}
    >
      <h2 id="design-leave-title">{busy ? '正在完成当前操作' : '有未保存的修改'}</h2>
      <p
        id="design-leave-description"
        aria-live="polite"
      >
        {busy ? '操作完成后，如果草稿已保存，将继续离开。' : '保存草稿后，下次可以接着编辑。放弃修改会保留上一次保存的草稿。'}
      </p>
      <div className="design-leave-dialog__actions button-group">
        <button
          type="button"
          onClick={onStay}
        >
          继续编辑
        </button>
        {!busy && (
          <>
            <button
              className="design-danger"
              type="button"
              onClick={onDiscard}
            >
              放弃并离开
            </button>
            <button
              className="primary"
              type="button"
              onClick={onSave}
            >
              保存并离开
            </button>
          </>
        )}
      </div>
    </dialog>
  );
}

function Workspace({ initial }: { initial: Project }) {
  const id = initial.projectId;
  const models = usePersonalModels();
  const model = preferredModel(models.profiles);
  const showToast = useUIStore((state) => state.showToast);
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState(initial);
  const [selected, setSelected] = useState<string | null>(null);
  const [instruction, setInstruction] = useState('');
  const [onlySelected, setOnlySelected] = useState(false);
  const [suggestion, setSuggestion] = useState<DesignGraph | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const runKey = useRef('');
  const [runId, setRunId] = useState<string | null>(initial.activeRunId);
  const [run, setRun] = useState<Run | null>(null);
  const notifiedRunStatus = useRef('');
  const [pollKey, setPollKey] = useState(0);
  const [versions, setVersions] = useState<Version[]>([]);
  const [adopted, setAdopted] = useState<Snapshot | null>(null);
  const [targets, setTargets] = useState<string[]>([]);
  const [versionKey, setVersionKey] = useState(0);
  const [chosen, setChosen] = useState(initial.currentVersionId ?? '');
  const [historical, setHistorical] = useState<Snapshot | null>(null);
  const [mode, setMode] = useState<Mode>('edit');
  const previewRef = useRef<HTMLElement>(null);
  const [tryKey, setTryKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState<Project | null>(null);
  const [workId, setWorkId] = useState<number | null>(null);
  const [publicWork, setPublicWork] = useState(false);
  const generationPending = pending(run) || (runId !== null && run?.runId !== runId);
  const generationBlocked = generationPending || run?.status === 'candidate_ready';
  const dirty =
    saved.title !== draft.title || !same(saved.graph, draft.graph) || !same(saved.layout, draft.layout);
  const blocker = useBlocker(dirty || busy);
  const pendingLeave = useRef<Extract<typeof blocker, { state: 'blocked' }> | null>(null);
  const revealSaveConflict = useRef(false);
  useLayoutEffect(() => {
    pendingLeave.current = blocker.state === 'blocked' ? blocker : null;
    return () => { pendingLeave.current = null; };
  }, [blocker]);
  function resolveLeave(action: 'proceed' | 'reset') {
    const request = pendingLeave.current;
    if (!request) return false;
    pendingLeave.current = null;
    request[action]();
    return true;
  }
  useEffect(() => {
    if (busy) return;
    if (blocker.state === 'blocked' && !dirty) resolveLeave('proceed');
    if (blocker.state === 'unblocked' && revealSaveConflict.current) {
      revealSaveConflict.current = false;
      document.getElementById('draft-conflict')?.scrollIntoView({ block: 'center' });
    }
  }, [blocker, dirty, busy]);
  useEffect(() => {
    if (!dirty && !busy) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, busy]);
  useEffect(() => {
    const controller = new AbortController();
    designs
      .versions(id, controller.signal)
      .then((result) => setVersions(result.versions))
      .catch((e) => {
        if (!controller.signal.aborted) showToast('error', message(e));
      });
    return () => controller.abort();
  }, [id, versionKey, showToast]);
  useEffect(() => {
    if (!chosen || chosen === 'candidate') return;
    const controller = new AbortController();
    designs
      .version(id, chosen, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          setHistorical(result);
          if (result.versionId === saved.currentVersionId) setAdopted(result);
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) showToast('error', message(e));
      });
    return () => controller.abort();
  }, [id, chosen, versionKey, saved.currentVersionId, showToast]);
  useEffect(() => {
    if (!runId) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function poll() {
      try {
        const result = await designs.status(id, runId!, controller.signal);
        if (controller.signal.aborted) return;
        setRun(result);
        if (pending(result)) timer = setTimeout(poll, 1100);
      } catch (e) {
        if (!controller.signal.aborted) showToast('error', message(e));
      }
    }
    void poll();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [id, runId, pollKey, showToast]);
  useEffect(() => {
    if (!run) return;
    const statusKey = `${run.runId}:${run.status}`;
    if (notifiedRunStatus.current === statusKey) return;
    notifiedRunStatus.current = statusKey;

    if (run.status === 'failed') {
      showToast('error', diagMessage(run.diagnostics) || '生成失败，请检查草稿后重新生成。');
    } else if (run.status === 'candidate_ready') {
      const diagnostics = diagMessage(run.diagnostics);
      const ready = '候选已生成，可以试用。';
      showToast(diagnostics ? 'warning' : 'success', ready + diagnostics);
    } else if (run.status !== 'accepted') {
      showToast('info', `生成任务 · ${runLabels[run.status]}`);
    }
  }, [run, showToast]);

  function invalidate() {
    setSuggestion(null);
    setPlan(null);
  }
  function changeGraph(
    graph: DesignGraph,
    layout?: DesignLayout
  ) {
    invalidate();
    const ids = new Set(graph.nodes.map((node) => node.id));
    setDraft((prev) => ({
      ...prev,
      graph,
      layout: Object.fromEntries(Object.entries(layout ?? prev.layout).filter(([id]) => ids.has(id))),
    }));
    if (selected && !ids.has(selected)) setSelected(null);
  }
  function replaceProject(project: Project) {
    setSaved(project);
    setDraft(project);
    setConflict(null);
    invalidate();
  }
  const inFlight = useRef(false);
  async function perform(job: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    try {
      await job();
    } catch (e) {
      let revisionConflict = false;
      if (e instanceof RequestError && e.status === 409) {
        try {
          const remote = await designs.get(id);
          if (
            remote.draftRevision !== saved.draftRevision ||
            remote.currentVersionId !== saved.currentVersionId
          ) {
            setConflict(remote);
            revisionConflict = true;
          }
        } catch {
          /* 保留原始冲突错误。 */
        }
      }
      if (resolveLeave('reset') && revisionConflict) revealSaveConflict.current = true;
      showToast('error', revisionConflict ? '草稿版本冲突' : message(e));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  async function save(): Promise<Project> {
    if (!dirty) return saved;
    if (!draft.title.trim()) throw new Error('请填写项目名称。');
    const update = await designs.save(id, {
      expectedDraftRevision: saved.draftRevision,
      ...(!same(saved.graph, draft.graph) && { graph: draft.graph }),
      ...(!same(saved.layout, draft.layout) && { layout: draft.layout }),
      ...(saved.title !== draft.title && { title: draft.title.trim() }),
    });
    setSaved(update);
    setDraft(update);
    setConflict(null);
    return update;
  }
  function saveDraft() {
    return perform(async () => {
      await save();
      showToast('success', '草稿已保存');
    });
  }
  async function suggest() {
    if (!model) return;
    const project = await save();
    const next = await designs.suggest(id, {
      instruction: instruction.trim(),
      modelProfileId: model.id,
      expectedDraftRevision: project.draftRevision,
      targetNodeIds: onlySelected && selected ? [selected] : [],
    });
    setSuggestion(next.graph);
    setPlan(null);
  }
  async function makePlan(local: boolean) {
    const project = await save();
    const next = await designs.plan(id, project, local ? localTargets : []);
    setPlan(next);
    setSuggestion(null);
    runKey.current = crypto.randomUUID();
  }
  async function start() {
    if (!plan || generationBlocked || !model) return;
    await save();
    const next = await designs.run(id, plan.planId, runKey.current, model.id);
    runKey.current = crypto.randomUUID();
    setRun(next);
    setRunId(next.runId);
    setPollKey((k) => k + 1);
  }
  async function action(name: 'accept' | 'cancel' | 'discard') {
    if (!run) return;
    if (name === 'accept' && dirty) throw new Error('请先保存待处理的草稿，再核对候选版本。');
    const result = await designs.runAction(id, run.runId, name, saved);
    setRunId(null);
    setRun(result);
    if (name === 'accept') {
      const current = await designs.get(id);
      replaceProject(current);
      setChosen(current.currentVersionId ?? '');
      setVersionKey((k) => k + 1);
      setWorkId(null);
      showToast('success', '已采用候选版本。');
    } else if (chosen === 'candidate') setChosen(saved.currentVersionId ?? '');
  }
  async function upload(
    nodeId: string,
    file: File
  ) {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 2048 * 1024)
      throw new Error('请选择 2 MB 以内的 PNG、JPEG 或 WebP 图片。');
    const { attachment } = await uploadImageAttachment(await readFileAsDataUrl(file), file.type, file.name);
    changeGraph({
      ...draft.graph,
      nodes: draft.graph.nodes.map((n) =>
        n.id === nodeId ? { ...n, props: { ...n.props, attachmentId: attachment.id } } : n,
      ),
    });
  }
  function previewCandidate() {
    setChosen('candidate');
    setMode('compare');
  }
  const preview: Snapshot | null =
    chosen === 'candidate' && run?.manifest && run.candidateVersionId
      ? { versionId: run.candidateVersionId, manifest: run.manifest }
      : historical?.versionId === chosen
        ? historical
        : null;
  const label = (nodeId: string) =>
    draft.graph.nodes.find((n) => n.id === nodeId)?.label ??
    adopted?.manifest.graph.nodes.find((n) => n.id === nodeId)?.label ??
    nodeId;
  const baseline = saved.currentVersionId;
  const baseGraph = adopted?.versionId === baseline ? adopted.manifest.graph : null;
  const removed = baseGraph?.nodes.filter((n) => !draft.graph.nodes.some((d) => d.id === n.id)) ?? [];
  const availableTargets = [...draft.graph.nodes, ...removed];
  const localTargets = (targets.length ? targets : selected ? [selected] : []).filter((id) =>
    availableTargets.some((n) => n.id === id),
  );
  const changed = baseGraph ? differences(baseGraph, draft.graph) : [];
  function reloadConflict() {
    if (!conflict || !window.confirm('载入服务端草稿会替换当前未保存的修改。继续？')) return;
    replaceProject(conflict);
    setRunId(conflict.activeRunId);
    setRun(null);
    setChosen(conflict.currentVersionId ?? '');
    setVersionKey((k) => k + 1);
  }
  function exportDraft() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify({ graph: draft.graph, layout: draft.layout }, null, 2)], {
        type: 'application/json',
      }),
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = 'snapui-draft.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function exportPrototype(manifest: DesignManifest) {
    const url = URL.createObjectURL(new Blob([createDesignSource(manifest)], { type: 'text/plain;charset=utf-8' }));
    const download = document.createElement('a');
    download.href = url;
    download.download = saved.title + '.jsx';
    download.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <>
      <div className="design-heading button-group-container">
        <div className="design-heading-main">
          <BackToWorkbench />
          <div className="design-heading-title">
            <h1>{saved.title}</h1>
            <small className="design-revision">
              草稿修订 {saved.draftRevision}
              <span
                className={dirty ? 'design-revision__unsaved' : undefined}
                role="status"
              >
                {dirty ? '有未保存修改' : '已保存'}
              </span>
            </small>
          </div>
        </div>
        <nav
          className="design-modes button-group"
          aria-label="工作区"
        >
          {(
            [
              ['edit', '设计'],
              ['compare', '对照'],
              ['play', '试用'],
            ] as const
          ).map(([key, title]) => (
            <button
              type="button"
              aria-pressed={mode === key}
              key={key}
              onClick={() => setMode(key)}
            >
              {title}
            </button>
          ))}
        </nav>
      </div>
      {blocker.state === 'blocked' && (dirty || busy) && (
        <LeaveDesignDialog
          busy={busy}
          onStay={() => resolveLeave('reset')}
          onDiscard={() => resolveLeave('proceed')}
          onSave={saveDraft}
        />
      )}
      {conflict && (
        <div
          id="draft-conflict"
          className="design-warning button-group-container"
        >
          <h2>草稿版本冲突</h2>
          <p>服务端草稿已更新至修订 {conflict.draftRevision}。当前修改仍保留在本页，可先下载本地草稿，再载入服务端版本。</p>
          <ul>
            {differences(draft.graph, conflict.graph).map((
              v,
              i
            ) => (
              <li key={i}>{v}</li>
            ))}
          </ul>
          <div className="button-group">
            <button onClick={exportDraft}>下载本地草稿</button>
            <button onClick={reloadConflict}>载入服务端版本</button>
          </div>
        </div>
      )}
      <fieldset
        disabled={busy}
        className="design-workspace"
      >
        <div className="design-workspace-content">
          {mode === 'edit' ? (
            <>
              <section className="design-box design-graph-panel">
                <div className="design-edit-head">
                  <label>
                    项目名称
                    <input
                      value={draft.title}
                      onChange={(e) => setDraft((prev) => ({ ...prev, title: e.target.value }))}
                      maxLength={100}
                    />
                  </label>
                  <button
                    className={dirty ? 'primary' : undefined}
                    disabled={!dirty}
                    onClick={saveDraft}
                  >
                    保存草稿
                  </button>
                </div>
                <DesignerGraph
                  graph={draft.graph}
                  layout={draft.layout}
                  selected={selected}
                  onSelect={setSelected}
                  locked={busy}
                  onChange={changeGraph}
                  onLayout={(layout) => setDraft((prev) => ({ ...prev, layout }))}
                  onUpload={(
                    nodeId,
                    file
                  ) => perform(() => upload(nodeId, file))}
                />
              </section>
              <section className="design-box design-fields button-group-container">
                <h2>自然语言设计</h2>
                {!model && (models.loading ? (
                  <p role="status">正在读取模型…</p>
                ) : models.error ? (
                  <button
                    type="button"
                    onClick={models.reload}
                  >重新加载模型
                  </button>
                ) : (
                  <p>使用 AI 设计前，请先<Link to={modelSettingsPath}>配置 API Key</Link>。</p>
                ))}
                <label>
                  设计要求
                  <textarea
                    value={instruction}
                    onChange={(e) => {
                      setInstruction(e.target.value);
                      setSuggestion(null);
                    }}
                    rows={2}
                    placeholder="例如：增加一个必填的作品名称，未填写时在输入框下显示提示"
                  />
                </label>
                <div className="design-row">
                  <label className="design-check">
                    <input
                      type="checkbox"
                      checked={onlySelected}
                      onChange={(e) => {
                        setOnlySelected(e.target.checked);
                        setSuggestion(null);
                      }}
                    />
                    仅修改选中节点{selected ? ' · ' + label(selected) : ''}
                  </label>
                  <button
                    disabled={!model || !instruction.trim() || (onlySelected && !selected)}
                    onClick={() => perform(suggest)}
                  >
                    生成设计建议
                  </button>
                </div>
                {suggestion && (
                  <div>
                    <h3>建议差异</h3>
                    <ul>
                      {differences(draft.graph, suggestion).map((
                        item,
                        i
                      ) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                    {same(draft.graph, suggestion) && <p>建议没有改变设计。</p>}
                    <div className="button-group design-suggestion-actions">
                      <button onClick={() => {
                          changeGraph(suggestion);
                          showToast('success', '建议已加入本地草稿。');
                        }}
                      >
                        应用到草稿
                      </button>
                      <button onClick={() => setSuggestion(null)}>放弃建议</button>
                    </div>
                  </div>
                )}
              </section>
              <section className="design-box button-group-container">
                <h2>生成原型</h2>
                {baseline && (
                  <details>
                    <summary>选择局部生成范围（{localTargets.length}）</summary>
                    <div className="design-targets">
                      {availableTargets.map((n) => (
                        <label
                          className="design-check"
                          key={n.id}
                        >
                          <input
                            type="checkbox"
                            checked={targets.includes(n.id)}
                            onChange={(e) => {
                              setTargets(
                                e.target.checked ? [...targets, n.id] : targets.filter((id) => id !== n.id),
                              );
                              setPlan(null);
                            }}
                          />
                          {n.label}
                          {removed.some((r) => r.id === n.id) ? '（待移除）' : ''}
                        </label>
                      ))}
                    </div>
                    <small>不勾选时使用当前画布选中的节点。</small>
                  </details>
                )}
                {changed.length > 0 && (
                  <details>
                    <summary>待生成的变更（{changed.length}）</summary>
                    <ul>
                      {changed.map((
                        c,
                        i
                      ) => (
                        <li key={i}>{c}</li>
                      ))}
                    </ul>
                  </details>
                )}
                <div className="button-group">
                  <button
                    disabled={generationBlocked}
                    onClick={() => perform(() => makePlan(false))}
                  >
                    {baseline ? '检查整图生成范围' : '检查首次生成范围'}
                  </button>
                  {baseline && (
                    <button
                      disabled={generationBlocked || !localTargets.length}
                      onClick={() => perform(() => makePlan(true))}
                    >
                      检查局部范围
                    </button>
                  )}
                </div>
                {plan && (
                  <div className="design-plan button-group-container">
                    {baseGraph &&
                      orderChanges(baseGraph, draft.graph)
                        .filter((change) => change.nodeIds.some((id) => plan.writeNodeIds.includes(id)))
                        .map((change) => <p key={change.nodeIds[0]}>{change.description}</p>)}
                    {(
                      [
                        ['更新', plan.writeNodeIds],
                        ['复用', plan.reuseNodeIds],
                        ['复验', plan.verifyNodeIds],
                      ] as const
                    ).map(([title, ids]) => (
                      <p key={title}>
                        <strong>{title}</strong> {ids.map(label).join('、') || '无'}
                      </p>
                    ))}
                    <ul>
                      {plan.reasons.map((
                        reason,
                        i
                      ) => (
                        <li key={i}>
                          {label(reason.nodeId)} · {reason.reason}
                        </li>
                      ))}
                    </ul>
                    <div className="button-group">
                      <button
                        className="primary"
                        disabled={busy || generationBlocked || !model}
                        onClick={() => perform(start)}
                      >
                        {generationPending ? '生成中…' : '按此范围生成'}
                      </button>
                      <button onClick={() => setPlan(null)}>返回编辑</button>
                    </div>
                  </div>
                )}
              </section>
            </>
          ) : (
            <section
              className="design-box design-preview-box button-group-container"
              ref={previewRef}
            >
              <div className="design-preview-bar">
                <SelectField
                  label="试用版本"
                  value={chosen}
                  options={[
                    { value: '', label: '选择版本' },
                    ...(run?.status === 'candidate_ready' ? [{ value: 'candidate', label: '候选版本' }] : []),
                    ...versions.map((v) => ({
                      value: v.versionId,
                      label: (v.versionId === baseline ? '当前版本' : '历史版本') + ' · ' + new Date(v.createdAt).toLocaleString(),
                    })),
                  ]}
                  onChange={setChosen}
                  disabled={busy}
                />
                {preview && (
                  <div className="button-group">
                    <button
                      type="button"
                      onClick={() => exportPrototype(preview.manifest)}
                    >下载 React 源码
                    </button>
                    {document.fullscreenEnabled && (
                      <button onClick={() => {
                          if (document.fullscreenElement)
                            void document.exitFullscreen().catch((e) => showToast('error', message(e)));
                          else void previewRef.current?.requestFullscreen().catch((e) => showToast('error', message(e)));
                        }}
                      >
                        切换全屏
                      </button>
                    )}
                    <button onClick={() => setTryKey((k) => k + 1)}>
                      重新试用
                    </button>
                  </div>
                )}
              </div>
              {preview ? (
                <div className={mode === 'compare' ? 'design-comparison' : ''}>
                  <DesignPlayer
                    key={preview.versionId + '-' + tryKey}
                    manifest={preview.manifest}
                    versionId={preview.versionId}
                  />
                  {mode === 'compare' && (
                    <DesignCanvas
                      key={preview.versionId}
                      graph={preview.manifest.graph}
                      layout={draft.layout}
                      relation="interaction"
                    />
                  )}
                </div>
              ) : (
                <p>{chosen ? '正在读取可运行版本…' : '完成一次生成后即可在这里试玩。'}</p>
              )}
            </section>
          )}
          {(generationPending || run?.status === 'candidate_ready') && (
            <section className="design-box button-group-container">
              <h2>{run ? `生成任务 · ${runLabels[run.status]}` : '生成任务'}</h2>
              {generationPending && (
                <div className="button-group">
                  <button onClick={() => setPollKey((k) => k + 1)}>刷新状态</button>
                  <button
                    disabled={!pending(run)}
                    onClick={() => perform(() => action('cancel'))}
                  >
                    取消任务
                  </button>
                </div>
              )}
              {run?.status === 'candidate_ready' && (
                <div className="button-group">
                  <button onClick={previewCandidate}>对照候选</button>
                  <button
                    className="primary"
                    disabled={dirty}
                    onClick={() => perform(() => action('accept'))}
                  >
                    采用候选
                  </button>
                  <button onClick={() => perform(() => action('discard'))}>放弃候选</button>
                </div>
              )}
            </section>
          )}
          {!!baseline && (
            <section className="design-box design-fields button-group-container">
              <h2>版本与发布</h2>
              <div className="design-row">
                <label className="design-check">
                  <input
                    type="checkbox"
                    checked={publicWork}
                    onChange={(e) => setPublicWork(e.target.checked)}
                  />
                  在作品广场公开
                </label>
                <button onClick={() =>
                    perform(async () => {
                      const savedWork = await designs.publish(id, baseline, saved.title, publicWork);
                      setWorkId(savedWork.work.id);
                      showToast('success', '已发布当前采用版本。');
                    })
                  }
                >
                  发布当前采用版本
                </button>
                {workId && <Link to={'/works/' + workId}>打开已发布作品</Link>}
              </div>
              <details>
                <summary>版本历史（{versions.length}）</summary>
                <ul className="design-history">
                  {versions.map((v) => (
                    <li key={v.versionId}>
                      <span>
                        {new Date(v.createdAt).toLocaleString()} {v.versionId === baseline ? '· 当前' : ''}
                      </span>
                      <div className="button-group">
                        <button onClick={() => {
                            setChosen(v.versionId);
                            setMode('play');
                          }}
                        >
                          试玩
                        </button>
                        {v.versionId !== baseline && (
                          <button
                            disabled={dirty}
                            onClick={() =>
                              perform(async () => {
                                if (!window.confirm('将该版本设为当前采用版本？')) return;
                                const next = await designs.restore(id, v.versionId, baseline);
                                replaceProject(next);
                                setChosen(next.currentVersionId ?? '');
                                setVersionKey((k) => k + 1);
                                setWorkId(null);
                              })
                            }
                          >
                            恢复此版本
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </details>
            </section>
          )}
        </div>
      </fieldset>
      {busy && <p role="status">正在处理…</p>}
    </>
  );
}

export default function DesignEditor() {
  const { projectId = '' } = useParams();
  const showToast = useUIStore((state) => state.showToast);
  const [project, setProject] = useState<Project | null>(null);
  const [failedProjectId, setFailedProjectId] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    designs
      .get(projectId, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setProject(value);
      })
      .catch((e) => {
        if (controller.signal.aborted) return;
        setFailedProjectId(projectId);
        showToast('error', message(e));
      });
    return () => controller.abort();
  }, [projectId, retry, showToast]);
  return (
    <main className="design-shell design-editor">
      {project?.projectId === projectId ? (
        <Workspace
          key={projectId}
          initial={project}
        />
      ) : (
        <div className="design-heading">
          <div className="design-heading-main">
            <BackToWorkbench />
            {failedProjectId === projectId ? (
              <button
                className="retry-button"
                type="button"
                onClick={() => {
                  setFailedProjectId(null);
                  setRetry((n) => n + 1);
                }}
              >
                重新加载设计
              </button>
            ) : (
              <p role="status">正在读取设计…</p>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
