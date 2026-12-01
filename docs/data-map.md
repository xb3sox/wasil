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

**Who is "the subject".** The closure of "the same person" over contacts,
conversations and leads: a contact gives its email / phone / widget visitor
id, a conversation its contact, widget visitor id and handoff email, a lead its email /
phone, contact and conversation; rounds repeat until nothing new is found
(a still-growing match is refused with 422). Appointments follow the found
contacts and conversations. Phones match by digits (leading `00` dropped),
with Saudi local (`05…`) and international (`9665…`) forms treated as one.
Playground threads (visitor id = staff user id) and empty visitor ids never
expand the match. Every query is filtered by the route's workspace id.

| Table / store                                                                   | Personal data                                                                  | Export                            | Erase                                                                                |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | --------------------------------- | ------------------------------------------------------------------------------------ |
| `contact`                                                                       | name, email, phone, visitor id                                                 | yes                               | delete                                                                               |
| `conversation`                                                                  | title, AI summary, escalation reason, handoff email + unsubscribe, CSAT rating | yes                               | delete                                                                               |
| `message`                                                                       | message text, channel metadata                                                 | yes (cap 20 000)                  | delete (cascade)                                                                     |
| `message_attachment` + stored object                                            | file, vision summary                                                           | manifest + 1 h signed URL         | object deleted, then row                                                             |
| `message_feedback`                                                              | rating, comment                                                                | yes                               | delete (cascade)                                                                     |
| `lead`                                                                          | name, email, phone, company, notes                                             | yes                               | delete (FK is SET NULL, so explicit)                                                 |
| `appointment_request`                                                           | service, time, notes                                                           | yes                               | delete                                                                               |
| `whatsapp_opt_out`                                                              | opt-in / opt-out keyword and time                                              | yes                               | delete (cascade from contact)                                                        |
| `notification`                                                                  | lead name / phone in title or body                                             | yes (by deep link)                | delete (no FK, explicit)                                                             |
| `tool_invocation`                                                               | tool input / output from the chat                                              | yes                               | delete (FK is SET NULL, so explicit)                                                 |
| `unresolved_inquiry`                                                            | the latest asker's question text                                               | yes, when this subject asked last | delete, when this subject asked last                                                 |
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
to the identifier and `confirmToken` from the preview: a server-signed
token bound to the identifier and to the exact contact, conversation and
lead ids the preview returned (it also lists those ids, so a family sharing
an email shows up as two contact ids). A different scope is refused (409)
before anything is deleted. The erase then works from the confirmed record
ids only, never the identifier again: it locks them and adds only what
hangs off them by foreign key (a new thread or lead of a confirmed contact
or conversation, also one created while it ran); a new person reached only
through the shared identifier is left alone. One confirmation commits once:
a concurrent or replayed request (lost response) gets the committed erase's
receipt and counts, and a retry after a failed attempt resumes the ids that
attempt recorded. Order: stored objects first (outside any transaction),
then all rows in ONE transaction that locks the subject's contacts and
conversations; if an attachment was added in between, the transaction rolls
back, deletes the new object and retries. Storage first because the
attachment rows are the only record of the object keys. A storage failure
erases no rows (502), though files deleted before it stay deleted; a
database failure leaves rows that point at already-deleted objects, and a
retry finishes the job. Only keys under `workspaces/<workspace id>/` are
signed or deleted (a CHECK on `message_attachment` enforces that prefix).
The transaction locks conversations, then contacts; a deadlock or
serialization failure is retried (max 3, then 409). An upload whose row
cannot be stored (its conversation was erased meanwhile) deletes its object.
Erasing an already-erased subject succeeds with zero counts.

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
- `privacy.subject_erase_started`: committed before anything is deleted
  (nothing is deleted if it cannot be written); lookup type, a keyed
  (server-secret HMAC) confirmation key, and the confirmed contact,
  conversation and lead **ids** (random internal ids, kept so a failed
  attempt can be resumed; they point at nothing after the erase).
- `privacy.subject_erased`: the last statement of the erase transaction;
  counts, the confirmation key and `knowledgeSourcesToReview`.
- `privacy.subject_erase_failed` (files confirmed deleted, error code) or
  `privacy.subject_erase_replayed` (a concurrent / repeated request got the
  committed result) close a started event under the same receipt. A
  started event without an outcome marks an erase whose stored files may be
  partly gone.

Storage requirement: the attachments bucket must not keep object versions
(S3 versioning off). A key-only DELETE on a versioned bucket only adds a
delete marker and the bytes stay recoverable, so the erase checks the
DELETE answer and refuses (502, no rows touched) when storage reports a
delete marker.

Not covered by slice 1:

- Conversations mirrored to an external Chatwoot account: delete them in
  Chatwoot.
- Earlier audit events about the subject's leads or conversations stay
  (they hold ids, not contact details).
- Knowledge (Q&A) sources staff wrote from the subject's question: kept
  (workspace content). Export shows their id on the question; erase returns
  them as `knowledgeSourcesToReview` (also in the audit event) for the owner
  to edit or delete.
- `unresolved_inquiry` rows where a later visitor asked the same question
  keep that visitor's wording.
- Backups: erased rows persist until the backup rotation drops them.

## 2. Workspace export and erase (account closure): _pending_

## 3. Retention sweeps: _pending_
