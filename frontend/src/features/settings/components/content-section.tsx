interface ContentSectionProps {
  title: string;
  desc: string;
  children: React.JSX.Element;
}

export default function ContentSection({ title, desc, children }: ContentSectionProps) {
  return (
    <section className='wivre-preference-card wivre-glass-card'>
      <div className='mb-5 space-y-1 border-b pb-4'>
        <h2 className='text-xl font-semibold tracking-tight'>{title}</h2>
        <p className='text-sm leading-relaxed text-muted-foreground'>{desc}</p>
      </div>
      {children}
    </section>
  );
}
