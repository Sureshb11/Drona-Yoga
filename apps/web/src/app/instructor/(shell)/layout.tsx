import { AppShell } from "@/components/layout/app-shell";

export default function InstructorShellLayout({ children }: { children: React.ReactNode }) {
  return <AppShell area="instructor">{children}</AppShell>;
}
