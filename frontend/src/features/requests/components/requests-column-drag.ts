import { useState, type DragEvent } from 'react';

// The header and the layout sheet both move among visible columns. Never
// import drag data from another page or another instance of the table.
export function useRequestColumnDrag(ids: string[], move: (source: string, target: string) => void) {
  const [source, setSource] = useState<string | null>(null);
  const [target, setTarget] = useState<string | null>(null);

  const finish = () => {
    setSource(null);
    setTarget(null);
  };

  const handle = (id: string) => ({
    draggable: true,
    onDragStart: (event: DragEvent<HTMLElement>) => {
      setSource(id);
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', id);
    },
    onDragEnd: finish,
  });

  const destination = (id: string) => ({
    'data-drop': target === id && source
      ? ids.indexOf(source) < ids.indexOf(id) ? 'after' : 'before'
      : undefined,
    onDragOver: (event: DragEvent<HTMLElement>) => {
      if (!source) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      setTarget(source === id ? null : id);
    },
    onDrop: (event: DragEvent<HTMLElement>) => {
      if (!source) return;
      event.preventDefault();
      if (source !== id) move(source, id);
      finish();
    },
  });

  return { handle, destination };
}
