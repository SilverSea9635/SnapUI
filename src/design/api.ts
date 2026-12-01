import { del, get, patch, post } from '@/utils/request';
import type { DesignGraph, DesignLayout, DesignManifest } from './types';

export type Project = {
  projectId: string;
  title: string;
  graph: DesignGraph;
  layout: DesignLayout;
  draftRevision: number;
  currentVersionId: string | null;
  activeRunId: string | null;
};
export type ProjectSummary = Pick<Project, 'projectId' | 'title' | 'draftRevision' | 'currentVersionId'> & {
  updatedAt: string;
};
export type Version = { versionId: string; parentVersionId?: string | null; createdAt: string };
export type Plan = {
  planId: string;
  writeNodeIds: string[];
  reuseNodeIds: string[];
  verifyNodeIds: string[];
  reasons: { nodeId: string; reason: string }[];
};
export type Run = {
  runId: string;
  status: 'queued' | 'running' | 'candidate_ready' | 'accepted' | 'cancelled' | 'failed' | 'discarded';
  candidateVersionId?: string;
  manifest?: DesignManifest | null;
  diagnostics?: unknown;
};

const base = '/api/designs';
const path = (id: string) => base + '/' + encodeURIComponent(id);
const runPath = (
  id: string,
  runId: string
) => path(id) + '/runs/' + encodeURIComponent(runId);
const versionPath = (
  id: string,
  versionId: string
) =>
  path(id) + '/versions/' + encodeURIComponent(versionId);

export const designs = {
  list: (signal?: AbortSignal) => get<{ projects: ProjectSummary[] }>(base, { signal }),
  create: (body: Pick<Project, 'title' | 'graph' | 'layout'>) => post<Project>(base, body),
  deleteDraft: ({ projectId, updatedAt }: ProjectSummary) =>
    del<{ deleted: boolean }>(path(projectId), { data: { expectedUpdatedAt: updatedAt } }),
  get: (
    id: string,
    signal?: AbortSignal
  ) => get<Project>(path(id), { signal }),
  save: (
    id: string,
    body: { expectedDraftRevision: number; graph?: DesignGraph; layout?: DesignLayout; title?: string },
  ) => patch<Project>(path(id) + '/draft', body),
  suggest: (
    id: string,
    body: { expectedDraftRevision: number; instruction: string; targetNodeIds: string[]; modelProfileId: string },
  ) => post<{ graph: DesignGraph }>(path(id) + '/suggestions', body, { timeout: 125000 }),
  plan: (
    id: string,
    project: Project,
    targetNodeIds: string[]
  ) =>
    post<Plan>(path(id) + '/plans', {
      draftRevision: project.draftRevision,
      baseVersionId: project.currentVersionId,
      targetNodeIds,
    }),
  run: (
    id: string,
    planId: string,
    idempotencyKey: string,
    modelProfileId: string
  ) =>
    post<{ runId: string; status: Run['status'] }>(path(id) + '/runs', { planId, idempotencyKey, modelProfileId }),
  status: (
    id: string,
    runId: string,
    signal?: AbortSignal
  ) => get<Run>(runPath(id, runId), { signal }),
  runAction: (
    id: string,
    runId: string,
    action: 'accept' | 'discard' | 'cancel',
    project: Project
  ) =>
    post<Run>(runPath(id, runId) + '/' + action, {
      expectedDraftRevision: project.draftRevision,
      expectedCurrentVersion: project.currentVersionId,
    }),
  versions: (
    id: string,
    signal?: AbortSignal
  ) =>
    get<{ versions: Version[] }>(path(id) + '/versions', { signal }),
  version: (
    id: string,
    versionId: string,
    signal?: AbortSignal
  ) =>
    get<{ versionId: string; manifest: DesignManifest }>(versionPath(id, versionId), { signal }),
  restore: (
    id: string,
    versionId: string,
    expectedCurrentVersion: string | null
  ) =>
    post<Project>(versionPath(id, versionId) + '/restore', { expectedCurrentVersion }),
  publish: (
    projectId: string,
    versionId: string,
    title: string,
    isPublic: boolean
  ) =>
    post<{ work: { id: number } }>('/api/works', { projectId, versionId, title, isPublic }),
};
