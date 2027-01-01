import type { ReactNode } from 'react';
// Validation uses a more precise destination than the five editor tabs.
export type ChannelEditorSectionName = 'connection' | 'models' | 'routing' | 'runtime' | 'reliability' | 'quota' | 'limits' | 'aliases' | 'transforms';

export function ChannelEditorSection({
  name,
  title,
  count,
  action,
  children,
}: {
  name: string;
  title: string;
  count?: number;
  action?: ReactNode;
  children: ReactNode;
}) {
  const heading = 'channel-heading-' + name;
  return (
    <section data-editor-section={name} aria-labelledby={heading}>
      <div className='wivre-editor-section-header'>
        <h3 id={heading} tabIndex={-1}>
          {title}
          {count !== undefined && <span className='wivre-editor-section-count' aria-live='polite'>{count}</span>}
        </h3>
        {action}
      </div>
      {children}
    </section>
  );
}
