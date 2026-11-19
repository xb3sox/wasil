export interface GoldenHandbookSection {
  id: string;
  heading: string;
  content: string;
}

export const GOLDEN_HANDBOOK_SECTIONS: ReadonlyArray<GoldenHandbookSection> = [
  {
    id: "q01",
    heading: "Annual Plan Refunds",
    content:
      "Annual plans qualify for a full refund within a 30-day window after purchase.",
  },
  {
    id: "q02",
    heading: "Billing Email Updates",
    content:
      "Update your billing email address anytime inside Workspace Billing Settings.",
  },
  {
    id: "q03",
    heading: "Supported Payment Methods",
    content:
      "Supported payment methods include Visa, Mastercard, American Express, and SEPA direct debit.",
  },
  {
    id: "q04",
    heading: "Subscription Cancellation",
    content:
      "Cancel your subscription before the renewal date from Billing Settings to stop auto-renewal.",
  },
  {
    id: "q05",
    heading: "Mid-Cycle Downgrades",
    content:
      "Partial refunds are not issued for mid-cycle downgrades because prorated credits apply toward the next billing cycle.",
  },
  {
    id: "q06",
    heading: "Starter Plan Seats",
    content: "The Starter plan includes up to 5 team seats per workspace.",
  },
  {
    id: "q07",
    heading: "Inviting Members",
    content:
      "Invite a new workspace member through Organization Members by sending an email invitation.",
  },
  {
    id: "q08",
    heading: "Admin Role Permissions",
    content:
      "Admin role members have permissions to manage knowledge sources and configure agent drafts.",
  },
  {
    id: "q09",
    heading: "Two-Factor Authentication",
    content:
      "Enable two-factor authentication (2FA) under Account Security Settings with an authenticator app.",
  },
  {
    id: "q10",
    heading: "Passkey Sign-In",
    content:
      "You can sign in using a WebAuthn passkey registered under Account Security Settings.",
  },
  {
    id: "q11",
    heading: "Maximum PDF Size",
    content:
      "The maximum PDF upload size accepted for a knowledge file is 25 MB.",
  },
  {
    id: "q12",
    heading: "Indexing Duration",
    content:
      "Document indexing does not take long and usually finishes within seconds.",
  },
  {
    id: "q13",
    heading: "Parse Failure Handling",
    content:
      "When a source fails to parse, the status marks failed with diagnostics and up to three automatic retry attempts.",
  },
  {
    id: "q14",
    heading: "Deleting Outdated PDFs",
    content:
      "Delete an outdated PDF from an agent in Knowledge Sources to erase both the stored object and indexed chunks.",
  },
  {
    id: "q15",
    heading: "Deleted Documents in Answers",
    content:
      "Deleted documents never appear in future answers because their chunks are permanently removed immediately.",
  },
  {
    id: "q16",
    heading: "Publishing Agent Versions",
    content:
      "Publish a new agent version from Agent Settings using Publish Release to promote changes live.",
  },
  {
    id: "q17",
    heading: "Testing Unpublished Drafts",
    content:
      "Test any unpublished agent draft safely inside the Operator Playground before publishing live.",
  },
  {
    id: "q18",
    heading: "Allowed Widget Domains",
    content:
      "Restrict which domains can embed your widget by adding authorized origin hostnames in Agent Allowed Domains.",
  },
  {
    id: "q19",
    heading: "Widget Embed Script Tag",
    content:
      "Embed the widget using the copyable HTML script tag snippet displayed inside Agent Embed Settings.",
  },
  {
    id: "q20",
    heading: "Citation Linking",
    content:
      "Citation linking and source references work in responses via numbered [1] markers.",
  },
  {
    id: "q21",
    heading: "Human Handoff Requests",
    content:
      "When a visitor asks to speak with a human, the conversation escalates to support staff or queues an offline follow-up.",
  },
  {
    id: "q22",
    heading: "Chatwoot History Transfer",
    content:
      "Recent chat history and visitor context are transferred to Chatwoot automatically upon escalation.",
  },
  {
    id: "q23",
    heading: "Exporting Invoices",
    content:
      "Export your invoice history directly from Workspace Billing as downloadable PDF statements.",
  },
  {
    id: "q24",
    heading: "Viewing Message Usage",
    content:
      "View monthly message usage and plan quota counters on the Workspace Billing dashboard.",
  },
  {
    id: "q25",
    heading: "Monthly Message Limit Behavior",
    content:
      "When a workspace hits its monthly message limit, public widget turns return a polite quota notice without model generation.",
  },
  {
    id: "q26",
    heading: "Customizing Refusal Message",
    content:
      "Change the agent refusal message under Agent Configuration before publishing a new release.",
  },
  {
    id: "q27",
    heading: "Default AI Models",
    content:
      "Available AI models by default include gpt-4o-mini for fast grounded replies and gpt-4o.",
  },
  {
    id: "q28",
    heading: "Password Reset",
    content:
      "Reset your password from the sign-in Forgot Password page using a time-limited verification email link.",
  },
  {
    id: "q29",
    heading: "Multi-Workspace Membership",
    content:
      "One user account can belong to multiple workspaces simultaneously with independent roles per organization.",
  },
  {
    id: "q30",
    heading: "Transferring Ownership",
    content:
      "Transfer workspace ownership under Organization Members by promoting another administrator to the Owner role.",
  },
  {
    id: "q31",
    heading: "Knowledge File Storage",
    content:
      "Uploaded knowledge files are stored encrypted at rest in S3-compatible object buckets isolated by tenant prefix.",
  },
  {
    id: "q32",
    heading: "Model Training Privacy",
    content:
      "Customer conversation data and uploaded files are never used to train external base models.",
  },
  {
    id: "q33",
    heading: "Public Chat Rate Limits",
    content:
      "The public chat endpoint enforces per-IP, per-session, and workspace sliding-window rate limits returning HTTP 429.",
  },
  {
    id: "q34",
    heading: "Unanswered Questions Queue",
    content:
      "Review unanswered customer questions in Unresolved Inquiries and convert verified replies directly into Q&A sources.",
  },
  {
    id: "q35",
    heading: "Contacting Platform Support",
    content:
      "Contact platform support from the Help drawer with your workspace slug and request timestamp if your agent stops responding.",
  },
];
