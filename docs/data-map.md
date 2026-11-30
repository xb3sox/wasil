# Data map: personal data, export and erase (issue #76)

The checklist every PDPL export / erase / retention claim points at. A store
that is not listed here has no proven deletion story.

Status: slice 1 (one data subject inside a workspace) is implemented.
Workspace export / erase on account closure and retention sweeps are later
slices of #76 and are marked _pending_ below. Legal review of the privacy
page and DPA text is not done.

## 1. Data-subject requests (one contact / visitor)

Routes: `POST /api/organizations/:id/privacy/subject/{preview,export,erase}`.
Owner or admin of that workspace only, verified email required. The
identifier travels in the JSON body (`{ lookup: { type, value } }`, type =
`email | phone | contactId | conversationId`), never in the URL, because
request URLs are logged.

**Who is "the subject".** The lookup finds seed contacts (or one
conversation). Their emails, phones and widget visitor ids find the same
person's other contact rows (one step, no fixpoint). Conversations, leads and
appointments are then those linked to any of these contacts, plus widget /
hosted threads with the same visitor id, plus leads carrying the same email
or phone. Phones match by digits, with Saudi local (`05…`) and international
(`9665…`) forms treated as one. Playground threads (visitor id = staff user
id) and empty visitor ids never expand the match. Every query is filtered by
the route's workspace id.

| Table / store                                                                   | Personal data                                     | Export                            | Erase                                                                                |
| ------------------------------------------------------------------------------- | ------------------------------------------------- | --------------------------------- | ------------------------------------------------------------------------------------ |
| `contact`                                                                       | name, email, phone, visitor id                    | yes                               | delete                                                                               |
| `conversation`                                                                  | title, AI summary, escalation reason, CSAT rating | yes                               | delete                                                                               |
| `message`                                                                       | message text, channel metadata                    | yes (cap 20 000)                  | delete (cascade)                                                                     |
| `message_attachment` + stored object                                            | file, vision summary                              | manifest + 1 h signed URL         | object deleted, then row                                                             |
| `message_feedback`                                                              | rating, comment                                   | yes                               | delete (cascade)                                                                     |
| `lead`                                                                          | name, email, phone, company, notes                | yes                               | delete (FK is SET NULL, so explicit)                                                 |
| `appointment_request`                                                           | service, time, notes                              | yes                               | delete                                                                               |
| `whatsapp_opt_out`                                                              | opt-in / opt-out keyword and time                 | yes                               | delete (cascade from contact)                                                        |
| `notification`                                                                  | lead name / phone in title or body                | yes (by deep link)                | delete (no FK, explicit)                                                             |
| `tool_invocation`                                                               | tool input / output from the chat                 | yes                               | delete (FK is SET NULL, so explicit)                                                 |
| `unresolved_inquiry`                                                            | the latest asker's question text                  | yes, when this subject asked last | delete, when this subject asked last                                                 |
| `message_source`, `whatsapp_send_job`, `conversation_label`, `chatwoot_mapping` | none of their own                                 | no                                | delete (cascade)                                                                     |
| `audit_event`                                                                   | ids and counts only                               | no                                | **kept**: legal record, append-only by trigger; the erase is recorded as a new event |
| `tax_invoice`                                                                   | buyer = the workspace, never a visitor            | no                                | **kept**: legal record, append-only by trigger                                       |

Export: one JSON document (`wasil-subject-export-v1`) read from one
repeatable-read snapshot, returned as a direct download
(`content-disposition: attachment`, `cache-control: no-store`), never
emailed. Caps: 1 000 conversations, 20 000 messages; anything cut is named in
`truncated`. Secrets are never included (the subject tables hold none).

Erase: hard delete, no anonymised remainder. Requires `confirmation` equal
to the identifier. Order: stored objects first (outside any transaction),
then all rows in ONE transaction that locks the subject's contacts and
conversations; if an attachment was added in between, the transaction rolls
back, deletes the new object and retries. Storage first because the
attachment rows are the only record of the object keys. A storage failure
erases nothing (502); a database failure leaves rows that point at
already-deleted objects, and a retry finishes the job. Erasing an
already-erased subject succeeds with zero counts.

Audit: `privacy.subject_exported` / `privacy.subject_erased`, resource type
`data_subject`, resource id = a random receipt id returned to the caller.
The diff holds the lookup type and row counts only: no email, phone, name or
contact id.

Not covered by slice 1:

- Conversations mirrored to an external Chatwoot account: delete them in
  Chatwoot.
- Earlier audit events about the subject's leads or conversations stay
  (they hold ids, not contact details).
- `unresolved_inquiry` rows where a later visitor asked the same question
  keep that visitor's wording.
- Backups: erased rows persist until the backup rotation drops them.

## 2. Workspace export and erase (account closure): _pending_

## 3. Retention sweeps: _pending_
