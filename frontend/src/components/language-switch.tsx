import { isDeviceSession, languageNames } from '@/lib/device-language';
import { IconLanguage } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { useLanguage } from '@/hooks/useLanguage';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';

const languages = Object.entries(languageNames).map(([code, name]) => ({ code, name }));

export function LanguageSwitch() {
  const { currentLanguage, changeLanguage, isUpdating } = useLanguage();
  const { t } = useTranslation();

  const currentLanguageInfo = languages.find((lang) => lang.code === currentLanguage.split('-')[0]) || languages[0];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant='ghost' size='sm' className='min-h-11 gap-2 px-3' title={currentLanguageInfo.name} disabled={isUpdating}>
          <IconLanguage className='h-4 w-4' />
          <span>{currentLanguageInfo.name}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end'>
        {isDeviceSession() && (
          <DropdownMenuItem onClick={() => changeLanguage('system')}>{t('language.followSystem')}</DropdownMenuItem>
        )}
        {languages.map((language) => (
          <DropdownMenuItem
            key={language.code}
            lang={language.code === 'zh' ? 'zh-CN' : language.code}
            data-testid={'language-' + language.code}
            onClick={() => changeLanguage(language.code)}
            className={currentLanguageInfo.code === language.code ? 'bg-accent' : ''}
            disabled={isUpdating}
          >
            {language.name}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
