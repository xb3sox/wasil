import { mailpitUrl } from "../constants";

interface MailpitSearchResponse {
  messages: { ID: string; Subject: string }[];
}

interface MailpitMessageResponse {
  HTML: string;
  Text: string;
  Subject: string;
}

const mailpitApi = (path: string) => `${mailpitUrl}/api/v1${path}`;

const searchMessages = async (email: string) => {
  const query = encodeURIComponent(`to:"${email}"`);
  const response = await fetch(mailpitApi(`/search?query=${query}&limit=1`));

  if (!response.ok) {
    throw new Error(`Mailpit search failed: ${response.status}`);
  }

  const data = (await response.json()) as MailpitSearchResponse;
  return data.messages;
};

const getMessage = async (id: string) => {
  const response = await fetch(mailpitApi(`/message/${id}`));

  if (!response.ok) {
    throw new Error(`Mailpit message fetch failed: ${response.status}`);
  }

  return (await response.json()) as MailpitMessageResponse;
};

/** Latest message sent to `email`, or null while it has not arrived. */
export const latestEmailHtml = async (email: string) => {
  const message = (await searchMessages(email)).at(0);
  if (!message) {
    return null;
  }
  return (await getMessage(message.ID)).HTML;
};

/** The Better Auth email verification link in a confirm-email message. */
export const extractVerificationLink = (html: string) => {
  const match = html.match(/href="([^"]*\/api\/auth\/verify-email[^"]*)"/);
  return match?.[1]?.replace(/&amp;/g, "&") ?? null;
};
