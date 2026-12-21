/**
 * Branded auth emails (sign-up confirmation, password reset, magic link, email change, invite, reauthentication).
 *
 *   npm run emails:render   # writes supabase/templates/*.html only
 *   npm run emails:push     # also uploads the logo to Storage and applies the templates to the hosted project
 *
 * Reads .env.deploy (SUPABASE_PROJECT_REF, SUPABASE_ACCESS_TOKEN, SUPABASE_SECRET_KEY).
 * The templates use Supabase's Go template variables ({{ .ConfirmationURL }}, {{ .Email }}, ...).
 * Email clients block SVG and inline images, so the logo is a PNG served from a public Storage bucket.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const APP = "AI Task Manager";
const TAGLINE = "Turn messy notes into organized tasks.";
const BUCKET = "brand";
const LOGO_OBJECT = "logo-v1.png"; // bump the version to bust email-client image caches
const C = {
  page: "#F6F7F9",
  card: "#FFFFFF",
  border: "#E2E5EB",
  text: "#0F172A",
  muted: "#475569",
  subtle: "#94A3B8",
  primary: "#4F46E5",
  primaryMuted: "#EEF2FF",
};
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

const push = process.argv.includes("--push");
const ref = process.env.SUPABASE_PROJECT_REF;
if (!ref) fail("Missing SUPABASE_PROJECT_REF (see .env.deploy.example)");
const projectUrl = `https://${ref}.supabase.co`;
const logoUrl = `${projectUrl}/storage/v1/object/public/${BUCKET}/${LOGO_OBJECT}`;

interface Email {
  key: string; // Management API suffix and file name
  subject: string;
  preheader: string;
  title: string;
  body: string;
  action?: { label: string; url: string };
  note?: string;
  reason: string;
}

const emails: Email[] = [
  {
    key: "confirmation",
    subject: `Confirm your ${APP} account`,
    preheader: "One tap and you're in. Your tasks are waiting.",
    title: "Confirm your email",
    body: `Thanks for signing up! Confirm <strong style="color:${C.text}">{{ .Email }}</strong> to start turning notes into tasks.`,
    action: { label: "Confirm email", url: "{{ .ConfirmationURL }}" },
    note: "Open this email on the phone where you use the app and you'll be signed in automatically. Opened it somewhere else? Your account is still confirmed, so just sign in.",
    reason: `someone signed up for ${APP} with {{ .Email }}`,
  },
  {
    key: "recovery",
    subject: `Reset your ${APP} password`,
    preheader: "Use this link to choose a new password.",
    title: "Reset your password",
    body: "We received a request to reset your password. The link is valid for one hour and can be used once.",
    action: { label: "Reset password", url: "{{ .ConfirmationURL }}" },
    reason: `a password reset was requested for {{ .Email }}`,
  },
  {
    key: "magic_link",
    subject: `Your ${APP} sign-in link`,
    preheader: "Sign in with one tap. No password needed.",
    title: "Sign in to your account",
    body: "Tap the button below to sign in. The link is valid for one hour and can be used once.",
    action: { label: "Sign in", url: "{{ .ConfirmationURL }}" },
    reason: `a sign-in link was requested for {{ .Email }}`,
  },
  {
    key: "email_change",
    subject: `Confirm your new ${APP} email`,
    preheader: "Confirm the change to your account email.",
    title: "Confirm your new email",
    body: `Confirm that you want to change your account email from <strong style="color:${C.text}">{{ .Email }}</strong> to <strong style="color:${C.text}">{{ .NewEmail }}</strong>.`,
    action: { label: "Confirm change", url: "{{ .ConfirmationURL }}" },
    reason: `an email change was requested for your ${APP} account`,
  },
  {
    key: "invite",
    subject: `You're invited to ${APP}`,
    preheader: "Accept your invitation to get started.",
    title: "You've been invited",
    body: `You've been invited to ${APP}, where you can write down what's on your mind and get a clean, prioritized task list back.`,
    action: { label: "Accept invitation", url: "{{ .ConfirmationURL }}" },
    reason: `you were invited to ${APP} at {{ .Email }}`,
  },
  {
    key: "reauthentication",
    subject: `Your ${APP} verification code`,
    preheader: "Use this code to confirm it's you.",
    title: "Confirm it's you",
    body: `Enter this code in the app to continue:</p><p style="margin:0 0 24px;font-size:32px;font-weight:700;letter-spacing:8px;color:${C.text}">{{ .Token }}`,
    reason: `a sensitive action was requested on your ${APP} account`,
  },
];

function render(e: Email): string {
  const button = e.action
    ? `
          <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px">
            <tr><td style="border-radius:10px;background:${C.primary}">
              <a href="${e.action.url}" target="_blank" style="display:inline-block;padding:14px 28px;font-family:${FONT};font-size:16px;font-weight:600;color:#FFFFFF;text-decoration:none;border-radius:10px">${e.action.label}</a>
            </td></tr>
          </table>`
    : "";
  const note = e.note
    ? `
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px">
            <tr><td style="padding:14px 16px;background:${C.primaryMuted};border-radius:10px;font-size:14px;line-height:20px;color:${C.muted}">📱 ${e.note}</td></tr>
          </table>`
    : "";
  const fallback = e.action
    ? `
          <p style="margin:0;font-size:13px;line-height:20px;color:${C.subtle}">Button not working? Copy this link into your browser:<br>
            <a href="${e.action.url}" style="color:${C.primary};word-break:break-all">${e.action.url}</a></p>`
    : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light only">
  <meta name="supported-color-schemes" content="light">
  <title>${e.subject}</title>
</head>
<body style="margin:0;padding:0;background:${C.page}">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0">${e.preheader}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.page}">
    <tr><td align="center" style="padding:32px 16px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:480px">
        <tr><td style="padding:0 0 20px">
          <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
            <td style="vertical-align:middle"><img src="${logoUrl}" width="44" height="44" alt="${APP} logo" style="display:block;border:0;border-radius:11px"></td>
            <td style="vertical-align:middle;padding-left:12px;font-family:${FONT};font-size:18px;font-weight:700;color:${C.text}">${APP}</td>
          </tr></table>
        </td></tr>
        <tr><td style="background:${C.card};border:1px solid ${C.border};border-radius:16px;padding:32px;font-family:${FONT}">
          <h1 style="margin:0 0 12px;font-size:22px;line-height:28px;font-weight:700;color:${C.text}">${e.title}</h1>
          <p style="margin:0 0 24px;font-size:16px;line-height:24px;color:${C.muted}">${e.body}</p>${button}${note}${fallback}
        </td></tr>
        <tr><td style="padding:20px 8px 0;font-family:${FONT};font-size:12px;line-height:18px;color:${C.subtle};text-align:center">
          You're receiving this because ${e.reason}. If this wasn't you, you can safely ignore this email.<br><br>
          <strong style="color:${C.muted}">${APP}</strong> · ${TAGLINE}
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>
`;
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

mkdirSync("supabase/templates", { recursive: true });
for (const e of emails) writeFileSync(`supabase/templates/${e.key}.html`, render(e));
console.log(`Rendered ${emails.length} templates to supabase/templates/ (logo: ${logoUrl})`);

if (push) {
  const token = process.env.SUPABASE_ACCESS_TOKEN ?? fail("Missing SUPABASE_ACCESS_TOKEN");
  const secret = process.env.SUPABASE_SECRET_KEY ?? fail("Missing SUPABASE_SECRET_KEY");

  const admin = createClient(projectUrl, secret, { auth: { persistSession: false } });
  const { error: bucketError } = await admin.storage.createBucket(BUCKET, {
    public: true,
    allowedMimeTypes: ["image/png"],
    fileSizeLimit: "1MB",
  });
  if (bucketError && !/already exists/i.test(bucketError.message)) fail(`createBucket: ${bucketError.message}`);
  const { error: uploadError } = await admin.storage
    .from(BUCKET)
    .upload(LOGO_OBJECT, readFileSync("assets/brand/logo-email.png"), {
      contentType: "image/png",
      cacheControl: "31536000",
      upsert: true,
    });
  if (uploadError) fail(`upload: ${uploadError.message}`);
  const head = await fetch(logoUrl, { method: "HEAD" });
  if (!head.ok) fail(`Logo is not publicly reachable: HTTP ${head.status}`);
  console.log("Logo uploaded and publicly reachable");

  const body: Record<string, string> = {};
  for (const e of emails) {
    body[`mailer_subjects_${e.key}`] = e.subject;
    body[`mailer_templates_${e.key}_content`] = render(e);
  }
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/config/auth`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) fail(`Updating templates failed: HTTP ${res.status} ${await res.text()}`);
  console.log(`Applied ${emails.length} branded templates to project ${ref}`);
}
