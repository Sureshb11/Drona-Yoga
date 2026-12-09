import type { EmailMessage } from "./provider";

const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );

function layout(
  appName: string,
  heading: string,
  body: string,
  action: { label: string; url: string },
) {
  const url = escapeHtml(action.url);
  return `<!doctype html><html><body style="font-family:system-ui,sans-serif;color:#242424;line-height:1.5">
<p style="font-weight:600">${escapeHtml(appName)}</p>
<h1 style="font-size:20px">${escapeHtml(heading)}</h1>
<p>${escapeHtml(body)}</p>
<p><a href="${url}" style="display:inline-block;padding:10px 16px;border-radius:8px;background:#242424;color:#ffffff;text-decoration:none">${escapeHtml(action.label)}</a></p>
<p style="font-size:13px;color:#555">Or paste this link into your browser: ${url}</p>
<p style="font-size:13px;color:#555">If you didn't ask for this, you can ignore this email.</p>
</body></html>`;
}

export function verifyEmailMessage(input: {
  appName: string;
  to: string;
  name: string;
  url: string;
}): EmailMessage {
  const body = `Hi ${input.name}, confirm your email address to finish creating your account. The link expires in 24 hours.`;
  return {
    tag: "verify-email",
    to: input.to,
    subject: `Confirm your email for ${input.appName}`,
    text: `${body}\n\nConfirm your email: ${input.url}\n\nIf you didn't create an account, ignore this email.`,
    html: layout(input.appName, "Confirm your email", body, {
      label: "Confirm email",
      url: input.url,
    }),
  };
}

export function resetPasswordMessage(input: {
  appName: string;
  to: string;
  name: string;
  url: string;
}): EmailMessage {
  const body = `Hi ${input.name}, we received a request to reset your password. The link expires in 1 hour and can be used once.`;
  return {
    tag: "reset-password",
    to: input.to,
    subject: `Reset your ${input.appName} password`,
    text: `${body}\n\nReset your password: ${input.url}\n\nIf you didn't ask for this, ignore this email; your password won't change.`,
    html: layout(input.appName, "Reset your password", body, {
      label: "Choose a new password",
      url: input.url,
    }),
  };
}

export function inviteMessage(input: {
  appName: string;
  to: string;
  name: string;
  url: string;
}): EmailMessage {
  const body = `Hi ${input.name}, you're invited to teach on ${input.appName}. Choose a password to activate your instructor account. The link expires in 7 days and can be used once.`;
  return {
    tag: "invite",
    to: input.to,
    subject: `You're invited to teach on ${input.appName}`,
    text: `${body}\n\nChoose a password: ${input.url}\n\nIf you weren't expecting this, ignore this email.`,
    html: layout(input.appName, `You're invited to teach on ${input.appName}`, body, {
      label: "Choose a password",
      url: input.url,
    }),
  };
}
