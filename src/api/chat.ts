import type { ImageAttachment } from './attachments';
import { del, get, post } from '@/utils/request';

export type Conversation = { id: string; title: string; createdAt: string };

export type ConversationMessage = {
  id: string | number;
  role: 'user' | 'assistant';
  content: string | Array<{
    type: string;
    text?: string;
    attachment?: ImageAttachment;
    imageUnavailable?: boolean;
  }>;
  createdAt: string;
};

export function fetchConversations(
  page = 1,
  pageSize = 20,
  signal?: AbortSignal
) {
  return get<{
    total: number;
    page: number;
    pageSize: number;
    conversations: Conversation[];
  }>(`/api/history?page=${page}&pageSize=${pageSize}`, { signal });
}

export function fetchConversationDetail(
  conversationId: string,
  { before, signal }: { before?: number; signal?: AbortSignal }
) {
  const query = new URLSearchParams({ limit: '20' });
  if (before !== undefined) query.set('before', String(before));
  return get<{
    conversationId: string;
    title: string;
    createdAt: string;
    messages: ConversationMessage[];
    nextCursor: number | null;
  }>(`/api/history/${encodeURIComponent(conversationId)}?${query}`, { signal });
}

export function createConversationApi(
  title?: string,
  signal?: AbortSignal
) {
  return post<{ conversationId: string }>('/api/history', { title }, { signal });
}

export function deleteConversationApi(conversationId: string) {
  return del<{ conversationId: string; cleared: boolean }>(`/api/history/${conversationId}`);
}
