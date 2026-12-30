import type { LucideIcon } from 'lucide-react';

type SettingTasksProps<Key extends string> = {
  label: string;
  prefix: string;
  tasks: ReadonlyArray<{ key: Key; Icon: LucideIcon }>;
  current: Key;
  controls: (key: Key) => string;
  title: (key: Key) => string;
  onSelect: (key: Key) => void;
};

export function SettingTasks<Key extends string>({
  label, prefix, tasks, current, controls, title, onSelect,
}: SettingTasksProps<Key>) {
  return (
    <div className='setting-subpages' role='group' aria-label={label}>
      {tasks.map(({ key, Icon }) => (
        <button
          type='button'
          key={key}
          id={prefix + key}
          data-testid={prefix + key}
          aria-pressed={current === key}
          aria-controls={controls(key)}
          onClick={() => onSelect(key)}
        >
          <Icon size={17} aria-hidden />
          {title(key)}
        </button>
      ))}
    </div>
  );
}
