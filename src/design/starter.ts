import type { DesignEdge, DesignGraph, DesignLayout, DesignNode } from './types';

function contains(
  parent: string,
  child: string
): DesignEdge {
  return { id: parent + '-' + child, type: 'contains', source: parent, sourcePort: 'children', target: child, targetPort: 'in' };
}

function connects(
  source: string,
  sourcePort: string,
  target: string
): DesignEdge {
  return { id: source + '-' + sourcePort, type: 'interaction', source, sourcePort, target, targetPort: 'in' };
}

const nodes: DesignNode[] = [
  { id: 'submission', type: 'page', label: '摄影作品征集', props: { entry: true } },
  { id: 'form', type: 'form', label: '投稿表单', props: {} },
  { id: 'intro', type: 'text', label: '投稿说明', props: { text: '选一张你想与大家分享的照片。' } },
  { id: 'photo', type: 'upload', label: '摄影作品', props: {} },
  { id: 'caption', type: 'input', label: '作品名称', props: { placeholder: '给作品起个名字' } },
  { id: 'submit', type: 'button', label: '提交作品', props: { text: '提交作品' } },
  { id: 'validate', type: 'rule', label: '检查作品', props: { fieldId: 'photo' } },
  { id: 'missingHint', type: 'feedback', label: '缺少作品提示', props: { text: '请先选择要投稿的照片。', placement: 'after:photo' } },
  { id: 'success', type: 'page', label: '投稿成功', props: {} },
  { id: 'thanks', type: 'text', label: '成功反馈', props: { text: '已收到你的摄影作品，谢谢分享。' } },
];

export const starterGraph: DesignGraph = {
  schemaVersion: 1,
  nodes,
  edges: [
    contains('submission', 'form'),
    ...['intro', 'photo', 'caption', 'submit', 'missingHint'].map(id => contains('form', id)),
    contains('success', 'thanks'),
    connects('submit', 'click', 'validate'),
    connects('validate', 'invalid', 'missingHint'),
    connects('validate', 'valid', 'success'),
  ],
};

export const starterLayout: DesignLayout = {
  submission: { x: 20, y: 150 }, form: { x: 230, y: 150 },
  intro: { x: 445, y: 0 }, photo: { x: 445, y: 100 },
  caption: { x: 445, y: 200 }, submit: { x: 445, y: 300 },
  validate: { x: 655, y: 300 }, missingHint: { x: 880, y: 140 },
  success: { x: 880, y: 350 }, thanks: { x: 1090, y: 350 },
};

const loginNodes: DesignNode[] = [
  { id: 'login', type: 'page', label: '登录', props: { entry: true } },
  { id: 'login-form', type: 'form', label: '登录表单', props: {} },
  { id: 'account', type: 'input', label: '账号', props: { required: true } },
  { id: 'password', type: 'input', label: '密码', props: { inputType: 'password', required: true } },
  { id: 'code', type: 'input', label: '验证码', props: {} },
  { id: 'submit-login', type: 'button', label: '登录', props: {} },
  { id: 'forgot-password', type: 'button', label: '忘记密码', props: {} },
  { id: 'login-request', type: 'action', label: '登录请求', props: { action: 'login' } },
  { id: 'home', type: 'page', label: '主页', props: {} },
  { id: 'welcome', type: 'text', label: '登录成功，欢迎来到主页。', props: {} },
  { id: 'login-failed', type: 'feedback', label: '登录失败，请检查账号和密码后重试。', props: { placement: 'after:password' } },
  { id: 'reset-password', type: 'page', label: '重置密码', props: {} },
  { id: 'reset-help', type: 'text', label: '在这里继续密码重置流程。', props: {} },
];

export const loginGraph: DesignGraph = {
  schemaVersion: 1,
  nodes: loginNodes,
  edges: [
    contains('login', 'login-form'),
    ...['account', 'password', 'code', 'submit-login', 'forgot-password', 'login-failed']
      .map(id => contains('login-form', id)),
    contains('home', 'welcome'),
    contains('reset-password', 'reset-help'),
    connects('submit-login', 'click', 'login-request'),
    connects('login-request', 'success', 'home'),
    connects('login-request', 'failure', 'login-failed'),
    connects('forgot-password', 'click', 'reset-password'),
  ],
};

export const loginLayout: DesignLayout = {
  login: { x: 20, y: 240 }, 'login-form': { x: 240, y: 240 },
  account: { x: 460, y: 0 }, password: { x: 460, y: 100 }, code: { x: 460, y: 200 },
  'submit-login': { x: 460, y: 300 }, 'forgot-password': { x: 460, y: 400 },
  'login-request': { x: 680, y: 275 }, 'login-failed': { x: 900, y: 115 },
  home: { x: 900, y: 275 }, welcome: { x: 1120, y: 275 },
  'reset-password': { x: 900, y: 430 }, 'reset-help': { x: 1120, y: 430 },
};
