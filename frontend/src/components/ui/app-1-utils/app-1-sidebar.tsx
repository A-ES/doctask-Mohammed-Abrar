"use client";

import { AppSidebar } from "@/components/navigation/AppSidebar";

export function App1Sidebar({
  open = true,
  onToggle,
}: {
  open?: boolean;
  onToggle?: () => void;
}) {
  return (
    <AppSidebar
      sidebarCollapsed={!open}
      onToggleCollapse={onToggle ?? (() => { })}
    />
  );
}

export default App1Sidebar;
