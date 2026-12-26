import { getBasePath } from '@/lib/app-path';
import { create } from 'zustand';

const PROJECT_STORAGE_KEY = `wivre:${getBasePath()}:selected_project_id`;

interface ProjectState {
  selectedProjectId: string | null;
  setSelectedProjectId: (projectId: string | null) => void;
  clearSelectedProjectId: () => void;
}

// Helper functions for sessionStorage
export const getProjectIdFromStorage = (): string | null => {
  try {
    return sessionStorage.getItem(PROJECT_STORAGE_KEY);
  } catch (error) {
        return null;
      }
};

const setProjectIdToStorage = (projectId: string): void => {
  try {
    sessionStorage.setItem(PROJECT_STORAGE_KEY, projectId);
  } catch (error) {
  }
};

const removeProjectIdFromStorage = (): void => {
  try {
    sessionStorage.removeItem(PROJECT_STORAGE_KEY);
  } catch (error) {
  }
};

export const useProjectStore = create<ProjectState>()((set) => {
  const initProjectId = getProjectIdFromStorage();

  return {
    selectedProjectId: initProjectId,
    setSelectedProjectId: (projectId) => {
      set({ selectedProjectId: projectId });
      if (projectId) {
        setProjectIdToStorage(projectId);
      } else {
        removeProjectIdFromStorage();
      }
    },
    clearSelectedProjectId: () => {
      set({ selectedProjectId: null });
      removeProjectIdFromStorage();
    },
  };
});

// Convenience hook to get the selected project ID
export const useSelectedProjectId = () => useProjectStore((state) => state.selectedProjectId);
