# Branch Library

A compact library of your character’s chat branches, based on [BitHappy’s Tapestry](https://github.com/BitHappy/Tapestry). Runs inside Lumiverse on desktop and mobile.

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
- Collapse all returns to the original chat and its direct branches.
- Story picker for separate original chats.
- Account settings store expansion, compact mode, focus, story choice, and preview visibility under a stable version-independent key. Save failures are displayed.

## Reading and actions

Select a branch to open its message reader. The reader sits beside the cards in wide panels and below them in narrow panels. Close it to recover the space.

- Previous/next message and a message-number field.
- Full text is fetched when needed; messages remain plain text for safe reading.
- Preview alternate swipes without changing the original chat’s selection.
- Copy the complete selected message or swipe.
- Go to the selected message, including messages in other chats.
- Create a branch from the selected message/swipe after an explicit confirmation. The selected swipe applies to the new branch only.
- Rename any branch from its card’s pencil button.
- Greetings list, including the original extension’s greeting actions.
- Expand the library into a larger window. Press Escape or its expand button again to return.

The interface stays in card view. Branch counts expand cards; there is no map/graph button.

## Installation

In Lumiverse’s extension manager, install `https://github.com/clovergirl99/privateusetapestry` and enable **Branch Library**. It has its own extension identifier, `tapestry_branch_library`; its tab is **Branches**. Chats and branches are read from your existing Lumiverse account. Chat data does not need migrating from Tapestry.

Permissions: `chats` and `chat_mutation`, inherited from Tapestry. All runtime requests stay within your Lumiverse instance. Only layout preferences are saved by browsing; selecting a card, reading a swipe, or expanding a branch does not create or modify chats.

## Themes

The library uses Lumiverse’s theme variables and Angel.OS’s existing palette when present. Its own classes use a `bl-` prefix. Narrow layouts keep previews in normal panel layout instead of floating above the composer or other tabs.

## Development and checks

- `bun run build` builds frontend and backend; no package installation is needed to compile the type-only dependency.
- `bun test tests/library.test.ts`: tree traversal, independent expansion, current-path filtering, 2,001-node and 10,001-level stress cases, malformed data, persistence and read-back verification.
- `NODE_PATH=<directory containing playwright-core> node tests/browser.cjs`: disposable local Lumiverse fixture at mobile/desktop widths, optionally with `THEME_CSS=<theme file>`.
- Browser checks cover batch loading, saved layout after teardown, full-message reads, swipes, copy, confirmed branch creation, rename, full-subtree card expansion, fullscreen, character changes, overflow, and listener cleanup.

The checks use local fixtures; they do not access or modify a live account’s chats. No live Android-device test is claimed.

## Attribution

Based on Tapestry commit `6a8cc7d5dc7c3bc648d78ca149f35807ea98a720`, by BitHappy, under the MIT license. Original backend reconstruction is preserved; the legacy map code is retained internally without an exposed map button. See [LICENSE](LICENSE) and [UPSTREAM_README.md](UPSTREAM_README.md).

Independent adaptation for clovergirl99; not affiliated with BitHappy or Lumiverse.
