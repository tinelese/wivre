'use client';

import React, { useEffect, useState } from 'react';
import { useOnboardingInfo } from '@/features/system/data/system';
import { useAuthStore } from '@/stores/authStore';
import { useLocation } from '@tanstack/react-router';
import { OnboardingFlow } from './onboarding-flow';

type OnboardingMode = 'none' | 'main';

interface OnboardingProviderProps {
  children: React.ReactNode;
  showOnboarding?: boolean;
  onComplete?: () => void;
}

export function OnboardingProvider({ children, showOnboarding = true, onComplete }: OnboardingProviderProps) {
  const { data: onboardingInfo, isLoading } = useOnboardingInfo();
  const [mode, setMode] = useState<OnboardingMode>('none');
  const user = useAuthStore((state) => state.auth.user);
  const atHome = useLocation({ select: location => location.pathname === '/' });
  const isOwner = user?.isOwner ?? false;

  useEffect(() => {
    // Offer the guided setup on the dashboard. Leave direct links and other tasks unobstructed.
    if (!showOnboarding || !isOwner || onboardingInfo?.onboarded) {
      setMode('none');
    } else if (!isLoading && atHome && onboardingInfo) {
      setMode('main');
    }
  }, [onboardingInfo, isLoading, showOnboarding, isOwner, atHome]);

  const handleComplete = () => {
    setMode('none');
    onComplete?.();
  };

  return (
    <>
      {children}
      {mode === 'main' && <OnboardingFlow onComplete={handleComplete} />}
    </>
  );
}
