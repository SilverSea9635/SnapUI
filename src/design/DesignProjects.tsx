import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { designs, type ProjectSummary } from './api';
import { SelectField } from '@/components/SelectField';
import { useUIStore } from '@/stores';
import { RequestError } from '@/utils/request';
import { formatDateTime } from '@/utils/works';
import { loginGraph, loginLayout, starterGraph, starterLayout } from './starter';
import './design.css';

const templates = {
  empty: { title: '未命名设计', graph: { schemaVersion: 1 as const, nodes: [], edges: [] }, layout: {} },
  submission: { title: '摄影投稿', graph: starterGraph, layout: starterLayout },
  login: { title: '登录流程', graph: loginGraph, layout: loginLayout },
};

export default function DesignProjects() {
  const navigate = useNavigate();
  const showToast = useUIStore((state) => state.showToast);
  const [name, setName] = useState('');
  const [template, setTemplate] = useState<keyof typeof templates>('empty');
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null);
  const [listFailed, setListFailed] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    designs
      .list(controller.signal)
      .then(({ projects }) => {
        if (!controller.signal.aborted) {
          setProjects(projects);
          setListFailed(false);
        }
      })
      .catch((e) => {
        if (controller.signal.aborted) return;
        setListFailed(true);
        showToast('error', e instanceof Error ? e.message : '项目列表加载失败');
      });
    return () => controller.abort();
  }, [reload, showToast]);
  async function create() {
    if (creating) return;
    setCreating(true);
    try {
      const start = templates[template];
      const project = await designs.create({ ...start, title: name.trim() || start.title });
      navigate('/designs/' + encodeURIComponent(project.projectId));
    } catch (e) {
      showToast('error', e instanceof Error ? e.message : '创建项目失败');
    } finally {
      setCreating(false);
    }
  }

  async function deleteDraft(project: ProjectSummary) {
    if (deletingId || !window.confirm(`删除草稿「${project.title}」？此操作无法撤销。`)) return;
    setDeletingId(project.projectId);
    try {
      await designs.deleteDraft(project);
      setProjects((current) => current?.filter((item) => item.projectId !== project.projectId) ?? current);
      showToast('success', '草稿已删除');
    } catch (error) {
      showToast('error', error instanceof Error ? error.message : '删除草稿失败');
      if (error instanceof RequestError && (error.status === 404 || error.status === 409)) {
        setReload((value) => value + 1);
      }
    } finally {
      setDeletingId(null);
    }
  }
  const empty = projects?.length === 0;
  const showCreate = createOpen || empty;
  return (
    <main className="design-shell design-library">
      <header className="design-library__header">
        <h1>设计项目</h1>
        {!empty && (
          <button
            className={createOpen ? undefined : 'primary'}
            type="button"
            disabled={creating}
            aria-controls="design-create"
            aria-expanded={showCreate}
            onClick={() => setCreateOpen(!createOpen)}
          >
            {createOpen ? '收起表单' : '新建项目'}
          </button>
        )}
      </header>
      <form
        id="design-create"
        className="design-create"
        hidden={!showCreate}
        onSubmit={(event) => {
          event.preventDefault();
          void create();
        }}
      >
        {empty && <h2>创建第一个项目</h2>}
        <label>
          项目名称
          <input
            placeholder="可留空"
            maxLength={100}
            disabled={creating}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <SelectField
          className="design-create__start"
          label="起点"
          value={template}
          disabled={creating}
          options={[
            { value: 'empty', label: '空白画布' },
            { value: 'submission', label: '摄影投稿示例' },
            { value: 'login', label: '登录流程示例' },
          ]}
          onChange={(value) => setTemplate(value as keyof typeof templates)}
        />
        <button
          className="primary"
          type="submit"
          disabled={creating}
        >
          {creating ? '正在创建…' : '创建项目'}
        </button>
      </form>
      {listFailed && (
        <button
          className="retry-button"
          type="button"
          onClick={() => {
            setListFailed(false);
            setReload((value) => value + 1);
          }}
        >
          重新读取项目
        </button>
      )}
      {!projects && !listFailed && <p role="status">正在读取项目…</p>}
      {projects && projects.length > 0 && (
        <section aria-label="我的项目">
          <div
            className="design-project-labels"
            aria-hidden="true"
          >
            <span>项目名称</span><span>版本</span><span>上次更新</span>
          </div>
          <ul className="design-project-list">
            {projects.map((project) => (
              <li key={project.projectId}>
                <Link to={'/designs/' + encodeURIComponent(project.projectId)}>
                  <strong>{project.title}</strong>
                  <span className="design-project-version">
                    {project.currentVersionId ? '已采用版本' : '草稿'}，修订 {project.draftRevision}
                  </span>
                  <time dateTime={project.updatedAt}>{formatDateTime(project.updatedAt)}</time>
                </Link>
                {project.currentVersionId === null && (
                  <button
                    className="design-project-delete"
                    type="button"
                    aria-label={`删除草稿 ${project.title}`}
                    disabled={deletingId !== null}
                    onClick={() => void deleteDraft(project)}
                  >
                    {deletingId === project.projectId ? '正在删除…' : '删除草稿'}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
