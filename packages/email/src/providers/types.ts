/** Threading headers for replies in an email conversation. */
export interface EmailThreadingHeaders {
  /** Message-ID of this email, with angle brackets. */
  messageId?: string;
  inReplyTo?: string;
  references?: string[];
  replyTo?: string;
}

export interface EmailProviderStrategy {
  send: (
    args: {
      to: string;
      subject: string;
      text: string;
      html?: string;
    } & EmailThreadingHeaders,
  ) => Promise<void>;
}
