import { useEffect } from 'react';
import { create } from 'zustand';
import { fetchModelProfiles, type ModelProfile } from '@/api/modelProfiles';
import { useAuthStore } from './auth';

type ModelsState = {
  profiles: ModelProfile[];
  accountId: string | null;
  error: string | null;
  loading: boolean;
  load: (accountId: string) => Promise<void>;
};

let revision = 0;
const emptyProfiles: ModelProfile[] = [];
export const modelSettingsPath = '/profile?tab=models';

export const useModelsStore = create<ModelsState>((set) => ({
  profiles: emptyProfiles,
  accountId: null,
  error: null,
  loading: false,
  load: async (accountId) => {
    if (String(useAuthStore.getState().user?.id) !== accountId) return;
    const request = ++revision;
    set((state) => ({
      accountId,
      loading: true,
      error: null,
      ...(state.accountId !== accountId && { profiles: emptyProfiles }),
    }));
    try {
      const { profiles } = await fetchModelProfiles();
      if (request === revision) set({ profiles, loading: false });
    } catch (error) {
      if (request !== revision) return;
      set({
        profiles: emptyProfiles,
        loading: false,
        error: error instanceof Error ? error.message : '模型配置加载失败，请重试。',
      });
    }
  },
}));

useAuthStore.subscribe((
  state,
  previous
) => {
  if (state.user?.id === previous.user?.id && (state.token || !previous.token)) return;
  revision++;
  useModelsStore.setState({ accountId: null, profiles: emptyProfiles, error: null, loading: false });
});

export function preferredModel(profiles: ModelProfile[]) {
  return profiles.find((profile) => profile.isDefault) ?? profiles[0];
}

export function usePersonalModels() {
  const userId = useAuthStore((state) => state.user?.id);
  const state = useModelsStore();
  const { load } = state;
  const accountId = userId == null ? null : String(userId);
  useEffect(() => {
    if (accountId) void load(accountId);
  }, [accountId, load]);

  const current = accountId !== null && state.accountId === accountId;
  return {
    profiles: current ? state.profiles : emptyProfiles,
    error: current ? state.error : null,
    loading: !current || state.loading,
    reload: () => { if (accountId) void load(accountId); },
  };
}
