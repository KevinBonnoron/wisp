import { createContext, type PropsWithChildren, useContext } from 'react';
import { LaunchDetailsDialog } from '@/components/home/launch-details-dialog';
import { useLaunchSession } from '@/hooks/use-launch-session';

const LaunchContext = createContext<ReturnType<typeof useLaunchSession> | null>(null);

// Above the pages: a launch must survive moving from one to another.
export function LaunchProvider({ children }: PropsWithChildren) {
  const launch = useLaunchSession();
  return (
    <LaunchContext.Provider value={launch}>
      {children}
      <LaunchDetailsDialog error={launch.shownError} onClose={launch.closeError} />
    </LaunchContext.Provider>
  );
}

export function useLaunch() {
  const launch = useContext(LaunchContext);
  if (!launch) {
    throw new Error('useLaunch must be used inside a <LaunchProvider>');
  }

  return launch;
}
