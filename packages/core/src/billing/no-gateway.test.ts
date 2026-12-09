import { beforeAll, describe, expect, it } from "vitest";
import { isAppError } from "../errors";
import { entitlementsFor } from "../services/entitlements";
import { createSeededTestCore, createSignedInUser, meta } from "../testing/harness";

// Without Razorpay keys (D-57: payments are taken outside the app for now), online checkout is
// refused with a clear message and admins activate memberships with complimentary grants.

let t: Awaited<ReturnType<typeof createSeededTestCore>>;

beforeAll(async () => {
  t = await createSeededTestCore({ razorpay: null });
});

describe("billing without a payment provider", () => {
  it("refuses checkout and points the student to the team", async () => {
    const { actor } = await createSignedInUser(t.core, "no-gateway@example.com");
    const catalog = await t.core.billing.catalog();
    const plan = catalog.plans[0]!;
    const error = await t.core.billing
      .createOrder(actor, { planId: plan.id, addonIds: [] }, null, meta())
      .then(() => null)
      .catch((e: unknown) => e);
    expect(isAppError(error) && error.code).toBe("SERVICE_UNAVAILABLE");
    expect(error instanceof Error && error.message).toMatch(/contact us/);
    expect([...(await entitlementsFor(t.core.db, actor.userId, new Date()))]).toEqual([]);
  });

  it("still lets an admin activate a membership with a grant", async () => {
    const { actor } = await createSignedInUser(t.core, "paid-by-upi@example.com");
    const plan = (await t.core.billing.catalog()).plans[0]!;
    const items = await t.core.billingAdmin.grant(
      await t.as("admin"),
      {
        studentId: actor.userId,
        planId: plan.id,
        addonIds: [],
        reason: "Paid by GPay, UTR 123456789012",
      },
      meta(),
    );
    expect(items.length).toBeGreaterThan(0);
    expect((await entitlementsFor(t.core.db, actor.userId, new Date())).size).toBeGreaterThan(0);
  });
});
