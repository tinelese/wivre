import { useLocation } from '@tanstack/react-router';
import { usePermissions } from '@/hooks/usePermissions';
import { instanceKey } from '../../../lib/app-path.ts';
import React, { useRef, useState, useEffect } from 'react';
import useDialogState from '@/hooks/use-dialog-state';
import { Channel } from '../data/schema';

type ChannelsDialogType =
  | 'add'
  | 'duplicate'
  | 'edit'
  | 'checks'
  | 'delete'
  | 'settings'
  | 'channelSettings'
  | 'modelMapping'
  | 'overrides'
  | 'proxy'
  | 'status'
  | 'test'
  | 'testHistory'
  | 'bulkImport'
  | 'exportChannels'
  | 'exportSelection'
  | 'archive'
  | 'bulkOrdering'
  | 'bulkArchive'
  | 'bulkDisable'
  | 'bulkEnable'
  | 'bulkTest'
  | 'bulkDelete'
  | 'bulkManageTags'
  | 'bulkApplyTemplate'
  | 'bulkClearTemplate'
  | 'templates'
  | 'bulkAutoDisable'
  | 'errorResolved'
  | 'viewModels'
  | 'price'
  | 'transformOptions'
  | 'rateLimit'
  | 'availability'
  | 'keyManagement'
  | 'disabledAPIKeys'
  | 'endpoints';

interface ChannelsContextType {
  open: ChannelsDialogType | null;
  setOpen: (str: ChannelsDialogType | null) => void;
  currentRow: Channel | null;
  setCurrentRow: React.Dispatch<React.SetStateAction<Channel | null>>;
  selectedChannels: Channel[];
  setSelectedChannels: React.Dispatch<React.SetStateAction<Channel[]>>;
  resetRowSelection: () => void;
  setResetRowSelection: (fn: () => void) => void;
  skipStatusConfirmation: boolean;
  setSkipStatusConfirmation: React.Dispatch<React.SetStateAction<boolean>>;
  showTypeTabs: boolean;
  setShowTypeTabs: React.Dispatch<React.SetStateAction<boolean>>;
  setupVisible: boolean;
  setSetupVisible: React.Dispatch<React.SetStateAction<boolean>>;
}

const ChannelsContext = React.createContext<ChannelsContextType | null>(null);

interface Props {
  children: React.ReactNode;
}

export default function ChannelsProvider({ children }: Props) {
  const { channelPermissions } = usePermissions();
  const create = useLocation({ select: location => location.hash === 'new-channel' });
  const [open, setOpen] = useDialogState<ChannelsDialogType>(create && channelPermissions.canCreate ? 'add' : null);
  const [currentRow, setCurrentRow] = useState<Channel | null>(null);
  const [selectedChannels, setSelectedChannels] = useState<Channel[]>([]);
  const [setupVisible, setSetupVisible] = useState(false);
  const [showTypeTabs, setShowTypeTabs] = useState<boolean>(() => {
    try {
      const stored = localStorage.getItem(instanceKey('channels-show-type-tabs'));
      if (stored !== null) {
        const parsed = JSON.parse(stored);
        return typeof parsed === 'boolean' ? parsed : true;
      }
    } catch {
      return true;
    }
    return true;
  });

  useEffect(() => {
    try {
      localStorage.setItem(instanceKey('channels-show-type-tabs'), JSON.stringify(showTypeTabs));
    } catch {
      // Ignore storage failures; the in-memory preference still works.
    }
  }, [showTypeTabs]);
  const [skipStatusConfirmation, setSkipStatusConfirmation] = useState(() => {
    try {
      // Keep the existing storage key so the combined preference retains the user's choice.
      return localStorage.getItem(instanceKey('channels-skip-enable-confirmation')) === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(instanceKey('channels-skip-enable-confirmation'), JSON.stringify(skipStatusConfirmation));
    } catch {
      // Ignore storage failures; the in-memory preference still works.
    }
  }, [skipStatusConfirmation]);
  const resetRowSelectionRef = useRef<() => void>(() => {});

  return (
    <ChannelsContext.Provider
      value={{
        open,
        setOpen,
        currentRow,
        setCurrentRow,
        selectedChannels,
        setSelectedChannels,
        resetRowSelection: () => resetRowSelectionRef.current(),
        setResetRowSelection: (fn: () => void) => {
          resetRowSelectionRef.current = fn;
        },
        skipStatusConfirmation,
        setSkipStatusConfirmation,
        showTypeTabs,
        setShowTypeTabs,
        setupVisible,
        setSetupVisible,
      }}
    >
      {children}
    </ChannelsContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export const useChannels = () => {
  const channelsContext = React.useContext(ChannelsContext);

  if (!channelsContext) {
    throw new Error('useChannels has to be used within <ChannelsContext>');
  }

  return channelsContext;
};
