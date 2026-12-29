'use client';

import { DraftGuard } from './draft-guard';

import React, { useState, useRef } from 'react';
import { Loader2, Save, Upload, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { BrandLogo } from '@/components/layout/brand-logo';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useSystemContext } from '../context/system-context';
import { useBrandSettings, useUpdateBrandSettings } from '../data/system';

export function BrandSettings() {
  const { t } = useTranslation();
  const { data: settings, isLoading: isLoadingSettings } = useBrandSettings();
  const updateSettings = useUpdateBrandSettings();
  const { isLoading, setIsLoading } = useSystemContext();

  const [brandName, setBrandName] = useState('');
  const [title, setTitle] = useState('');
  const [brandLogo, setBrandLogo] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const logoReaderRef = useRef<FileReader | null>(null);
  const cancelLogoRead = React.useCallback(() => {
    const reader = logoReaderRef.current;
    logoReaderRef.current = null;
    reader?.abort();
  }, []);
  React.useEffect(() => cancelLogoRead, [cancelLogoRead]);

  // Update local state when settings are loaded
  React.useEffect(() => {
    if (settings) {
      setBrandName(settings.brandName ?? '');
      setTitle(settings.title ?? '');
      setBrandLogo(settings.brandLogo ?? '');
    }
  }, [settings]);

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    cancelLogoRead();

    // Validate file type
    if (!['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(file.type)) {
      toast.error(t('system.brand.brandLogo.invalidFormat'));
      return;
    }

    // Validate file size (max 2MB to match description)
    if (file.size > 2 * 1024 * 1024) {
      toast.error(t('system.brand.brandLogo.fileTooLarge'));
      return;
    }

    const reader = new FileReader();
    logoReaderRef.current = reader;
    reader.onload = (e) => {
      if (logoReaderRef.current !== reader) return;
      const img = new Image();
      img.onload = () => {
        if (logoReaderRef.current !== reader) return;
        logoReaderRef.current = null;
        // Check if image is square
        if (img.width !== img.height) {
          toast.error(t('system.brand.brandLogo.notSquare'));
          return;
        }
        setBrandLogo(e.target?.result as string);
      };
      img.src = e.target?.result as string;
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveLogo = () => {
    cancelLogoRead();
    setBrandLogo('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSave = async () => {
    setIsLoading(true);
    try {
      await updateSettings.mutateAsync({
        // The resolver treats missing or null values as unchanged.
        brandName: brandName.trim() || 'Wivre',
        title: title.trim(),
        brandLogo,
      });
    } finally {
      setIsLoading(false);
    }
  };

  const hasChanges = settings
    ? (settings.brandName ?? '') !== brandName ||
      (settings.title ?? '') !== title ||
      (settings.brandLogo ?? '') !== brandLogo
    : false;

  if (isLoadingSettings) {
    return (
      <div className='flex h-32 items-center justify-center'>
        <Loader2 className='h-6 w-6 animate-spin' />
        <span className='text-muted-foreground ml-2'>{t('common.loading')}</span>
      </div>
    );
  }
  if (!settings) return <p role='alert'>{t('common.errors.loadFailed')}</p>;

  return (
    <div className='wivre-identity'>
      <aside className='wivre-identity-preview' data-testid='identity-preview' aria-label={t('system.brand.title')}>
        <span>{title.trim() || 'Wivre'}</span>
        <div><BrandLogo brandLogo={brandLogo} className='size-12 shrink-0' />
          <strong>{brandName.trim() || 'Wivre'}</strong>
        </div>
      </aside>
      <div className='space-y-6'>
          <div className='space-y-2'>
            <Label htmlFor='brand-name'>{t('system.brand.brandName.label')}</Label>
            <Input
              id='brand-name'
              type='text'
              placeholder={t('system.brand.brandName.placeholder')}
              value={brandName}
              onChange={(e) => setBrandName(e.target.value)}
              disabled={isLoading}
              className='max-w-md'
            />
            <div className='text-muted-foreground text-sm'>{t('system.brand.brandName.description')}</div>
          </div>

          <div className='space-y-2'>
            <Label htmlFor='page-title'>{t('system.brand.titleLabel')}</Label>
            <Input
              id='page-title'
              type='text'
              placeholder={t('system.brand.titlePlaceholder')}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={isLoading}
              className='max-w-md'
            />
            <div className='text-muted-foreground text-sm'>{t('system.brand.titleDescription')}</div>
          </div>

          <div className='space-y-2'>
            <Label htmlFor='brand-logo'>{t('system.brand.brandLogo.label')}</Label>
            {brandLogo && (
              <Button type='button' variant='outline' onClick={handleRemoveLogo}
                data-testid='brand-logo-remove' disabled={isLoading}>
                <X aria-hidden />{t('system.brand.brandLogo.remove')}
              </Button>
            )}
            <div className='space-y-2'>
              <input
                ref={fileInputRef}
                data-testid='brand-logo-upload'
                type='file'
                accept='image/png,image/jpeg,image/jpg,image/webp'
                onChange={handleFileUpload}
                className='hidden'
                id='brand-logo'
              />
              <Button
                id='brand-logo-upload'
                type='button'
                variant='outline'
                onClick={() => fileInputRef.current?.click()}
                disabled={isLoading}
                className='w-full max-w-md'
              >
                <Upload className='mr-2 h-4 w-4' />
                {t('system.brand.brandLogo.upload')}
              </Button>
              <div className='text-muted-foreground text-sm'>{t('system.brand.brandLogo.description')}</div>
            </div>
          </div>
      </div>
      {settings && hasChanges && (
        <>
            <DraftGuard dirty={hasChanges}/>
            <div className='wivre-settings-save flex flex-wrap justify-end'>
          <Button variant='outline' disabled={isLoading || updateSettings.isPending} onClick={() => {
            cancelLogoRead();
            if (fileInputRef.current) fileInputRef.current.value = '';
            setBrandLogo(settings.brandLogo ?? '');
            setBrandName(settings.brandName ?? '');
            setTitle(settings.title ?? '');
          }}>{t('system.general.revert')}</Button>
          <Button onClick={handleSave} disabled={isLoading || updateSettings.isPending} className='min-w-[100px]'>
            {isLoading || updateSettings.isPending ? (
              <>
                <Loader2 className='mr-2 h-4 w-4 animate-spin' />
                {t('system.buttons.saving')}
              </>
            ) : (
              <>
                <Save className='mr-2 h-4 w-4' />
                {t('system.buttons.save')}
              </>
            )}
          </Button>
        </div>
          </>
      )}
    </div>
  );
}
