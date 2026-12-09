import type { Permission } from "@repo/contracts";
import { type Href, router } from "expo-router";
import type { ComponentProps } from "react";
import type Ionicons from "@expo/vector-icons/Ionicons";
import { ListGroup, ListRow, Screen } from "@/components/ui";
import { usePermissions } from "./access";

interface Entry {
  label: string;
  icon: ComponentProps<typeof Ionicons>["name"];
  href: Href;
  permission: Permission;
  testID: string;
}

const SECTIONS: { title: string; entries: Entry[] }[] = [
  {
    title: "Studio",
    entries: [
      {
        label: "People",
        icon: "people-outline",
        href: "/manage/people",
        permission: "users.manage",
        testID: "manage-people",
      },
      {
        label: "Batches",
        icon: "albums-outline",
        href: "/manage/batches",
        permission: "batches.manage",
        testID: "manage-batches",
      },
    ],
  },
  {
    title: "Money",
    entries: [
      {
        label: "Memberships",
        icon: "ribbon-outline",
        href: "/manage/memberships",
        permission: "subscriptions.manage",
        testID: "manage-memberships",
      },
      {
        label: "Plans and add-ons",
        icon: "pricetags-outline",
        href: "/manage/catalog",
        permission: "plans.manage",
        testID: "manage-catalog",
      },
      {
        label: "Payments",
        icon: "receipt-outline",
        href: "/manage/payments",
        permission: "payments.read_all",
        testID: "manage-payments",
      },
    ],
  },
  {
    title: "Insight",
    entries: [
      {
        label: "Reports",
        icon: "stats-chart-outline",
        href: "/manage/reports",
        permission: "reports.read",
        testID: "manage-reports",
      },
      {
        label: "Audit log",
        icon: "shield-checkmark-outline",
        href: "/manage/audit",
        permission: "audit_logs.read",
        testID: "manage-audit",
      },
    ],
  },
];

/** The admin's index: one row per area the server lets this account open. */
export function ManageHub() {
  const permissions = usePermissions();
  return (
    <Screen>
      {SECTIONS.map((section) => {
        const entries = section.entries.filter((e) => permissions.has(e.permission));
        if (entries.length === 0) return null;
        return (
          <ListGroup key={section.title} title={section.title}>
            {entries.map((e) => (
              <ListRow
                key={e.label}
                icon={e.icon}
                label={e.label}
                onPress={() => router.push(e.href)}
                testID={e.testID}
              />
            ))}
          </ListGroup>
        );
      })}
    </Screen>
  );
}
