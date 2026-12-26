import { useTranslation } from 'react-i18next';

const SkipToMain = () => {
  const { t } = useTranslation();

  return (
    <a
      className='wivre-skip-link bg-primary text-primary-foreground focus-visible:ring-ring rounded-xl px-4 py-2 text-sm font-medium shadow-md focus-visible:ring-2'
      href='#content'
    >
      {t('wivre.skipToMain')}
    </a>
  );
};

export default SkipToMain;
