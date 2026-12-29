import { useEffect, useRef } from 'react';
import { useRouterState } from '@tanstack/react-router';
import LoadingBar, { LoadingBarRef } from 'react-top-loading-bar';

export function NavigationProgress() {
  const ref = useRef<LoadingBarRef>(null);
  const state = useRouterState();

  useEffect(() => {
    if (state.status === 'pending') {
      ref.current?.continuousStart();
    } else {
      ref.current?.complete();
    }
  }, [state.status]);

  return <LoadingBar className='wivre-magma' color='#ed3725' ref={ref} shadow={false} height={2} />;
}
