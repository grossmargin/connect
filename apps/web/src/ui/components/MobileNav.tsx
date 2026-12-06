"use client";

import { createContext, useContext } from "react";

// Opens the side menu as a drawer on small screens. Null outside AppShell.
const MobileNavContext = createContext<(() => void) | null>(null);

export function MobileNavProvider({ open, children }: { open: () => void; children: React.ReactNode }) {
  return <MobileNavContext.Provider value={open}>{children}</MobileNavContext.Provider>;
}

export function useMobileNav() {
  return useContext(MobileNavContext);
}
