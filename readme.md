# Branch Library

A compact library of your character’s chat branches, based on [BitHappy’s Tapestry](https://github.com/BitHappy/Tapestry). Runs inside Lumiverse on desktop and mobile.

## v1.7.1 — original cards, simpler layout

Restored the original mobile and desktop card layout. Removed the book cover, view toggle, extra page heading, and surrounding multi-line borders. The small circular book emblem now sits beside the parent/original-chat label. Existing colours, fonts, previews, chat actions and saved preferences are preserved.

## v1.7.0 — book and single-page layouts

The book icon switches between an open-book layout with a decorative cover page and a single cards-only page. Both retain the original parent/branch cards, previews, popup reader and all chat actions. Colours and fonts follow your current theme. Your layout choice is saved in the existing account-level layout settings and survives reloads and updates. On narrow screens the cover becomes a compact heading when enabled; turning it off gives the entire page to your cards.

## v1.6.1

Card action rows have tighter spacing and smaller buttons. The down-to-bottom icon opens that card’s chat at its latest message; empty chats are opened normally.

## v1.6.0

A branch’s **Make standalone** dialog now also offers **Make this the parent chat**. The same option is available from its Move dialog. Confirming promotes that branch to replace the current parent; the old parent moves under it and all chats retain their messages. The branch’s own children stay with it, and the rest of the old tree keeps its existing structure below the old parent. Unrelated chat trees are unchanged.

The new parent is selected in the dropdown and restored after reload. The active conversation is not switched. Parent changes are applied in an order that breaks the old link before attaching the former parent, preventing a cycle. If the second update cannot be confirmed, the dialog reports the intermediate standalone state and offers Refresh rather than pretending the whole change succeeded.

## v1.5.0

The move icon beside Rename opens **Move chat**, where you choose another parent chat for this character. The chat keeps all of its messages and its nested branches move with it. The destination is selected after saving, while the active conversation stays unchanged. Moving a standalone parent beneath another parent is supported too.

Destinations exclude the current direct parent, the chat itself, and its descendants. The server-side parent chain is checked again before the metadata update. A moved chat is grouped under its chosen parent without inventing a message fork point. The grouping is restored on reload; Make standalone can detach it again.

## v1.4.0

A chat’s trash button now offers **Delete chat and all branches** when it has descendants. This opens a separate confirmation with the exact chat count, including every nested branch. Only that confirmed set is deleted, children first; other chats remain. The original **Delete chat** action still keeps child branches.

If the active chat is among the deleted chats, the most recent remaining chat for the same character opens. A failed multi-chat request stops, displays the confirmed progress, and keeps the remaining IDs available for retry rather than pretending the entire operation succeeded.

## v1.3.0

The popup’s **Select messages** icon enters selection mode. Full message text stays visible, with a checkbox on each message and a persistent selected-count toolbar below the conversation. Select individual messages or select all, then **Delete selected** and confirm. Cancel selection leaves everything unchanged.

Deletion uses Lumiverse’s native bulk-message endpoint and affects only the checked message IDs in this chat. Unselected messages, other chats and existing branches are retained. The chat is kept even when all of its messages are deleted. The popup updates in place, without navigating away. Failed requests keep the remaining selection for retry; selections above 500 messages are split into native-sized batches.

## v1.2.1

The dropdown contains only parent and standalone chats, including parents with no branches. Individual branches stay as cards inside their parent, and the All chats dropdown option is removed. Saved branch selections from v1.2.0 resolve to their owning parent.

The native drawer’s outer padding is removed only while Branch Library is mounted, so its header/content are flush with the drawer. Internal card spacing is preserved.

Deleting the active chat opens the most recently updated remaining chat for the same character. Deleting another chat leaves the active chat unchanged. There is no homepage navigation fallback.

## v1.2.0

- Click a card to read the conversation in a scrollable popup. It starts at the latest messages; Load earlier messages adds older batches. Escape, the close button, or the backdrop closes the reader.
- Swipe browsing is removed. The reader shows the chat’s current conversation only.
- Delete is beside Rename. Deletion requires confirmation and targets one verified chat; existing child branches are kept as separate parent chats.
- Make standalone detaches a branch into its own parent chat without copying or deleting its messages. Its children stay with it. An explicit marker prevents imported branches from being automatically reattached.
- The dropdown lists every chat, including individual branches and unbranched chats. All chats is the default card scope; a specific dropdown choice shows that chat and its descendants.
- Separately imported copies remain visible as distinct chats.

## v1.1.1

A branch count includes all nested descendants. Expanding it now reveals that entire subtree as cards, even when deeper levels were previously collapsed. The graph/map button is removed; navigation and expansion stay in the card interface. Latest-message excerpts remain visible on every card.

## v1.1.0

All branches, including deeply nested branches, are included by default. **All** restores the full list after collapsing or focusing. Lists render 120 cards per batch, with a clear Show more button for larger stories. Each card now shows its latest message, with the speaker, even in compact mode (two lines compact; four lines expanded).

## Library view

- Named branch cards with the parent, fork message, and message count.
- Compact cards by default, with a two-line latest-message excerpt. Turn off Compact cards for four lines.
- See all branches by default, or collapse individual branches when needed. Separate branches remember their own open/closed state.
- At most 120 visible cards are initially rendered. Show more loads the next batch, keeping large libraries responsive.
- Current chat reveals its parent path and opens its preview. Focus current path hides unrelated branches.
- Collapse all shows just the parent chats in the selected scope.
- Chat picker for parent and standalone chats, including unbranched conversations. Branches appear as cards inside their parent.
- Account settings store expansion, compact mode, focus, story choice, under a stable version-independent key. Save failures are displayed.

## Reading and actions

Select any card to open its scrollable conversation popup, without switching the active chat. Full text loads in batches when needed; message content is displayed as inert plain text.

- Load earlier messages to read longer conversations.
- The arrow on a message opens its actions: copy, go to message, or branch from that message after confirmation.
- Previous/next and a message-number field are available in the message actions view.
- Select messages adds checkboxes without hiding any message text; its footer supports select all, confirmed deletion, and cancellation.
- Rename, Make standalone, and Delete live on each card. Standalone and Delete require confirmation and display server errors without pretending the operation succeeded.
- Expand the library into a larger window. Press Escape or its expand button again to return.
- Popups do not reopen automatically after an extension reload.

The interface stays in card view. Branch counts expand cards; there is no map/graph button.

## Installation

In Lumiverse’s extension manager, install `https://github.com/clovergirl99/privateusetapestry` and enable **Branch Library**. It has its own extension identifier, `tapestry_branch_library`; its tab is **Branches**. Chats and branches are read from your existing Lumiverse account. Chat data does not need migrating from Tapestry.

Permissions: `chats` and `chat_mutation`, inherited from Tapestry. All runtime requests stay within your Lumiverse instance. Only layout preferences are saved by browsing; selecting a card, reading messages, or expanding a branch does not create or modify chats.

## Themes

The library uses Lumiverse’s theme variables and Angel.OS’s existing palette when present. Its own classes use a `bl-` prefix. The reader uses a native dialog with its own scroll area and keyboard focus. It closes on character changes and is removed on extension teardown.

## Development and checks

- `bun run build` builds frontend and backend; no package installation is needed to compile the type-only dependency.
- `bun test ./tests`: tree traversal, independent expansion, current-path filtering, 2,001-node and 10,001-level stress cases, malformed data, persistence and read-back verification.
- `NODE_PATH=<directory containing playwright-core> node tests/browser.cjs`: disposable local Lumiverse fixture at mobile/desktop widths, optionally with `THEME_CSS=<theme file>`.
- Browser checks cover batch loading, saved layout after teardown, popup reading, full-message reads, absence of swipe controls, copy, confirmed branch creation, rename, verified delete and standalone actions, all-chat dropdown choices, full-subtree card expansion, fullscreen, character changes, overflow, and listener cleanup.

The checks use local fixtures; they do not access or modify a live account’s chats. No live Android-device test is claimed.

## Attribution

Based on Tapestry commit `6a8cc7d5dc7c3bc648d78ca149f35807ea98a720`, by BitHappy, under the MIT license. Original backend reconstruction is preserved, with explicit standalone exclusions and all stored chats retained; the legacy map code is retained internally without an exposed map button. See [LICENSE](LICENSE) and [UPSTREAM_README.md](UPSTREAM_README.md).

Independent adaptation for clovergirl99; not affiliated with BitHappy or Lumiverse.
