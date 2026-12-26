"use client";
import { ReactNode, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";

const subscribe = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;

// Guard payroll forms before hydration, but allow typing in the login form immediately.
// The login page independently guards submission until its handler is attached.
export default function ClientReady({ children }: { children: ReactNode }) {
  const ready = useSyncExternalStore(subscribe, clientSnapshot, serverSnapshot);
  const pathname = usePathname();
  return <div inert={pathname !== "/" && !ready} className="contents">{children}</div>;
}
