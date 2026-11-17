# Task 2-b — Contacts directory view (Chatbase parity) — work record

## Files created/changed

1. **CREATED `src/components/app/contacts/contacts-view.tsx`** — full Contacts directory view modeled on `leads/leads-view.tsx`:
   - `useInfiniteQuery` on `api.contacts.list({ q, offset })`, key `["contacts", { q: dq }]`, row-count cursor `getNextPageParam` (sum of `page.contacts.length` when `hasMore`), `placeholderData: keepPreviousData`, dedup flatten by id.
   - Debounced search (`useDebounced(q, 300)`), `min-h-11 sm:min-h-9` Input with `ps-9` + Search icon (`start-2.5`).
   - 3 StatCards computed from the loaded page: total (`contacts.statTotal`, Users, tone primary), with leads (`contacts.statWithLeads`, UserPlus, `leadCount > 0`), total chats (`contacts.statChats`, MessagesSquare, sum of `conversationCount`); values via `fmtNumber`.
   - `<SectionCard contentClassName="p-0">` + `scroll-slim overflow-x-auto` + shadcn Table. Columns: Contact (Avatar-initial + name / `contacts.noName` muted + phone-or-email `dir="ltr"`), Channel (Badge; reuses `inbox.channelWidget/channelWhatsapp/channelPlayground` keys, `WHATSAPP_SIM`→WhatsApp, null→`contacts.visitor` secondary Badge, unknown→raw value), Chats, Leads (tabular-nums), Last activity (`fmtRelative(lastConversationAt)`, hidden <md), Added (`fmtRelative(createdAt)`, hidden <md). Row click + inner a11y button open the details Sheet.
   - Details Sheet: side = `dir === "rtl" ? "left" : "right"`, `sm:max-w-sm`; info block (name, phone/email `dir="ltr"`, visitorId mono `dir="ltr"`, created via `fmtDateTime`); conversations list (title, `StatusBadge`, ChannelBadge, agentName, `fmtRelative(lastMessageAt)`, `contacts.openInInbox` button) and leads list (name, StatusBadge, interest); empty sub-lists → `contacts.noConversations`/`contacts.noLeads`; detail fetch via `useQuery(["contacts","detail",id])` → `api.contacts.get(id)` with LoadingBlock / error+retry states.
   - Load-more ghost button (`contacts.loadMore`) gated on `hasNextPage`; EmptyState `contacts.empty/emptyDesc` (no query) vs `contacts.noResults` (query); error EmptyState with retry.
2. **EDITED `src/lib/store.ts`** — added `"contacts"` to the `View` union (after `"leads"`) and to the `VIEWS` array (same position).
3. **EDITED `src/components/app/app-shell.tsx`** — added `BookUser` to the lucide import, `import { ContactsView } from "./contacts/contacts-view"` after LeadsView, NAV entry after leads: `{ view: "contacts", icon: BookUser, labelKey: "nav.contacts", minRole: "SUPPORT_AGENT", group: "business" }`, render case `{view === "contacts" && <ContactsView />}` after the leads case.
4. **EDITED `src/components/app/overview/overview-view.tsx`** (fix for an issue my store.ts edit introduced) — added `contacts: "SUPPORT_AGENT"` to the exhaustive `VIEW_MIN_ROLE: Record<View, …>` map (mirrors the NAV minRole; overview CTAs must not route lesser roles into 403 views).

## Exact navigate call used for contacts.openInInbox

```ts
navigate("inbox", { conversationId: conv.id });
```
(via local `openConversation(conversationId)` helper → `useApp().navigate` → `viewToQuery` produces `?view=inbox&conv=…`; identical to leads-view's `openConversation` deep-link convention.)

## Design-system compliance

- Logical properties only (`ps-`, `start-`, `text-start`); no `pl-/pr-/ml-/mr-/text-left/text-right/left-/right-` anywhere in new code.
- All strings via `t()` from `useI18n()` — no hardcoded Arabic/English; all `contacts.*` keys verified present in `src/lib/i18n/dicts/chatfix.ts`; channel labels reuse `inbox.*` keys (Task 2-b owns no channel copy).
- `size="sm"` buttons, `size-4` icons, `rounded-xl` cards, `gap-3`/`gap-4` spacing; ≥44px touch targets (min-h-11 on search/load-more/sheet buttons on mobile, avatar+padding rows).
- Numbers via `fmtNumber`/`fmtRelative`/`fmtDateTime` from `@/lib/format`; tabular-nums on all numeric/date cells.

## Verification

- `bun run lint` → **0 errors** (1 pre-existing warning in `src/app/layout.tsx` re: custom fonts — not touched by this task).
- `bunx tsc --noEmit` → **0 errors attributable to my files**. Remaining 3 errors are pre-existing in files outside this task's scope:
  - `src/app/api/conversations/[id]/rate/route.ts(33,45)` — accesses `conv.id` while the query `select`s only `{ orgId: true }` (forbidden file: src/app/api/**).
  - `src/app/chat/[publicId]/chat-client.tsx(688)` — `m.serverId` (`string | undefined`) passed where `string` expected (public chat page, untouched).
- Dev server NOT started (per instructions).
