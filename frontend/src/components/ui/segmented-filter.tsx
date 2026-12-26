import { createContext, useContext, useId, type ComponentProps } from 'react';
import { cn } from '@/lib/utils';

interface Selection {
  value: string;
  onValueChange: (value: string) => void;
}

const SelectionContext = createContext<(Selection & { name: string }) | null>(null);

// Native radio inputs keep arrow-key selection and focus together, even when
// keyup arrives before the browser's next animation frame.
export function SegmentedFilter({ value, onValueChange, className, children, ...props }: Selection & ComponentProps<'div'>) {
  const name = useId();
  return (
    <SelectionContext.Provider value={{ value, onValueChange, name }}>
      <div
        role='radiogroup'
        className={cn('inline-flex w-fit max-w-full items-center gap-1 overflow-x-auto rounded-2xl bg-muted p-1 text-muted-foreground', className)}
        {...props}
      >
        {children}
      </div>
    </SelectionContext.Provider>
  );
}

export function FilterOption({ className, children, value, ...props }: ComponentProps<'label'> & { value: string }) {
  const selection = useContext(SelectionContext);
  if (!selection) throw new Error('FilterOption requires a SegmentedFilter');
  const checked = selection.value === value;
  return (
    <label
      data-state={checked ? 'checked' : 'unchecked'}
      className={cn(
        'relative inline-flex min-h-9 min-w-0 cursor-pointer items-center justify-center rounded-xl px-3 py-1 text-center text-sm font-medium leading-tight transition-colors hover:bg-accent has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-2 has-[:focus-visible]:outline-ring data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground data-[state=checked]:shadow-sm',
        className
      )}
      {...props}
    >
      <input
        type='radio'
        name={selection.name}
        value={value}
        checked={checked}
        onChange={() => selection.onValueChange(value)}
        className='absolute inset-0 size-full cursor-pointer opacity-0'
      />
      {children}
    </label>
  );
}
