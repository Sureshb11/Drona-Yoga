import {
  BookOpen,
  CalendarClock,
  CalendarDays,
  ChartColumn,
  ClipboardCheck,
  CreditCard,
  GraduationCap,
  IndianRupee,
  Layers,
  LayoutDashboard,
  MessagesSquare,
  Package,
  Receipt,
  Repeat,
  Settings,
  Sparkles,
  User,
  UserRound,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { UserRole } from "@repo/contracts";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  /** Match nested routes (e.g. /student/batches/[id]) as active. Defaults to true except for the area root. */
  matchNested?: boolean;
  /** Page still renders development data: shown only while the UI preview is on (404 in production). */
  preview?: boolean;
}

export interface NavSection {
  title?: string;
  items: NavItem[];
}

export type AppArea = "student" | "instructor" | "admin";

export const AREA_ROLE: Record<AppArea, UserRole> = {
  student: "student",
  instructor: "instructor",
  admin: "super_admin",
};

export const AREA_LABEL: Record<AppArea, string> = {
  student: "Student",
  instructor: "Instructor",
  admin: "Admin",
};

/** Sidebar navigation per role area. One source of truth for desktop sidebar and mobile drawer. */
export const APP_NAVIGATION: Record<AppArea, NavSection[]> = {
  student: [
    {
      items: [
        {
          label: "Dashboard",
          href: "/student",
          icon: LayoutDashboard,
          matchNested: false,
          preview: true,
        },
        { label: "Upcoming classes", href: "/student/classes", icon: CalendarClock },
        { label: "My batches", href: "/student/batches", icon: Layers },
        { label: "Group chat", href: "/student/messages", icon: MessagesSquare },
        { label: "Learning materials", href: "/student/materials", icon: BookOpen, preview: true },
        { label: "Attendance", href: "/student/attendance", icon: ClipboardCheck, preview: true },
      ],
    },
    {
      title: "Membership",
      items: [
        { label: "Membership", href: "/student/plans", icon: CreditCard, matchNested: false },
        { label: "Add-ons", href: "/student/plans/add-ons", icon: Sparkles },
        { label: "Payment history", href: "/student/payments", icon: Receipt },
      ],
    },
    {
      title: "Account",
      items: [{ label: "My profile", href: "/student/profile", icon: User, preview: true }],
    },
  ],
  instructor: [
    {
      items: [
        {
          label: "Dashboard",
          href: "/instructor",
          icon: LayoutDashboard,
          matchNested: false,
          preview: true,
        },
        { label: "Schedule", href: "/instructor/schedule", icon: CalendarDays },
        { label: "My batches", href: "/instructor/batches", icon: Layers },
        { label: "Students", href: "/instructor/students", icon: Users, preview: true },
        {
          label: "Attendance",
          href: "/instructor/attendance",
          icon: ClipboardCheck,
          preview: true,
        },
        { label: "Group chat", href: "/instructor/messages", icon: MessagesSquare },
        {
          label: "Learning materials",
          href: "/instructor/materials",
          icon: BookOpen,
          preview: true,
        },
      ],
    },
  ],
  admin: [
    {
      items: [
        {
          label: "Dashboard",
          href: "/admin",
          icon: LayoutDashboard,
          matchNested: false,
          preview: true,
        },
        { label: "Reports", href: "/admin/reports", icon: ChartColumn, preview: true },
      ],
    },
    {
      title: "People",
      items: [
        { label: "All users", href: "/admin/users", icon: UserRound },
        { label: "Instructors", href: "/admin/instructors", icon: GraduationCap, preview: true },
        { label: "Students", href: "/admin/students", icon: Users, preview: true },
      ],
    },
    {
      title: "Teaching",
      items: [{ label: "Batches", href: "/admin/batches", icon: Layers }],
    },
    {
      title: "Revenue",
      items: [
        { label: "Plans", href: "/admin/plans", icon: CreditCard },
        { label: "Add-ons", href: "/admin/add-ons", icon: Package },
        { label: "Subscriptions", href: "/admin/subscriptions", icon: Repeat },
        { label: "Payments", href: "/admin/payments", icon: IndianRupee },
      ],
    },
    {
      title: "Platform",
      items: [{ label: "Settings", href: "/admin/settings", icon: Settings, preview: true }],
    },
  ],
};

/** The area's navigation without preview-only pages when the UI preview is off; empty sections dropped. */
export function visibleNavigation(area: AppArea, showPreview: boolean): NavSection[] {
  if (showPreview) return APP_NAVIGATION[area];
  return APP_NAVIGATION[area]
    .map((section) => ({ ...section, items: section.items.filter((item) => !item.preview) }))
    .filter((section) => section.items.length > 0);
}

/** First page of each area outside the UI preview (the dashboards still render development data). */
export const AREA_LIVE_HOME: Record<AppArea, string> = {
  student: "/student/classes",
  instructor: "/instructor/schedule",
  admin: "/admin/batches",
};

export const PUBLIC_NAVIGATION = [
  { label: "Programs", href: "/programs" },
  { label: "Instructors", href: "/instructors" },
  { label: "Membership", href: "/membership" },
  { label: "About", href: "/about" },
  { label: "Contact", href: "/contact" },
] as const;

export function isNavItemActive(item: NavItem, pathname: string): boolean {
  if (item.matchNested === false) return pathname === item.href;
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}
