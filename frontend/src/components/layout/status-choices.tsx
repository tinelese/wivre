import { type ReactNode } from 'react';

export interface StatusChoice {
  id: string;
  label: string;
  count?: number;
  tone?: 'good' | 'error' | 'idle' | 'warning';
  icon?: ReactNode;
}

// Use buttons, not tabs. Each choice changes a server-side filter in place.
export function StatusChoices({ choices, current, onChange, label, testId }: {
  choices: StatusChoice[];
  current?: string | string[];
  onChange: (id: string) => void;
  label: string;
  testId: string;
}) {
  return (
    <div className='wivre-status-choices' role='group' aria-label={label} data-testid={testId}>
      {choices.map(({ id, label, count, tone, icon }) => (
        <button type='button' key={id} aria-pressed={Array.isArray(current) ? current.includes(id) : current === id} data-filter={id} data-tone={tone} onClick={() => onChange(id)}>
          {icon ?? (tone && <span className='wivre-status-dot' aria-hidden='true' />)}
          <span>{label}</span>
          {count !== undefined && <small>{count}</small>}
        </button>
      ))}
    </div>
  );
}
