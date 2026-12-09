import { pgTable, primaryKey, text } from "drizzle-orm/pg-core";
import { timestamps } from "./columns";

/** The three roles (D-09: one role per account). Natural text keys keep FKs readable. */
export const roles = pgTable("roles", {
  key: text("key").primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  ...timestamps,
});

export const permissions = pgTable("permissions", {
  key: text("key").primaryKey(),
  description: text("description").notNull(),
  ...timestamps,
});

/** Which permissions each role has. Defaults are inserted by migration 0001. */
export const rolePermissions = pgTable(
  "role_permissions",
  {
    roleKey: text("role_key")
      .notNull()
      .references(() => roles.key, { onDelete: "cascade", onUpdate: "cascade" }),
    permissionKey: text("permission_key")
      .notNull()
      .references(() => permissions.key, { onDelete: "cascade", onUpdate: "cascade" }),
    ...timestamps,
  },
  (t) => [primaryKey({ columns: [t.roleKey, t.permissionKey], name: "role_permissions_pkey" })],
);
