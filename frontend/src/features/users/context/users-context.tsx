import React, { useState } from 'react';
import { useLocation } from '@tanstack/react-router';
import { useAuthStore } from '@/stores/authStore';
import { isDeviceSession } from '@/lib/device-language';
import useDialogState from '@/hooks/use-dialog-state';
import { User } from '../data/schema';

type UsersDialogType = 'invite' | 'add' | 'edit' | 'delete' | 'changePassword' | 'status' | 'addToProject';

interface UsersContextType {
  open: UsersDialogType | null;
  setOpen: (str: UsersDialogType | null) => void;
  currentRow: User | null;
  setCurrentRow: React.Dispatch<React.SetStateAction<User | null>>;
}

const UsersContext = React.createContext<UsersContextType | null>(null);

interface Props {
  children: React.ReactNode;
}

export default function UsersProvider({ children }: Props) {
  const isOwner = useAuthStore(state => state.auth.user?.isOwner);
  const hash = useLocation({ select: location => location.hash });
  const create = isOwner && isDeviceSession() && hash === 'new-member';
  const [open, setOpen] = useDialogState<UsersDialogType>(create ? 'add' : null);
  const [currentRow, setCurrentRow] = useState<User | null>(null);

  return <UsersContext value={{ open, setOpen, currentRow, setCurrentRow }}>{children}</UsersContext>;
}

// eslint-disable-next-line react-refresh/only-export-components
export const useUsers = () => {
  const usersContext = React.useContext(UsersContext);

  if (!usersContext) {
    throw new Error('useUsers has to be used within <UsersContext>');
  }

  return usersContext;
};
