import { useTranslation } from 'react-i18next';
import { useTheme } from '@/context/theme-context';
import { useFont } from '@/context/font-context';
import { sansFonts, serifFonts, monoFonts, fontStacks, fontLabels } from '@/config/fonts';
import { useExperience } from '@/stores/experience';
import { Switch } from '@/components/ui/switch';
import { MobileHeaderControls } from '@/components/layout/mobile-header-controls';
import { ThemeChoices } from '@/components/theme-switch';

const schemes = [
  ['wivre', '#ce3524'], ['red', '#ed5648'], ['orange', '#e77533'], ['cream', '#be9461'], ['claude', '#b85e40'],
  ['green', '#27a471'], ['blue', '#4c92eb'], ['starry', '#899ded'], ['purple', '#a176ef'], ['black', '#3d3738'],
] as const;

function FontChoice<T extends string>({ label, value, choices, change }: {
  label: string;
  value: T;
  choices: readonly T[];
  change: (value: T) => void;
}) {
  const { t } = useTranslation();
  return (
    <label className='wivre-font-setting'>
      <span>{label}</span>
      <select value={value} style={{ fontFamily: fontStacks[value] }} onChange={(event) => {
        const chosen = choices.find((name) => name === event.target.value);
        if (chosen) change(chosen);
      }}>
        {choices.map((name) => (
          <option key={name} value={name} style={{ fontFamily: fontStacks[name] }}>
            {name === 'system' ? t('theme.font.followSystem') : name === 'theme' ? t('theme.font.followTheme') : fontLabels[name]}
          </option>
        ))}
      </select>
    </label>
  );
}

export function AppearanceForm() {
  const { colorScheme, setColorScheme } = useTheme();
  const { sansFont, setSansFont, serifFont, setSerifFont, monoFont, setMonoFont } = useFont();
  const { t } = useTranslation();
  const prefs = useExperience();

  return (
    <div className='space-y-5'>
      <div className='flex flex-wrap items-center justify-between border-b pb-2'>
        <span>{t('wivre.locale')}</span><MobileHeaderControls />
      </div>
      <ThemeChoices />
      <div className='divide-y rounded-2xl border px-4'>
        {(['opaque', 'reduce'] as const).map((key) => (
          <label key={key} className='flex min-h-14 cursor-pointer items-center justify-between gap-4 py-2 text-sm'>
            {t('wivre.' + key)}
            <Switch checked={prefs[key]} onCheckedChange={(value) => prefs.update({ [key]: value })} />
          </label>
        ))}
      </div>
      <fieldset>
        <legend className='mb-3 font-semibold'>{t('wivre.chartColors')}</legend>
        <div className='wivre-swatches'>
          {schemes.map(([name, color]) => (
            <label key={name} data-selected={name === colorScheme}>
              <input type='radio' className='sr-only' name='chart-color' checked={name === colorScheme} onChange={() => setColorScheme(name)} />
              <i aria-hidden style={{ backgroundColor: color }} />
              {name === 'wivre' ? 'Wivre' : t('theme.colors.' + name)}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className='mb-1 font-semibold'>{t('theme.font')}</legend>
        <FontChoice label={t('theme.font.sans')} value={sansFont} choices={sansFonts} change={setSansFont} />
        <FontChoice label={t('theme.font.serif')} value={serifFont} choices={serifFonts} change={setSerifFont} />
        <FontChoice label={t('theme.font.mono')} value={monoFont} choices={monoFonts} change={setMonoFont} />
      </fieldset>
    </div>
  );
}
