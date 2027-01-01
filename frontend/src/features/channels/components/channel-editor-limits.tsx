import { ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Input } from '@/components/ui/input';
import {
  affinityStatusKey,
  limitFields,
  limitsPatch,
  type AffinityStatus,
  type LimitField,
  type LimitsDraft,
} from '../data/channel-editor-limits';
import './channel-editor-limits.css';

interface EditorAffinityProps extends AffinityStatus {
  onRouting: () => void;
}

// The editor already owns the permission-gated retry policy query. This view
// stays passive while its tab is hidden and never subscribes to a second query.
export function EditorAffinity({ onRouting, ...status }: EditorAffinityProps) {
  const { t } = useTranslation();
  return (
    <div className='wivre-editor-affinity' role='group' aria-labelledby='channel-affinity-title' data-testid='editor-affinity'>
      <div className='wivre-editor-line'>
        <h4 id='channel-affinity-title'>{t('channels.editor.affinity.title')}</h4>
        {status.canRead && (
          <button
            type='button'
            aria-haspopup='dialog'
            className='wivre-editor-disclosure'
            data-testid='editor-affinity-routing'
            onClick={onRouting}
          >
            {t('channels.editor.affinity.open')}
            <ChevronRight aria-hidden='true' />
          </button>
        )}
      </div>
      <p className='font-medium' role='status' data-testid='editor-affinity-status'>{t(affinityStatusKey(status))}</p>
      <p className='text-muted-foreground'>{t('channels.editor.affinity.scope')}</p>
    </div>
  );
}

const labels: Record<LimitField, string> = {
  rpm: 'channels.dialogs.rateLimit.fields.rpm.label',
  tpm: 'channels.dialogs.rateLimit.fields.tpm.label',
  maxConcurrent: 'channels.editor.limits.concurrent',
  queueSize: 'channels.editor.limits.queue',
  queueTimeoutMs: 'channels.editor.limits.timeout',
};

interface EditorLimitsProps {
  draft: LimitsDraft;
  onChange: (draft: LimitsDraft) => void;
}

export function EditorLimits({ draft, onChange }: EditorLimitsProps) {
  const { t } = useTranslation();
  const { values } = draft;
  const { error } = limitsPatch(draft);
  const hint = Number(values.maxConcurrent) > 0
    ? Number(values.queueSize) > 0 ? 'channels.editor.limits.bounded' : 'channels.editor.limits.unbounded'
    : 'channels.editor.limits.hint';
  return (
    <div className='wivre-editor-limits' role='group' aria-labelledby='channel-limits-title' data-testid='editor-limits'>
      <h4 id='channel-limits-title'>{t('channels.editor.limits.title')}</h4>
      <div className='wivre-limit-inputs'>
        {limitFields.map((name) => {
          const id = 'channel-limit-' + name;
          const invalid = error?.id === id;
          return (
            <div key={name} className='wivre-limit-field' data-limit={name}>
              <label htmlFor={id}>{t(labels[name])}</label>
              <Input
                id={id}
                data-testid={id}
                type='text'
                inputMode='numeric'
                autoComplete='off'
                spellCheck={false}
                placeholder={t('channels.dialogs.rateLimit.fields.rpm.placeholder')}
                value={values[name]}
                aria-invalid={invalid}
                aria-describedby={invalid ? 'channel-limits-error' : 'channel-limits-hint'}
                onChange={(event) => onChange({ ...draft, values: { ...values, [name]: event.currentTarget.value } })}
              />
            </div>
          );
        })}
      </div>
      <p id='channel-limits-hint' className='text-muted-foreground'>{t(hint)}</p>
      {error && (
        <p id='channel-limits-error' className='text-destructive' role='alert'>{t(error.message)}</p>
      )}
    </div>
  );
}
