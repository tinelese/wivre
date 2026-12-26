import { useTranslation } from 'react-i18next';
import { useTheme } from '@/context/theme-context';
import { useExperience } from '@/stores/experience';
import { Switch } from '@/components/ui/switch';
import { ThemeSwitch } from '@/components/theme-switch';

export function AppearanceForm() {
  const {theme,setTheme}=useTheme();
  const {t}=useTranslation();
  const prefs=useExperience();
  return <div className='space-y-6'>
    <div className='flex items-center justify-between'><h4 className='font-medium'>{t('theme.toggle')}</h4><ThemeSwitch/></div>
    <div className='grid grid-cols-3 gap-2'>
      {(['light','dark','system'] as const).map(mode=>(
        <label key={mode} className='grid cursor-pointer place-items-center gap-3 rounded-2xl border p-3 text-sm has-checked:border-primary has-checked:bg-primary/10'>
          <span aria-hidden className='h-14 w-full rounded-lg border shadow-inner' style={{background:mode==='system'?'linear-gradient(125deg,#f4f0eb 50%,#151215 50%)':mode==='dark'?'#151215':'#f4f0eb'}}/>
          <span className='inline-flex flex-wrap justify-center gap-2'><input className='accent-primary' type='radio' name='appearance' checked={theme===mode} onChange={()=>setTheme(mode)}/>{t('theme.'+mode)}</span>
        </label>
      ))}
    </div>
    {(['opaque','reduce'] as const).map(key=>(
      <label key={key} className='flex min-h-12 items-center justify-between gap-4 border-b pb-3 text-sm'>
        {t('wivre.'+key)}<Switch checked={prefs[key]} onCheckedChange={value=>prefs.update({[key]:value})}/>
      </label>
    ))}
  </div>;
}
