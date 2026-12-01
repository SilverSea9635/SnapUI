import { useEffect, useState, type Ref } from 'react';
import { fetchImageAttachment, type ImageAttachment } from '@/api/attachments';
import { SelectField } from '@/components/SelectField';
import type { DesignGraph, DesignNode } from './types';
import { designFields, nodeNames } from './graphEditor';

function ImageReference({ id }: { id: string }) {
  const [attachment, setAttachment] = useState<ImageAttachment | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    let active = true;
    fetchImageAttachment(id)
      .then(({ attachment }) => {
        if (active) setAttachment(attachment);
      })
      .catch(() => {
        if (active) setUnavailable(true);
      });
    return () => {
      active = false;
    };
  }, [id]);
  if (unavailable) return <small>图片暂时无法加载</small>;
  return attachment ? (
    <img
      className="design-ref-img"
      src={attachment.url}
      alt={attachment.fileName}
    />
  ) : (
    <small>正在加载参考图…</small>
  );
}

type Props = {
  node: DesignNode;
  graph: DesignGraph;
  nameRef: Ref<HTMLInputElement>;
  onChange: (node: DesignNode) => void;
  onUpload: (file: File) => void;
  locked: boolean;
};
export function NodeInspector({ node, graph, nameRef, onChange, onUpload, locked }: Props) {
  const fields = designFields(graph);
  const field = (
    key: string,
    value: string | boolean
  ) => {
    const props = { ...node.props };
    if (value === '') delete props[key];
    else props[key] = value;
    onChange({ ...node, props });
  };
  return (
    <div className="design-fields">
      <h3>{nodeNames[node.type]}属性</h3>
      <label>
        节点名称
        <input
          ref={nameRef}
          value={node.label}
          maxLength={120}
          onChange={(e) => onChange({ ...node, label: e.target.value })}
        />
      </label>
      {['text', 'button', 'feedback', 'page', 'reference', 'action'].includes(node.type) && (
        <label>
          {node.type === 'reference' ? '参考说明' : '显示文字'}
          <textarea
            rows={2}
            value={String(node.props.text ?? '')}
            onChange={(e) => field('text', e.target.value)}
          />
        </label>
      )}
      {!['reference', 'rule', 'action'].includes(node.type) && (
        <label>
          局部设计说明
          <textarea
            rows={2}
            maxLength={2000}
            placeholder="例如：给这一处使用留白充足的布局"
            value={String(node.props.instruction ?? '')}
            onChange={(e) => field('instruction', e.target.value)}
          />
        </label>
      )}
      {node.type === 'button' && (
        <label>
          按钮背景色
          <input
            placeholder="#3559d4"
            value={String(node.props.backgroundColor ?? '')}
            onChange={(e) => field('backgroundColor', e.target.value)}
          />
        </label>
      )}
      {node.type === 'input' && (
        <>
          <SelectField
            label="输入类型"
            value={node.props.inputType === 'password' ? 'password' : 'text'}
            options={[{ value: 'text', label: '普通文本' }, { value: 'password', label: '密码' }]}
            onChange={(value) => field('inputType', value)}
            disabled={locked}
          />
          <label>
            占位文字
            <input
              value={String(node.props.placeholder ?? '')}
              onChange={(e) => field('placeholder', e.target.value)}
            />
          </label>
        </>
      )}
      {(node.type === 'input' || node.type === 'upload') && (
        <label className="design-check">
          <input
            type="checkbox"
            checked={node.props.required === true}
            onChange={(e) => field('required', e.target.checked)}
          />
          {node.type === 'input' ? '必填' : '必须上传'}
        </label>
      )}
      {['button', 'text', 'feedback'].includes(node.type) && (
        <label>
          文字颜色
          <input
            placeholder="#4263eb"
            value={String(node.props.color ?? '')}
            onChange={(e) => field('color', e.target.value)}
          />
        </label>
      )}
      {node.type === 'page' && (
        <label className="design-check">
          <input
            type="checkbox"
            checked={node.props.entry === true}
            onChange={(e) => field('entry', e.target.checked)}
          />
          起始页面
        </label>
      )}
      {node.type === 'rule' && (
        <div className="design-rule-field">
          <SelectField
            label="检查字段是否有内容"
            value={String(node.props.fieldId ?? '')}
            options={[{ value: '', label: '直接通过' }, ...fields.map((f) => ({ value: f.id, label: f.label || nodeNames[f.type] }))]}
            onChange={(value) => field('fieldId', value)}
            disabled={locked}
          />
          <small>选择字段后，有内容走「通过」，为空走「未通过」。</small>
        </div>
      )}
      {node.type === 'action' && (
        <SelectField
          label="执行动作"
          value={node.props.action === 'login' ? 'login' : ''}
          options={[{ value: '', label: '继续下一步' }, { value: 'login', label: '模拟登录请求' }]}
          onChange={(value) => field('action', value)}
          disabled={locked}
        />
      )}
      {node.type === 'feedback' && (
        <SelectField
          label="提示位置"
          value={String(node.props.placement ?? '')}
          options={[
            { value: '', label: '使用容器内的位置' },
            ...fields.map((f) => ({ value: 'after:' + f.id, label: f.label + ' 下方' })),
          ]}
          onChange={(value) => field('placement', value)}
          disabled={locked}
        />
      )}
      {node.type === 'reference' && (
        <>
          {typeof node.props.attachmentId === 'string' && (
            <ImageReference
              key={node.props.attachmentId}
              id={node.props.attachmentId}
            />
          )}
          <label>
            参考图片（2 MB 以内）
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onUpload(file);
                e.target.value = '';
              }}
            />
          </label>
        </>
      )}
    </div>
  );
}
