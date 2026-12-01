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

**Who is "the subject".** The records the owner picks, never inferred:

- A lookup by `contactId` or `conversationId` is exactly that record by
  default. A conversation's contact is offered as a candidate; picking it
  adds that contact and what it owns (the visitor's other threads).
- A lookup by `email` or `phone` returns **candidates** in the preview: the
  contacts and leads holding it, the conversations whose handoff email it
  is, and the conversations and contacts of matching leads. Export and erase need an
  explicit `select` among them (400 otherwise); a pick outside them is
  refused. Two people sharing a phone or a mailbox therefore stay separate.
- From the picked records only foreign keys pointing **at** them are
  followed: a picked contact's conversations, leads and appointments on a
  picked contact or conversation, and every row hanging off those
  conversations. Never an identifier, never upward (a lead's conversation, a
  conversation's contact).

Phones match by digits (leading `00` dropped, Arabic-Indic digits mapped),
with Saudi local (`05…`) and international (`9665…`) forms treated as one.
Every query is filtered by the route's workspace id.

| Table / store                                                                   | Personal data                                                                  | Export                            | Erase                                                                                |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | --------------------------------- | ------------------------------------------------------------------------------------ |
| `contact`                                                                       | name, email, phone, visitor id                                                 | yes                               | delete                                                                               |
| `conversation`                                                                  | title, AI summary, escalation reason, handoff email + unsubscribe, CSAT rating | yes                               | delete                                                                               |
| `message`                                                                       | message text, channel metadata                                                 | yes (cap 20 000)                  | delete (cascade)                                                                     |
| `message_attachment` + stored object                                            | file, vision summary                                                           | manifest + 1 h signed URL         | row, then object (queued in `storage_deletion`)                                      |
| `message_feedback`                                                              | rating, comment                                                                | yes                               | delete (cascade)                                                                     |
| `lead`                                                                          | name, email, phone, company, notes                                             | yes                               | delete (FK is SET NULL, so explicit)                                                 |
| `appointment_request`                                                           | service, time, notes                                                           | yes                               | delete                                                                               |
| `whatsapp_opt_out`                                                              | opt-in / opt-out keyword and time                                              | yes                               | delete (cascade from contact)                                                        |
| `notification`                                                                  | lead name / phone in title or body                                             | yes (by deep link)                | delete (no FK, explicit)                                                             |
| `tool_invocation`                                                               | tool input / output from the chat                                              | yes                               | delete (FK is SET NULL, so explicit)                                                 |
| `unresolved_inquiry`                                                            | the latest asker's question text                                               | yes, when this subject asked last | their occurrences removed (item deleted if nobody else asked)                        |
| `message_source`, `whatsapp_send_job`, `conversation_label`, `chatwoot_mapping` | none of their own                                                              | no                                | delete (cascade)                                                                     |
| `audit_event`                                                                   | ids and counts only                                                            | no                                | **kept**: legal record, append-only by trigger; the erase is recorded as a new event |
| `tax_invoice`                                                                   | buyer = the workspace, never a visitor                                         | no                                | **kept**: legal record, append-only by trigger                                       |

Export: one JSON document (`wasil-subject-export-v1`) per page, each page
read from one repeatable-read snapshot, returned as a direct download
(`content-disposition: attachment`, `cache-control: no-store`), never
emailed. Every section is sized in the database before it is loaded; a page
stops at 25 MB (and 20 000 messages / 5 000 rows per other section). What
did not fit comes on the next page: the response's `next` is sent back as
`continueFrom`, and the export is complete exactly when `next` is null.
`next` is an opaque HMAC-signed token bound to the subject's records (scope
ids plus a count / content hash of every section): any row added, removed
or edited between pages refuses the continuation (409) and the export starts again;
an edited token is refused (400). A single record larger than 25 MB goes out alone
on its own page. Each page is audited. If an attachment link cannot be
signed the export fails (502). Secrets are never included (the subject
tables hold none).

Erase: hard delete, no anonymised remainder. Requires `confirmation` equal
to the identifier, the same `select` as the preview, and the preview's
`confirmToken`: server-signed, bound to the user who previewed, the
identifier, the exact picked records and the records they own as
previewed, unique per preview, valid 15 minutes. A different pick, or a
thread / lead / appointment added to the picked records since the preview,
is refused (409) before anything is deleted; an expired or foreign token is
refused (400).

Order: database first, files second, nothing irreversible before the
commit. ONE transaction locks the picked conversations, then contacts (and
threads of those contacts), collects
their attachment keys after the locks (a racing upload is either included
or fails its FK check and removes its own object), queues the keys in
`storage_deletion`, deletes the rows and records the audit event. After
commit the queued objects are deleted; whatever storage refuses stays
queued and the worker retries it with backoff (the erase answer reports
`filesPending`). A failure before the commit changes nothing. Uploads use
the same queue: the key is queued (due in an hour) before the PUT and
dequeued in the transaction that stores the attachment row, so an upload
that dies half-way never leaves an object nothing names; an upload that
stalls until the worker claimed its key stores nothing (409, send again).
Before reading the matches the erase locks the looked-up / picked records,
so an identifier edited concurrently is either seen (and the pick refused)
or waits for the erase. Only keys
under `workspaces/<workspace id>/` are signed or deleted (a CHECK on
`message_attachment` enforces that prefix). A deadlock or serialization
failure is retried (max 3, then 409). One confirmation commits once: a
concurrent or repeated request (lost response) gets the committed result
while the token is valid. Erasing records already gone succeeds with zero
counts.

Tenant isolation is enforced by the schema, not only by query filters:
every reference from a workspace-scoped row into a conversation or contact
is a composite `(id, workspace_id)` foreign key, and every message reference
from a row that has a conversation is a composite `(message_id,
conversation_id)` one (migrations 0045 and 0046; a WhatsApp send job
carries its message's conversation for that). Deleting one workspace's rows can
therefore never cascade into, or clear a link on, another workspace's rows.

Audit: resource type `data_subject`, resource id = a random receipt id
returned to the caller. No event holds an email, phone, name, request IP or
user agent.

- `privacy.subject_exported`: one per page; lookup type, counts, rows sent
  per section, whether it continued a cursor and whether it completed.
- `privacy.subject_erased`: the last statement of the erase transaction;
  lookup type, counts, files queued, a keyed (server-secret HMAC)
  confirmation key and `knowledgeSourcesToReview`.

Storage requirement: the attachments bucket must not keep object versions
(S3 versioning off). A key-only DELETE on a versioned bucket only adds a
delete marker and the bytes stay recoverable; such a delete is treated as a
failure, so the object stays queued in `storage_deletion` (with the error)
until versioning is off. The rows are already gone at that point.

Not covered by slice 1:

- Conversations mirrored to an external Chatwoot account: delete them in
  Chatwoot.
- Earlier audit events about the subject's leads or conversations stay
  (they hold ids, not contact details).
- Knowledge (Q&A) sources staff wrote from the subject's question: kept
  (workspace content). Export shows their id on the question; erase returns
  them as `knowledgeSourcesToReview` (also in the audit event) for the owner
  to edit or delete.
- An unresolved question is an aggregate keyed by the normalized question
  that records only its latest asker. Where this person's thread is that
  latest asker: with no other visitor ever asking it the item is deleted;
  otherwise one occurrence comes off the count and the sample / link move
  to the latest other asker's message (the normalized key is then other
  visitors' identical text). Their earlier occurrences are not recorded
  anywhere and stay counted.
- An appointment notice email the worker had already started sending when
  the erase committed can still go out (a window of seconds; the queued
  message itself is erased).
- Application logs: chat tracing may log visitor text with conversation ids
  (pre-existing); they age out with log retention.
- Deleting an agent cascades its attachment rows without queuing their
  objects (pre-existing; follow-up).
- Backups: erased rows persist until the backup rotation drops them.

## 2. Workspace export and erase (account closure): _pending_

## 3. Retention sweeps: _pending_
