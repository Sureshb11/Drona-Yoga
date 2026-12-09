import { createHmac, randomBytes } from "node:crypto";
import { SEED_PASSWORD, seedDevelopmentData, seedEmail } from "@repo/core";
import { runMigrations } from "@repo/db";
import type * as NextServer from "next/server";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { getCore, getDatabaseHandle } from "@/server/core";
import * as adminPayments from "./admin/payments/route";
import * as adminPlan from "./admin/plans/[planId]/route";
import * as adminPlans from "./admin/plans/route";
import * as adminReport from "./admin/reports/subscriptions/route";
import * as signIn from "./auth/sign-in/route";
import * as checkoutOrders from "./checkout/orders/route";
import * as checkoutVerify from "./checkout/verify/route";
import * as billingCron from "./internal/cron/billing/route";
import * as membership from "./me/membership/route";
import * as myPayments from "./me/payments/route";
import * as plans from "./plans/route";
import * as razorpayWebhook from "./webhooks/razorpay/route";

vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof NextServer>()),
  connection: async () => undefined,
}));

// HTTP-level checks of the billing routes. Razorpay's REST API is replaced at the fetch boundary
// (api.razorpay.com only), so the real gateway code (Basic auth, bodies, parsing) runs here.
const ORIGIN = "http://localhost:3000";
const KEY_ID = "rzp_test_WebRouteTest01";
const KEY_SECRET = "web-test-razorpay-key-secret";
const WEBHOOK_SECRET = "web-test-razorpay-webhook-secret";
let ip = 0;
type Auth = { cookie?: string; token?: string };
const params = <T extends object>(value: T) => ({ params: Promise.resolve(value) });

// ── A minimal Razorpay API ─────────────────────────────────────────────────
type FakePayment = {
  id: string;
  amount: number;
  currency: string;
  status: string;
  order_id: string;
  method: string;
  amount_refunded: number;
};
const rzOrders = new Map<
  string,
  { id: string; amount: number; currency: string; receipt: string }
>();
const rzPayments = new Map<string, FakePayment>();
const rzCalls: { method: string; path: string; authorization: string | null }[] = [];
const realFetch = globalThis.fetch;

async function fakeRazorpay(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (url.host !== "api.razorpay.com") return realFetch(input, init);
  const headers = new Headers(init?.headers);
  const method = init?.method ?? "GET";
  rzCalls.push({ method, path: url.pathname, authorization: headers.get("authorization") });
  const expected = `Basic ${Buffer.from(`${KEY_ID}:${KEY_SECRET}`).toString("base64")}`;
  if (headers.get("authorization") !== expected) {
    return Response.json(
      { error: { code: "BAD_REQUEST_ERROR", description: "Auth failed" } },
      { status: 401 },
    );
  }
  if (method === "POST" && url.pathname === "/v1/orders") {
    const body = JSON.parse(String(init?.body)) as {
      amount: number;
      currency: string;
      receipt: string;
    };
    const order = { id: `order_${randomBytes(7).toString("hex")}`, ...body, status: "created" };
    rzOrders.set(order.id, order);
    return Response.json(order);
  }
  const payment = /^\/v1\/payments\/([^/]+)$/.exec(url.pathname);
  if (method === "GET" && payment) {
    const p = rzPayments.get(payment[1]!);
    return p
      ? Response.json(p)
      : Response.json({ error: { code: "BAD_REQUEST_ERROR" } }, { status: 404 });
  }
  return Response.json(
    { error: { code: "BAD_REQUEST_ERROR", description: "Not faked" } },
    { status: 400 },
  );
}

/** Checkout paying an order: a captured payment and the signature Checkout returns. */
function checkoutPays(orderId: string) {
  const order = rzOrders.get(orderId)!;
  const payment: FakePayment = {
    id: `pay_${randomBytes(7).toString("hex")}`,
    amount: order.amount,
    currency: order.currency,
    status: "captured",
    order_id: orderId,
    method: "upi",
    amount_refunded: 0,
  };
  rzPayments.set(payment.id, payment);
  return {
    payment,
    razorpayOrderId: orderId,
    razorpayPaymentId: payment.id,
    razorpaySignature: createHmac("sha256", KEY_SECRET)
      .update(`${orderId}|${payment.id}`)
      .digest("hex"),
  };
}

// ── HTTP helpers ───────────────────────────────────────────────────────────
function request(
  path: string,
  auth: Auth,
  init: { method?: string; body?: object | string; headers?: Record<string, string> } = {},
) {
  const headers = new Headers({ "x-forwarded-for": `198.51.100.${++ip % 250}`, ...init.headers });
  if (auth.cookie) headers.set("cookie", auth.cookie);
  if (auth.token) headers.set("authorization", `Bearer ${auth.token}`);
  if (init.method && init.method !== "GET" && !headers.has("origin") && !auth.token) {
    headers.set("origin", ORIGIN);
  }
  let body: string | undefined;
  if (typeof init.body === "string") body = init.body;
  else if (init.body !== undefined) {
    headers.set("content-type", "application/json");
    body = JSON.stringify(init.body);
  }
  return new Request(`${ORIGIN}/api/v1${path}`, { method: init.method ?? "GET", headers, body });
}

async function login(local: string, mobile = false): Promise<Auth> {
  const response = await signIn.POST(
    request(
      "/auth/sign-in",
      {},
      {
        method: "POST",
        body: { email: seedEmail(local), password: SEED_PASSWORD },
        headers: mobile ? { "x-client-platform": "mobile" } : {},
      },
    ),
    params({}),
  );
  expect(response.status).toBe(200);
  if (mobile) return { token: ((await response.json()) as { data: { token: string } }).data.token };
  return {
    cookie: response.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; "),
  };
}

const json = async <T>(response: Response) => (await response.json()) as T;
const errorCode = async (response: Response) =>
  (await json<{ error: { code: string } }>(response)).error.code;

let admin: Auth;
let meera: Auth;
let imranMobile: Auth;
let monthlyId: string;

beforeAll(async () => {
  vi.stubGlobal("fetch", fakeRazorpay);
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  await runMigrations(getDatabaseHandle());
  await seedDevelopmentData(getCore().db);
  [admin, meera, imranMobile] = await Promise.all([
    login("admin"),
    login("meera.iyer"),
    login("imran.khan", true),
  ]);
}, 60_000);

describe("billing routes", () => {
  it("lists plans publicly with server prices", async () => {
    const response = await plans.GET(request("/plans", {}), params({}));
    expect(response.status).toBe(200);
    const { data } = await json<{
      data: { plans: { id: string; code: string }[]; addons: unknown[] };
    }>(response);
    expect(data.plans.map((p) => p.code)).toEqual([
      "monthly",
      "quarterly",
      "half_yearly",
      "annual",
    ]);
    expect(data.addons).toHaveLength(4);
    monthlyId = data.plans[0]!.id;
  });

  it("refuses checkout without a session, for non-students and with a client-supplied price", async () => {
    const body = { planId: monthlyId, addonIds: [] };
    expect(
      (
        await checkoutOrders.POST(
          request("/checkout/orders", {}, { method: "POST", body }),
          params({}),
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await checkoutOrders.POST(
          request("/checkout/orders", meera, { method: "POST", body }),
          params({}),
        )
      ).status,
    ).toBe(403);
    const priced = await checkoutOrders.POST(
      request("/checkout/orders", imranMobile, {
        method: "POST",
        body: { ...body, amountPaise: 100 },
      }),
      params({}),
    );
    expect(priced.status).toBe(400);
    expect(await errorCode(priced)).toBe("VALIDATION_FAILED");
  });

  it("blocks cookie-authenticated checkout from another site", async () => {
    const student = await login("ananya.rao");
    const response = await checkoutOrders.POST(
      request("/checkout/orders", student, {
        method: "POST",
        body: { planId: monthlyId, addonIds: [] },
        headers: { origin: "https://evil.example" },
      }),
      params({}),
    );
    expect(response.status).toBe(403);
  });

  it("creates one order per idempotency key, verifies the payment and activates the plan", async () => {
    const create = () =>
      checkoutOrders.POST(
        request("/checkout/orders", imranMobile, {
          method: "POST",
          body: { planId: monthlyId, addonIds: [] },
          headers: { "idempotency-key": "route-test-key-0001" },
        }),
        params({}),
      );
    const first = await create();
    expect(first.status).toBe(201);
    const order = (
      await json<{
        data: {
          paymentId: string;
          razorpay: { orderId: string; amountPaise: number; keyId: string };
        };
      }>(first)
    ).data;
    expect(order.razorpay.keyId).toBe(KEY_ID);
    expect(rzOrders.get(order.razorpay.orderId)?.amount).toBe(order.razorpay.amountPaise);
    const again = (await json<{ data: { paymentId: string } }>(await create())).data;
    expect(again.paymentId).toBe(order.paymentId);
    expect(rzCalls.filter((c) => c.path === "/v1/orders")).toHaveLength(1);

    const paid = checkoutPays(order.razorpay.orderId);
    const forged = await checkoutVerify.POST(
      request("/checkout/verify", imranMobile, {
        method: "POST",
        body: {
          paymentId: order.paymentId,
          razorpayOrderId: paid.razorpayOrderId,
          razorpayPaymentId: paid.razorpayPaymentId,
          razorpaySignature: "a".repeat(64),
        },
      }),
      params({}),
    );
    expect(forged.status).toBe(400);

    const verified = await checkoutVerify.POST(
      request("/checkout/verify", imranMobile, {
        method: "POST",
        body: {
          paymentId: order.paymentId,
          razorpayOrderId: paid.razorpayOrderId,
          razorpayPaymentId: paid.razorpayPaymentId,
          razorpaySignature: paid.razorpaySignature,
        },
      }),
      params({}),
    );
    expect(verified.status).toBe(200);
    const result = (
      await json<{ data: { payment: { status: string }; membership: { state: string } } }>(verified)
    ).data;
    expect(result.payment.status).toBe("captured");
    expect(result.membership.state).toBe("active");

    const me = (
      await json<{ data: { state: string; entitlements: string[] } }>(
        await membership.GET(request("/me/membership", imranMobile), params({})),
      )
    ).data;
    expect(me.entitlements).toEqual(["live.base"]);
    const history = (
      await json<{ data: { status: string }[] }>(
        await myPayments.GET(request("/me/payments", imranMobile), params({})),
      )
    ).data;
    expect(history[0]?.status).toBe("captured");
  });

  it("accepts only correctly signed webhooks, once per event id", async () => {
    const order = (
      await json<{ data: { paymentId: string; razorpay: { orderId: string } } }>(
        await checkoutOrders.POST(
          request("/checkout/orders", await login("vikram.shah", true), {
            method: "POST",
            body: { planId: monthlyId, addonIds: [] },
          }),
          params({}),
        ),
      )
    ).data;
    const { payment } = checkoutPays(order.razorpay.orderId);
    const body = JSON.stringify({
      entity: "event",
      event: "payment.captured",
      payload: { payment: { entity: payment } },
      created_at: Math.floor(Date.now() / 1000),
    });
    const deliver = (signature: string | null) =>
      razorpayWebhook.POST(
        new Request(`${ORIGIN}/api/v1/webhooks/razorpay`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-razorpay-event-id": "evt_route_test_0001",
            ...(signature ? { "x-razorpay-signature": signature } : {}),
          },
          body,
        }),
      );
    expect((await deliver(null)).status).toBe(401);
    expect(
      (await deliver(createHmac("sha256", "wrong-secret").update(body).digest("hex"))).status,
    ).toBe(401);
    const signature = createHmac("sha256", WEBHOOK_SECRET).update(body).digest("hex");
    const first = await deliver(signature);
    expect(first.status).toBe(200);
    expect((await json<{ data: { status: string } }>(first)).data.status).toBe("processed");
    expect((await json<{ data: { status: string } }>(await deliver(signature))).data.status).toBe(
      "duplicate",
    );
  });

  it("keeps admin billing to admins and audits price changes", async () => {
    expect(
      (await adminPayments.GET(request("/admin/payments", imranMobile), params({}))).status,
    ).toBe(403);
    expect(
      (await adminReport.GET(request("/admin/reports/subscriptions", meera), params({}))).status,
    ).toBe(403);
    const list = await adminPayments.GET(
      request("/admin/payments?status=captured&limit=3", admin),
      params({}),
    );
    expect(list.status).toBe(200);
    expect((await json<{ data: unknown[] }>(list)).data).toHaveLength(3);
    const report = await adminReport.GET(
      request("/admin/reports/subscriptions", admin),
      params({}),
    );
    expect(report.status).toBe(200);

    const bad = await adminPlan.PATCH(
      request(`/admin/plans/${monthlyId}`, admin, { method: "PATCH", body: { pricePaise: 5 } }),
      params({ planId: monthlyId }),
    );
    expect(bad.status).toBe(400);
    const ok = await adminPlan.PATCH(
      request(`/admin/plans/${monthlyId}`, admin, {
        method: "PATCH",
        body: { pricePaise: 159_900, reason: "Route test" },
      }),
      params({ planId: monthlyId }),
    );
    expect(ok.status).toBe(200);
    const all = (
      await json<{ data: { id: string; pricePaise: number }[] }>(
        await adminPlans.GET(request("/admin/plans", admin), params({})),
      )
    ).data;
    expect(all.find((p) => p.id === monthlyId)?.pricePaise).toBe(159_900);
  });

  it("keeps the billing cron closed without the cron secret", async () => {
    const response = await billingCron.POST(
      new Request(`${ORIGIN}/api/v1/internal/cron/billing`, { method: "POST" }),
    );
    expect(response.status).toBe(404);
  });
});
