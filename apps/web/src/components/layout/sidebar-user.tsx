"use client";

import { useSessionUser } from "@/components/auth/session-user";
import { UserAvatar } from "@/components/common/user-avatar";
import { AREA_LABEL, type AppArea } from "@/lib/navigation";

export function SidebarUser({ area }: { area: AppArea }) {
  const user = useSessionUser();
  return (
    <div className="flex items-center gap-3 border-t p-4">
      <UserAvatar name={user.name} src={null} />
      <div className="min-w-0">
        <p className="truncate text-sm font-medium">{user.name}</p>
        <p className="truncate text-xs text-muted-foreground">{AREA_LABEL[area]}</p>
      </div>
    </div>
  );
}
