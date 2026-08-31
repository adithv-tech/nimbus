import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Badge({
  children,
  className,
  soft = true,
}: {
  children: ReactNode;
  className?: string;
  soft?: boolean;
}) {
  return (
    <span className={cn("badge", soft && "badge-soft", className)}>
      {children}
    </span>
  );
}
