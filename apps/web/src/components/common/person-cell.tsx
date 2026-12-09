import { UserAvatar } from "@/components/common/user-avatar";

export function PersonCell({
  name,
  email,
  avatarUrl,
}: {
  name: string;
  email?: string;
  avatarUrl: string | null;
}) {
  return (
    <div className="flex items-center gap-3">
      <UserAvatar name={name} src={avatarUrl} className="size-9" />
      <div className="min-w-0">
        <p className="truncate font-medium">{name}</p>
        {email && <p className="truncate text-xs text-muted-foreground">{email}</p>}
      </div>
    </div>
  );
}
