import { screen, userEvent, waitFor } from "@testing-library/react-native";
import { useSession } from "@/features/auth/auth-provider";
import { api } from "@/lib/api";
import { renderInApp } from "@/testing/render-in-app";
import { AdminOnly } from "../admin-only";
import { ManageHub } from "../manage-hub";
import { InviteForm } from "./invite-form";
import { PersonDetail } from "./person-detail";

jest.mock("@/features/auth/auth-provider", () => ({ useSession: jest.fn() }));
jest.mock("@/lib/api", () => ({
  api: {
    admin: {
      getUser: jest.fn(),
      updateUser: jest.fn(),
      inviteUser: jest.fn(),
      resendInvite: jest.fn(),
    },
  },
}));
jest.mock("expo-router", () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
}));

const ME = "11111111-1111-4111-8111-111111111111";
const THEM = "22222222-2222-4222-8222-222222222222";

function signedInWith(permissions: string[]) {
  jest.mocked(useSession).mockReturnValue({
    user: { id: ME, name: "Admin", role: "super_admin" },
    permissions,
  } as unknown as ReturnType<typeof useSession>);
}

const person = {
  id: THEM,
  name: "Meera Iyer",
  email: "meera@example.com",
  emailVerified: true,
  role: "student" as const,
  status: "active" as const,
  invitePending: false,
  createdAt: "2026-11-01T00:00:00.000Z",
  lastActiveAt: null,
};

describe("Manage access", () => {
  it("AdminOnly shows the screen for any one of the listed permissions", async () => {
    signedInWith(["classes.manage_assigned"]);
    await renderInApp(
      <AdminOnly permission={["batches.manage", "classes.manage_assigned"]}>
        <></>
      </AdminOnly>,
    );
    expect(screen.queryByText("Admins only")).toBeNull();
  });

  it("AdminOnly shows 'Admins only' without the permission", async () => {
    signedInWith(["profile.read_own"]);
    await renderInApp(
      <AdminOnly permission="users.manage">
        <></>
      </AdminOnly>,
    );
    expect(screen.getByText("Admins only")).toBeOnTheScreen();
  });

  it("the hub lists only the areas the account may open", async () => {
    signedInWith(["users.manage", "reports.read"]);
    await renderInApp(<ManageHub />);
    expect(screen.getByText("People")).toBeOnTheScreen();
    expect(screen.getByText("Reports")).toBeOnTheScreen();
    expect(screen.queryByText("Payments")).toBeNull();
    expect(screen.queryByText("Batches")).toBeNull();
  });
});

describe("InviteForm", () => {
  beforeEach(() => signedInWith(["users.manage"]));

  it("invites a teacher with a tidied email and confirms where it went", async () => {
    const user = userEvent.setup();
    jest.mocked(api.admin.inviteUser).mockResolvedValue({
      ...person,
      role: "instructor",
      email: "ravi@example.com",
      name: "Ravi",
      invitePending: true,
    });
    await renderInApp(<InviteForm />);
    expect(screen.getByTestId("invite-send")).toBeDisabled();
    await user.type(screen.getByTestId("invite-name"), "Ravi");
    await user.type(screen.getByTestId("invite-email"), " Ravi@Example.com ");
    await user.press(screen.getByTestId("invite-send"));
    expect(api.admin.inviteUser).toHaveBeenCalledWith({
      name: "Ravi",
      email: "ravi@example.com",
      role: "instructor",
    });
    expect(await screen.findByText("Invite sent to ravi@example.com")).toBeOnTheScreen();
  });

  it("shows the server's reason when the invite is refused", async () => {
    const user = userEvent.setup();
    jest
      .mocked(api.admin.inviteUser)
      .mockRejectedValue(new Error("An account with this email already exists."));
    await renderInApp(<InviteForm />);
    await user.type(screen.getByTestId("invite-name"), "Ravi");
    await user.type(screen.getByTestId("invite-email"), "ravi@example.com");
    await user.press(screen.getByTestId("invite-send"));
    expect(await screen.findByTestId("invite-error")).toBeOnTheScreen();
    expect(screen.queryByTestId("invite-sent")).toBeNull();
  });
});

describe("PersonDetail", () => {
  beforeEach(() => signedInWith(["users.manage"]));

  it("changes a role only with a reason, and says what happened", async () => {
    const user = userEvent.setup();
    jest.mocked(api.admin.getUser).mockResolvedValue(person);
    jest.mocked(api.admin.updateUser).mockResolvedValue({ ...person, role: "instructor" });
    await renderInApp(<PersonDetail userId={THEM} />);
    await user.press(await screen.findByTestId("person-role"));
    await user.press(screen.getByTestId("person-role-instructor"));
    expect(screen.getByTestId("person-reason-confirm")).toBeDisabled();
    await user.type(screen.getByTestId("person-reason-reason"), "Teaches mornings");
    await user.press(screen.getByTestId("person-reason-confirm"));
    expect(api.admin.updateUser).toHaveBeenCalledWith(THEM, {
      role: "instructor",
      reason: "Teaches mornings",
    });
    expect(await screen.findByText("Meera Iyer is now a teacher.")).toBeOnTheScreen();
  });

  it("offers to resend only while the invite is pending", async () => {
    const user = userEvent.setup();
    jest
      .mocked(api.admin.getUser)
      .mockResolvedValue({ ...person, role: "instructor", invitePending: true });
    jest.mocked(api.admin.resendInvite).mockResolvedValue(undefined as never);
    await renderInApp(<PersonDetail userId={THEM} />);
    await user.press(await screen.findByTestId("person-resend"));
    expect(api.admin.resendInvite).toHaveBeenCalledWith(THEM);
    await waitFor(() => expect(screen.getByTestId("person-done")).toBeOnTheScreen());
  });

  it("doesn't let an admin suspend their own account", async () => {
    jest.mocked(api.admin.getUser).mockResolvedValue({ ...person, id: ME, role: "super_admin" });
    await renderInApp(<PersonDetail userId={ME} />);
    await screen.findByTestId("person-role");
    expect(screen.queryByTestId("person-status")).toBeNull();
  });
});
