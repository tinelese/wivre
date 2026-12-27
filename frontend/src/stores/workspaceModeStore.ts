import { create } from 'zustand';
import { getBasePath } from '@/lib/app-path';

export type WorkspaceMode = 'personal' | 'team';
const STORAGE_KEY = `wivre:${getBasePath()}:workspace_mode`;

function readWorkspaceMode(): WorkspaceMode | null {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return value === 'personal' || value === 'team' ? value : null;
  } catch {
    return null;
  }
}

interface WorkspaceModeState {
  mode: WorkspaceMode | null;
  setMode: (mode: WorkspaceMode) => void;
}

export const useWorkspaceModeStore = create<WorkspaceModeState>((set) => ({
  mode: readWorkspaceMode(),
  setMode: (mode) => {
    try {
      localStorage.setItem(STORAGE_KEY, mode);
    } catch {
      // The preference still applies for this session when storage is unavailable.
    }
    set({ mode });
  },
}));
