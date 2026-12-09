import { AppShell } from "@/components/layout/app-shell";

export default function AdminShellLayout({ children }: { children: React.ReactNode }) {
  return <AppShell area="admin">{children}</AppShell>;
}
