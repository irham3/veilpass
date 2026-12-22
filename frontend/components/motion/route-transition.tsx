"use client";

import { MotionConfig } from "motion/react";
import { usePathname } from "next/navigation";
import { type ReactNode } from "react";

export function RouteTransition({ children }: { children: ReactNode }) {
  const pathname = usePathname();

  // `user` makes every Motion animation below skip transforms and layout moves for visitors who ask for less motion.
  return (
    <MotionConfig reducedMotion="user">
      {pathname.startsWith("/docs") ? (
        <div className="min-h-full">{children}</div>
      ) : (
        <div key={pathname} className="route-transition min-h-full">{children}</div>
      )}
    </MotionConfig>
  );
}
