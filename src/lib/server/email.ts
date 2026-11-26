import "server-only";
import { RESEND_API_KEY, EMAIL_FROM, IS_PROD } from "./config";
import { logError, logInfo } from "./logger";

/**
 * Transactional email. Resend REST API (no SDK — plain fetch, 10s timeout).
 * When RESEND_API_KEY is absent (sandbox/dev), emails are logged to the
 * console as [email:mock] INCLUDING the action link so local E2E can flow
 * end-to-end. Send failures never break the calling auth flow — they log and
 * return { ok:false } (the auth routes respond with generic success either
 * way, so email deliverability is not user-observable).
 */

export type MailTemplate = { subject: string; html: string; text: string };

/**
 * Audit r2 (SEC-3): attacker-controlled strings (org name, future template
 * variables) are interpolated into email HTML — escape them so a crafted org
 * name cannot inject markup/links into trusted-looking transactional mail.
 */
function escapeHtml(s: string): string {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function shell(title: string, bodyHtml: string, lang: "ar" | "en"): string {
  const dir = lang === "ar" ? "rtl" : "ltr";
  return `<!doctype html><html lang="${lang}" dir="${dir}"><body style="margin:0;padding:24px;background:#f7f7f8;font-family:system-ui,-apple-system,'Segoe UI',Tahoma,sans-serif;">
<div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:12px;padding:32px;border:1px solid #ececf0;">
<h1 style="margin:0 0 16px;font-size:18px;color:#111;">${escapeHtml(title)}</h1>
<div style="font-size:14px;line-height:1.7;color:#333;">${bodyHtml}</div>
<p style="margin-top:28px;font-size:12px;color:#888;">Wasil AI — واصل AI</p>
</div></body></html>`;
}

function button(link: string, label: string): string {
  return `<p style="margin:20px 0;"><a href="${escapeHtml(link)}" style="display:inline-block;background:#111;color:#fff;text-decoration:none;padding:11px 22px;border-radius:8px;font-size:14px;font-weight:600;">${escapeHtml(label)}</a></p>
<p style="font-size:12px;color:#888;word-break:break-all;">${escapeHtml(link)}</p>`;
}

const COPY = {
  verify: {
    ar: { subject: "تفعيل بريدك في واصل AI", title: "تفعيل البريد الإلكتروني", body: "اضغط الزر لتأكيد بريدك الإلكتروني. الرابط صالح لمدة 48 ساعة.", cta: "تأكيد البريد" },
    en: { subject: "Verify your email — Wasil AI", title: "Verify your email", body: "Click the button to confirm your email address. The link is valid for 48 hours.", cta: "Verify email" },
  },
  reset: {
    ar: { subject: "إعادة تعيين كلمة المرور — واصل AI", title: "إعادة تعيين كلمة المرور", body: "تلقينا طلب إعادة تعيين كلمة المرور. الرابط صالح لمدة ساعة واحدة. إن لم تطلب ذلك، تجاهل هذه الرسالة.", cta: "إعادة التعيين" },
    en: { subject: "Reset your password — Wasil AI", title: "Reset your password", body: "We received a request to reset your password. The link is valid for 1 hour. If this wasn't you, ignore this email.", cta: "Reset password" },
  },
  invite: {
    ar: { subject: "دعوة للانضمام إلى", title: "دعوة فريق", body: "تمت دعوتك للانضمام إلى", cta: "قبول الدعوة" },
    en: { subject: "You're invited to join", title: "Team invitation", body: "You've been invited to join", cta: "Accept invitation" },
  },
  // ISSUE-107 P3-3: the invitee already has a Wasil account (checked at send
  // time by the invite route) — sign-in copy instead of sign-up confusion.
  // Same /login?invite=TOKEN link: the accept card (A1 fix) renders for the
  // signed-in user, so no separate accept URL is needed.
  inviteExisting: {
    ar: { subject: "دعوة للانضمام إلى", title: "دعوة فريق", body: "لديك حساب لدى واصل بالفعل — سجّل الدخول بنفس البريد لقبول دعوتك للانضمام إلى", cta: "تسجيل الدخول لقبول الدعوة" },
    en: { subject: "You're invited to join", title: "Team invitation", body: "You already have a Wasil account with this email — sign in to accept your invitation to join", cta: "Sign in to accept" },
  },
} as const;

export function tplVerifyEmail(link: string, lang: "ar" | "en"): MailTemplate {
  const c = COPY.verify[lang];
  return { subject: c.subject, html: shell(c.title, `<p>${c.body}</p>${button(link, c.cta)}`, lang), text: `${c.body}\n${link}` };
}

export function tplResetPassword(link: string, lang: "ar" | "en"): MailTemplate {
  const c = COPY.reset[lang];
  return { subject: c.subject, html: shell(c.title, `<p>${c.body}</p>${button(link, c.cta)}`, lang), text: `${c.body}\n${link}` };
}

export function tplTeamInvite(
  link: string,
  orgName: string,
  lang: "ar" | "en",
  existingAccount = false,
): MailTemplate {
  const c = existingAccount ? COPY.inviteExisting[lang] : COPY.invite[lang];
  // Audit r2 (SEC-3): orgName is admin-set free text — escaped in the HTML
  // body/heading (subject/text stay plain-text headers).
  return {
    subject: `${c.subject} ${orgName}`,
    html: shell(escapeHtml(c.title), `<p>${c.body} <strong>${escapeHtml(orgName)}</strong>.</p>${button(link, c.cta)}`, lang),
    text: `${c.body} ${orgName}\n${link}`,
  };
}

/**
 * Send a transactional email via the Resend REST API.
 *
 * `headers` (C4-a, email support channel) — OPTIONAL custom SMTP headers,
 * threaded through to the provider JSON body verbatim. The email channel's
 * reply path uses it for RFC-5322 threading (In-Reply-To / References) so a
 * customer's mail client groups the reply with their original thread. Absent
 * → byte-identical body to the previous behavior (auth flows pass nothing).
 * Mock behavior is unchanged: without RESEND_API_KEY the send is logged as
 * [email:mock] and returns { ok: true, mock: true } — headers included in the
 * log line's subject context only, never fetched over the network.
 */
export async function sendEmail(
  to: string,
  tpl: MailTemplate,
  headers?: Record<string, string>,
): Promise<{ ok: boolean; mock: boolean; error?: string }> {
  if (!RESEND_API_KEY) {
    // Sandbox/dev mock — log the full message so local flows can complete.
    const linkMatch = tpl.text.match(/https?:\/\/\S+/);
    logInfo("[email:mock] sent", { to, subject: tpl.subject, ...(linkMatch ? { link: linkMatch[0] } : {}) });
    return { ok: true, mock: true };
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: EMAIL_FROM,
        to: [to],
        subject: tpl.subject,
        html: tpl.html,
        text: tpl.text,
        ...(headers ? { headers } : {}),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      logError("[email] provider error", { status: res.status, body: body.slice(0, 300) });
      return { ok: false, mock: false, error: `provider ${res.status}` };
    }
    return { ok: true, mock: false };
  } catch (e) {
    logError("[email] send failed", { err: e });
    return { ok: false, mock: false, error: "send_failed" };
  }
}

/** Fire-and-forget helper — auth flows must not wait on or fail with email. */
export function sendEmailSafe(to: string, tpl: MailTemplate): void {
  void sendEmail(to, tpl).catch(() => {});
}

export { IS_PROD };
