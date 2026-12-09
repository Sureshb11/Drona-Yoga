import type { ClassroomMode, EntitlementKey } from "@repo/contracts";
import { describe, expect, it } from "vitest";
import { attendanceStatusFor, connectedSeconds } from "./attendance";
import {
  hostPermissions,
  modePermissions,
  publishGrants,
  resolveStudentAccess,
  type StudentAccess,
} from "./permissions";

const ents = (...keys: EntitlementKey[]) => new Set<EntitlementKey>(keys);
const BASE = ents("live.base");
const INTERACTIVE = ents("live.base", "classroom.interactive");
const PREMIUM = ents("live.base", "classroom.premium", "classroom.interactive");

function allowed(access: StudentAccess) {
  if (!access.allowed) throw new Error(`Expected access, got ${access.reason}`);
  return access;
}

describe("student access matrix (BUSINESS-RULES §4, D-04 default)", () => {
  const cases: [ClassroomMode, Set<EntitlementKey>, string][] = [
    ["regular", ents(), "SUBSCRIPTION_REQUIRED"],
    ["interactive", ents(), "SUBSCRIPTION_REQUIRED"],
    ["premium", ents(), "SUBSCRIPTION_REQUIRED"],
    // An add-on without a base plan grants nothing (entitlementsFor never returns this, but the
    // matrix must hold on its own).
    ["premium", ents("classroom.premium", "classroom.interactive"), "SUBSCRIPTION_REQUIRED"],
    ["regular", BASE, "watch"],
    ["regular", INTERACTIVE, "watch"],
    ["regular", PREMIUM, "watch"],
    ["interactive", BASE, "watch-limited"],
    ["interactive", INTERACTIVE, "publish"],
    ["interactive", PREMIUM, "publish"],
    ["premium", BASE, "ADDON_REQUIRED"],
    ["premium", INTERACTIVE, "ADDON_REQUIRED"],
    ["premium", PREMIUM, "publish"],
  ];

  it.each(cases)("%s class with %j → %s", (mode, entitlements, expected) => {
    const access = resolveStudentAccess({ mode, entitlements });
    if (!access.allowed) {
      expect(access.reason).toBe(expected);
      return;
    }
    const p = access.permissions;
    const grants = publishGrants(p);
    expect(p.role).toBe("student");
    expect(p.canModerate).toBe(false);
    expect(p.canRecord).toBe(false);
    expect(p.canUseAdvancedControls).toBe(false);
    expect(p.canScreenShare).toBe(false);
    expect(grants.canSubscribe).toBe(true);
    if (expected === "publish") {
      expect(p.canPublishCamera && p.canPublishMicrophone).toBe(true);
      expect(grants.canPublishSources.sort()).toEqual(["camera", "microphone"]);
      expect(p.layouts).toEqual(["speaker", "gallery"]);
      expect(access.limitedBy).toBeNull();
    } else {
      expect(p.canPublishCamera || p.canPublishMicrophone).toBe(false);
      expect(grants.canPublish).toBe(false);
      expect(grants.canPublishSources).toEqual([]);
      expect(p.layouts).toEqual(["speaker"]);
      expect(access.limitedBy).toBe(expected === "watch-limited" ? "ADDON_REQUIRED" : null);
    }
  });

  it("caps video at 1080p for Premium only", () => {
    expect(
      allowed(resolveStudentAccess({ mode: "premium", entitlements: PREMIUM })).permissions
        .maxVideoQuality,
    ).toBe("1080p");
    expect(
      allowed(resolveStudentAccess({ mode: "interactive", entitlements: PREMIUM })).permissions
        .maxVideoQuality,
    ).toBe("720p");
  });

  it("lets a host take away a student's camera or microphone", () => {
    const access = allowed(
      resolveStudentAccess({
        mode: "interactive",
        entitlements: INTERACTIVE,
        controls: { cameraAllowed: true, microphoneAllowed: false, screenShareAllowed: false },
      }),
    );
    expect(publishGrants(access.permissions).canPublishSources).toEqual(["camera"]);
    expect(access.limitedBy).toBe("HOST_RESTRICTED");
  });

  it("allows student screen share only in Premium, and only when a host grants it", () => {
    const granted = { cameraAllowed: true, microphoneAllowed: true, screenShareAllowed: true };
    const premium = allowed(
      resolveStudentAccess({ mode: "premium", entitlements: PREMIUM, controls: granted }),
    );
    expect(publishGrants(premium.permissions).canPublishSources).toContain("screen_share");
    const interactive = allowed(
      resolveStudentAccess({ mode: "interactive", entitlements: PREMIUM, controls: granted }),
    );
    expect(publishGrants(interactive.permissions).canPublishSources).not.toContain("screen_share");
  });

  it("stops a student publishing while a recording runs without their consent", () => {
    const without = allowed(
      resolveStudentAccess({
        mode: "premium",
        entitlements: PREMIUM,
        recording: { active: true, consented: false },
      }),
    );
    expect(publishGrants(without.permissions).canPublish).toBe(false);
    expect(without.limitedBy).toBe("RECORDING_CONSENT");
    const withConsent = allowed(
      resolveStudentAccess({
        mode: "premium",
        entitlements: PREMIUM,
        recording: { active: true, consented: true },
      }),
    );
    expect(publishGrants(withConsent.permissions).canPublish).toBe(true);
  });
});

describe("host permissions", () => {
  it.each(["regular", "interactive", "premium"] as const)(
    "%s: publishes everything, moderates",
    (mode) => {
      const p = hostPermissions(mode, { recordingAvailable: true });
      expect(publishGrants(p).canPublishSources.sort()).toEqual([
        "camera",
        "microphone",
        "screen_share",
        "screen_share_audio",
      ]);
      expect(p.canModerate).toBe(true);
      expect(p.canRaiseHand).toBe(false);
      expect(p.canUseAdvancedControls).toBe(mode === "premium");
      expect(p.canRecord).toBe(mode === "premium");
    },
  );

  it("can't record without recording storage", () => {
    expect(hostPermissions("premium", { recordingAvailable: false }).canRecord).toBe(false);
  });

  it("matches the student matrix for layouts", () => {
    expect(modePermissions("regular", "host").layouts).toEqual(["speaker"]);
    expect(modePermissions("premium", "host").layouts).toEqual(["speaker", "gallery"]);
  });
});

describe("attendance", () => {
  const t = (min: number) => new Date(Date.UTC(2026, 0, 1, 6, min));

  it("counts overlapping connections (two devices, reconnects) once", () => {
    const seconds = connectedSeconds(
      [
        { joinedAt: t(0), leftAt: t(20) },
        { joinedAt: t(10), leftAt: t(30) },
        { joinedAt: t(40), leftAt: t(45) },
      ],
      t(60),
    );
    expect(seconds).toBe(35 * 60);
  });

  it("closes open connections at the end time", () => {
    expect(connectedSeconds([{ joinedAt: t(30), leftAt: null }], t(60))).toBe(30 * 60);
    expect(connectedSeconds([], t(60))).toBe(0);
  });

  it("is present at the threshold, partial below, absent at zero", () => {
    expect(attendanceStatusFor(1800, 3600)).toBe("present");
    expect(attendanceStatusFor(1799, 3600)).toBe("partial");
    expect(attendanceStatusFor(0, 3600)).toBe("absent");
    expect(attendanceStatusFor(900, 3600, 25)).toBe("present");
  });
});
