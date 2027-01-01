interface ContentSectionProps {
  title: string;
  children: React.JSX.Element;
}

export default function ContentSection({ title, children }: ContentSectionProps) {
  return (
    <section aria-labelledby='preference-title'>
      <header className='wivre-preference-heading'>
        <h1 id='preference-title'>{title}</h1>
      </header>
      <div className='wivre-preference-card wivre-edit-body'>{children}</div>
    </section>
  );
}
