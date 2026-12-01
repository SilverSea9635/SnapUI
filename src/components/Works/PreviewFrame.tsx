import { useState } from 'react';
import { LivePreview } from '@/components/Preview/LivePreview';
import { CodeSurface } from './CodeSurface';
import { useInView } from './useInView';
import { countCodeLines } from '@/utils/works';
import { WorkThumbnail } from './WorkThumbnail';
import DesignPlayer from '@/design/DesignPlayer';
import type { DesignManifest } from '@/design/types';
import './PreviewFrame.css';

type Props = {
  code: string;
  manifest?: DesignManifest;
  versionId?: string;
  title?: string;
  /** 是否延迟到进入视口才编译（广场卡片开启，详情页关闭） */
  lazy?: boolean;
  initialView?: 'preview' | 'source';
  /** 预览区高度，默认 260px；传 'auto' 时随内容撑开 */
  height?: number | 'auto';
  /**
   * 嵌在卡片里使用时置为 true：去掉外框与工具栏，仅展示缩略预览。源码在放大窗口中查看。
   */
  bare?: boolean;
};

/** 列表展示缩略图，作品详情可切换实时预览与源码。 */
export function PreviewFrame({
  code,
  manifest,
  versionId,
  title,
  lazy = false,
  initialView = 'preview',
  height = 260,
  bare = false,
}: Props) {
  const [view, setView] = useState<'preview' | 'source'>(initialView);
  const { ref, inView } = useInView<HTMLDivElement>();

  const shouldRender = !lazy || inView;
  const previewHeight = height === 'auto' ? undefined : height;
  if (manifest && versionId) {
    return (
      <div
        ref={ref}
        className="preview-frame__stage"
        style={{ height: previewHeight, overflow: 'auto' }}
      >
        {shouldRender && <DesignPlayer
          manifest={manifest}
          versionId={versionId}
                         />}
      </div>
    );
  }

  return (
    <div
      className={`preview-frame${bare ? ' preview-frame--bare' : ''}`}
      ref={ref}
    >
      {!bare && (
        <div className="preview-frame__toolbar">
          <div
            className="preview-frame__toggle"
            role="group"
            aria-label={title ? `《${title}》显示内容` : '显示内容'}
          >
            <button
              className="preview-frame__toggle-btn"
              onClick={() => setView('preview')}
              aria-pressed={view === 'preview'}
              type="button"
            >
              预览
            </button>
            <button
              className="preview-frame__toggle-btn"
              onClick={() => setView('source')}
              aria-pressed={view === 'source'}
              type="button"
            >
              源码
            </button>
          </div>
          {view === 'source' && <span className="preview-frame__lines">{countCodeLines(code)} 行</span>}
        </div>
      )}

      <div
        className="preview-frame__stage"
        style={previewHeight ? { height: previewHeight } : undefined}
      >
        {!bare && view === 'source' ? (
          shouldRender ? <CodeSurface
            code={code}
            maxHeight={height === 'auto' ? undefined : height - 40}
                         /> : null
        ) : shouldRender ? (
          bare && previewHeight ? <WorkThumbnail code={code} /> : (
            <LivePreview
              code={code}
              compact={bare}
            />
          )
        ) : (
          <div className="preview-frame__pending">
            <span className="preview-frame__pending-bar" />
            <span className="preview-frame__pending-bar preview-frame__pending-bar--short" />
            <span className="preview-frame__pending-bar" />
          </div>
        )}
      </div>
    </div>
  );
}
