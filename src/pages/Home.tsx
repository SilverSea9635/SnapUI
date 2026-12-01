import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { LivePreview } from '@/components/Preview/LivePreview.tsx';
import { discardImageAttachment, uploadImageAttachment } from '@/api/attachments';
import { useAuthStore, useUIStore } from '@/stores';
import { readFileAsDataUrl } from '@/utils/file';
import { validateScreenshot } from '@/chat/chatUtils';
import './Home.css';

const EXAMPLES = [
  {
    title: '进度条',
    file: 'ProgressRing.tsx',
    hint: '拖动滑块，调整完成进度',
    prompt: '生成一个带动画的圆形进度指示器组件',
    code: `function Component() {
  const [value, setValue] = React.useState(72);
  const radius = 44;
  const circumference = 2 * Math.PI * radius;

  return (
    <div style={{ display: 'grid', justifyItems: 'center', gap: 14 }}>
      <div style={{ position: 'relative', width: 112, height: 112 }}>
        <svg width="112" height="112" viewBox="0 0 112 112" aria-hidden="true">
          <circle cx="56" cy="56" r={radius} fill="none"
            stroke="var(--bg-card-hover, #eaf0f8)" strokeWidth="9" />
          <circle cx="56" cy="56" r={radius} fill="none"
            stroke="var(--accent, #354fc3)" strokeWidth="9"
            strokeDasharray={circumference}
            strokeDashoffset={circumference * (1 - value / 100)}
            strokeLinecap="round" transform="rotate(-90 56 56)" />
        </svg>
        <output htmlFor="progress-value" style={{
          position: 'absolute', inset: 0, display: 'grid', placeItems: 'center',
          fontSize: 26, fontWeight: 700, fontVariantNumeric: 'tabular-nums'
        }}>{value}%</output>
      </div>
      <input id="progress-value" aria-label="完成进度" type="range" min="0" max="100"
        value={value} onChange={e => setValue(Number(e.target.value))}
        style={{ width: '76%', height: 24, accentColor: 'var(--accent, #354fc3)' }} />
    </div>
  );
}`,
  },
  {
    title: '渐变按钮',
    file: 'GradientButton.tsx',
    hint: '悬停或聚焦，查看按钮动效',
    prompt: '生成一个渐变按钮，带有悬停动画效果',
    code: `function Component() {
  return (
    <>
      <style>{\`
        .gradient-button {
          padding: 12px 24px;
          border: 0;
          border-radius: 8px;
          color: white;
          background: linear-gradient(120deg, #334eb9, #6850ac);
          font: inherit;
          font-weight: 600;
          cursor: pointer;
        }
        .gradient-button:is(:hover, :focus-visible) {
          box-shadow: 0 4px 12px rgb(52 65 138 / 30%);
          transform: translateY(-2px);
        }
      \`}</style>
      <button className="gradient-button">开始创作</button>
    </>
  );
}`,
  },
  {
    title: '标签页',
    file: 'ProjectTabs.tsx',
    hint: '切换标签，查看对应内容',
    prompt: '生成一个可点击切换的内容标签页组件',
    code: `function Component() {
  const [active, setActive] = React.useState(0);
  const tabs = ['概览', '详情', '设置'];
  const contents = ['查看项目的最新进展。', '检查组件结构与交互。', '管理项目的显示偏好。'];

  return (
    <div>
      <div role="group" aria-label="切换内容" style={{ display: 'flex', gap: 8 }}>
        {tabs.map((tab, i) => (
          <button key={tab} aria-pressed={active === i} onClick={() => setActive(i)}
            style={{ flex: 1, padding: '8px 0', border: 0, borderRadius: 6,
              color: active === i ? 'var(--accent)' : 'var(--text-secondary)',
              background: active === i ? 'var(--accent-glow)' : 'transparent',
              fontSize: 14, cursor: 'pointer' }}>{tab}</button>
        ))}
      </div>
      <p style={{ paddingTop: 18, fontSize: 14 }}>{contents[active]}</p>
    </div>
  );
}`,
  },
] as const;

type ResumeDraft = { prompt: string; imageKey: string };

// 登录期间，选中的原图仅留在当前标签页的内存中。
let signInImage: { key: string; file: File } | null = null;

function Home() {
  const navigate = useNavigate();
  const location = useLocation();
  const resume = (location.state as { resumeDraft?: ResumeDraft } | null)?.resumeDraft;
  const resumedFile = resume && signInImage?.key === resume.imageKey ? signInImage.file : undefined;
  const token = useAuthStore(state => state.token);
  const promptInput = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const upload = useRef<AbortController | null>(null);
  const [prompt, setPrompt] = useState(resume?.prompt ?? '');
  const [file, setFile] = useState<File | null>(resumedFile ?? null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [errorField, setErrorField] = useState<'prompt' | 'image' | null>(null);
  const showToast = useUIStore((state) => state.showToast);
  const [uploading, setUploading] = useState(false);
  const [active, setActive] = useState(0);
  const [view, setView] = useState<'preview' | 'code'>('preview');
  const example = EXAMPLES[active];

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => () => upload.current?.abort(), []);

  const create = useCallback(async (
    description: string,
    screenshot: File | null
  ) => {
    if (upload.current) return;
    if (!description && !screenshot) {
      setErrorField('prompt');
      promptInput.current?.focus();
      showToast('error', '请写下组件需求，或选择一张参考图。');
      return;
    }
    if (!screenshot) {
      navigate('/chat', { state: { prompt: description } });
      return;
    }
    if (!token) {
      const key = crypto.randomUUID();
      signInImage = { key, file: screenshot };
      const resumeDraft = { prompt: description, imageKey: key };
      navigate('/login', { state: { from: '/', fromState: { resumeDraft } } });
      return;
    }

    const controller = new AbortController();
    upload.current = controller;
    setUploading(true);
    setErrorField(null);
    try {
      const data = await readFileAsDataUrl(screenshot);
      if (controller.signal.aborted) return;
      const { attachment } = await uploadImageAttachment(data, screenshot.type, screenshot.name);
      if (controller.signal.aborted) {
        void discardImageAttachment(attachment.id).catch(() => {});
        return;
      }
      navigate('/chat', { state: { prompt: description, attachment } });
    } catch (reason) {
      if (!controller.signal.aborted) {
        setErrorField('image');
        showToast('error', reason instanceof Error ? reason.message : '参考图上传失败，请重试。');
      }
    } finally {
      upload.current = null;
      if (!controller.signal.aborted) setUploading(false);
    }
  }, [navigate, token, showToast]);

  useEffect(() => {
    if (!resume) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      navigate('/', { replace: true, state: null });
      signInImage = null;
      if (resumedFile) void create(resume.prompt, resumedFile);
      else {
        setErrorField('image');
        showToast('error', '登录期间页面已重新加载，请重新选择参考图。');
      }
    });
    return () => { cancelled = true; };
  }, [resume, resumedFile, create, navigate, showToast]);

  const selectFile = (event: React.ChangeEvent<HTMLInputElement>) => {
    const next = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!next) return;
    const issue = validateScreenshot(next);
    setErrorField(issue ? 'image' : null);
    if (issue) showToast('error', issue);
    else setFile(next);
  };

  const fillExample = () => {
    setPrompt(example.prompt);
    setErrorField(null);
    promptInput.current?.focus();
  };

  return (
    <main className="studio-home">
      <header className="studio-heading">
        <h1>新建组件</h1>
        <p>写下需求或选择一张参考图，在对话中预览和调整 React 组件。</p>
      </header>
      <div className="studio-workspace">
        <form
          className="creation-form button-group-container"
          noValidate
          onSubmit={event => {
            event.preventDefault();
            void create(prompt.trim(), file);
          }}
        >
          <div className="home-field">
            <div className="home-label-row">
              <label
                className="home-label"
                htmlFor="idea-prompt"
              >
                组件需求
              </label>
              <button
                type="button"
                className="text-action"
                disabled={uploading}
                onClick={fillExample}
              >
                填入示例需求
              </button>
            </div>
            <textarea
              id="idea-prompt"
              ref={promptInput}
              value={prompt}
              aria-invalid={errorField === 'prompt' || undefined}
              onChange={event => {
                setPrompt(event.target.value);
                setErrorField(null);
              }}
              disabled={uploading}
              placeholder="例如，做一个任务面板，按状态分组，能勾选任务并查看进度。"
              rows={4}
            />
          </div>
          <div className="home-field">
            <div
              className="reference-field button-group"
              role="group"
              aria-label="参考图（可选）"
            >
              <input
                ref={fileInput}
                hidden
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={selectFile}
              />
              <button
                className="reference-picker"
                type="button"
                disabled={uploading}
                onClick={() => fileInput.current?.click()}
                aria-invalid={errorField === 'image' || undefined}
                aria-label={file ? `更换参考图，${file.name}` : undefined}
              >
                <span
                  className="reference-art"
                  aria-hidden="true"
                >
                  {file && previewUrl ? (
                    <img
                      src={previewUrl}
                      alt=""
                    />
                  ) : (
                    <svg
                      width="24"
                      height="24"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <rect
                        x="3"
                        y="4"
                        width="18"
                        height="16"
                        rx="2"
                      />
                      <circle
                        cx="8.5"
                        cy="9"
                        r="1.4"
                      />
                      <path d="m4 17 4.5-4 3.2 2.8L16 11l5 5" />
                    </svg>
                  )}
                </span>
                <span className="reference-copy">
                  <strong>{file?.name ?? '添加参考图（可选）'}</strong>
                  <small>{file ? '点击更换图片' : 'PNG、JPEG、WebP，最大 2 MB'}</small>
                </span>
              </button>
              {file && (
                <button
                  type="button"
                  className="reference-remove"
                  disabled={uploading}
                  onClick={() => {
                    setFile(null);
                    setErrorField(null);
                  }}
                >
                  移除
                </button>
              )}
            </div>
          </div>
          <div className="creation-actions">
            <button
              type="submit"
              className="home-primary"
              disabled={uploading}
            >
              {uploading ? '正在准备参考图…' : '生成组件'}
            </button>
          </div>
        </form>

        <section
          className="examples button-group-container"
          aria-labelledby="examples-title"
        >
          <div className="examples-heading">
            <h2 id="examples-title">组件示例</h2>
            <Link to="/gallery">作品广场</Link>
          </div>
          <div
            className="example-picker button-group"
            role="group"
            aria-label="选择示例"
          >
            {EXAMPLES.map((
              item,
              index
            ) => (
              <button
                key={item.file}
                type="button"
                aria-pressed={index === active}
                onClick={() => setActive(index)}
              >
                {item.title}
              </button>
            ))}
          </div>
          <div className="demo-window">
            <div className="demo-toolbar">
              <span>{example.file}</span>
              <button
                className="text-action"
                type="button"
                aria-pressed={view === 'code'}
                onClick={() => setView(view === 'code' ? 'preview' : 'code')}
              >
                {view === 'preview' ? '查看源码' : '返回预览'}
              </button>
            </div>
            {view === 'preview' ? (
              <div className="demo-canvas">
                <div className="demo-sample">
                  <LivePreview
                    code={example.code}
                    compact
                  />
                </div>
              </div>
            ) : (
              <pre
                className="demo-code"
                tabIndex={0}
                aria-label={example.file}
              >
                <code>{example.code}</code>
              </pre>
            )}
            <div className="demo-caption">
              <p>{view === 'preview' ? example.hint : 'React 组件源码'}</p>
              <Link
                to="/chat"
                state={{ prompt: example.prompt }}
              >
                用此示例创作
              </Link>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}

export default Home;
