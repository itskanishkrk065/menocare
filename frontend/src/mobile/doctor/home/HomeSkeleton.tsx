import React from 'react';
import { Skeleton } from '../../controls';

/** The shape of Today while the portal's first load is on its way. */
export const HomeSkeleton: React.FC = () => (
  <div className="space-y-6" role="status" aria-label="Loading your day">
    <div className="mc-dr-stats" aria-hidden="true">
      {[0, 1, 2, 3].map((tile) => (
        <Skeleton key={tile} className="h-[86px]" />
      ))}
    </div>
    <div className="space-y-2" aria-hidden="true">
      <Skeleton className="h-4 w-40 rounded-full" />
      <Skeleton className="h-[212px]" />
    </div>
    <div className="space-y-2" aria-hidden="true">
      <Skeleton className="h-4 w-32 rounded-full" />
      <Skeleton className="h-[88px]" />
    </div>
  </div>
);
