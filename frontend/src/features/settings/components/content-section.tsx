interface ContentSectionProps {
  title: string;
  desc?: string;
  children: React.JSX.Element;
}

export default function ContentSection({ title, desc, children }: ContentSectionProps) {
  return (
    <section aria-labelledby='preference-title'>
      <header className='wivre-preference-heading'>
        <h1 id='preference-title'>{title}</h1>
        {desc && <p>{desc}</p>}
      </header>
      <div className='wivre-preference-card wivre-edit-body'>{children}</div>
    </section>
  );
}
