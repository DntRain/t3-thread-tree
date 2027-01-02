# T3 Code Thread Tree

Explore related conversations in T3 Code, start a new thread with a reference to its source, and let agents search individual messages with an optional local MCP server.

This is an unofficial Linux desktop customization. It patches a separate copy of the app and keeps the original AppImage intact.

[Desktop installation](#install-and-verify) · [Agent tools](#local-thread-memory-on-t3-code-7111) · [Restore the original launcher](#restore)

## Supported builds and views

The installer discovers compatible Linux Nightly bundles from the structure of the thread header, Lineage, thread stores and draft flow. Tested on `0.1.19-nightly.20270102.7157` and `0.1.19-nightly.20270101.7111`. Older builds 7019 and 6965 use fixed compatibility profiles. It keeps T3's existing fork action and adds two views to ChatView.

- **Thread details → Lineage** shows an indented tree for the current fork family. The list button restores the built-in view. Immediate parent actions remain available.
- The **tree icon** in the thread header or Lineage section opens T3's right-hand sheet. Choose **This tree** for the current family or **Entire project** for every root in the current environment and project. A standalone thread opens the project view by default.
- Drag the canvas to pan, search by title and press Enter or Shift+Enter to move between matches. Click a node to open it. Use the bottom controls to locate the current thread, zoom, reset the scale or fit the graph. Export saves the full selected scope as a PNG including thread titles.

The panel reads T3's live thread shells, the current family, archived snapshots and older settled pages. It respects hidden or removed threads. Side chats and agents returned by T3 are included in the expanded panel. Hidden, inaccessible or unloaded relationships cannot be displayed. Other projects and environments stay separate. The panel can recover a lost reference from the first already loaded user message when a thread is opened. The sheet starts below the native workspace title bar. The [desktop](docs/panel.png) and [narrow window](docs/narrow.png) screenshots show sample threads and simulated window controls.

## Reference forks (7157, 7111 and 7019)

Open the tree from the source thread, choose **Reference fork**, then type the task in the new draft and send it. The draft uses the same project, environment and checkout with normal project defaults. It has its own thread ID and carries only a plain-text source ID and a short read-on-demand instruction. Drafts suggest tree and message tools first, with a fallback of three messages of 800 characters each via `t3_thread_read`. This is a prompt hint and does not restrict subsequent tool calls. Project instructions, tools and any retrieved text still use context.

After T3 accepts the first message from a standard draft, the patch records the child, parent and project IDs in environment-scoped local storage. Removing the marker before sending skips the link. A new draft with the same marker also creates a link. The compact tree uses a link icon. The full tree and PNG use dashed lines. These are local reference links without native merge actions. The relationship index can recover links independently from persisted markers even after clearing the UI cache. Missing or filtered parents are omitted.

To display the native context meter on 7111 or 7019, enable **Settings → Appearance → Thread details → Context window**. The provider must report usage. With a known window size, the meter changes tone at 80% and 90%.

## Local thread memory on T3 Code 7111

The environment MCP server `thread_memory` provides three read-only tools for the model. The tree panel search field still filters titles. Try these prompts in a fresh T3 session.

> Find the two most relevant user messages about reference forks in this project. Include the thread and message IDs.

> Follow the ancestors of this reference fork to find the last decision about the login API. Read only the relevant excerpts.

| Tool | Example arguments | Result |
| --- | --- | --- |
| `thread_tree` | `{"threadId":"SOURCE_ID","scope":"ancestors"}` | IDs, titles, relationship kinds, parent and root IDs, depth and child counts |
| `search_messages` | `{"threadId":"SOURCE_ID","scope":"tree","query":"login API","role":"user","limit":2}` | Ranked excerpts, author, time, source thread ID, message ID and character offset |
| `read_message` | `{"messageId":"MESSAGE_ID","offset":0,"maxChars":800}` | A slice of the original message with a continuation offset |

The server derives the project from T3's launcher thread or a unique workspace root when the thread environment variable is absent. It accepts no project override. A stdio worker can be shared by threads within a project, so always supply the desired thread ID for a relative query. Omitting both ID and scope searches the current project. Supplying an ID defaults to its entire tree. Other scopes include `thread`, `subtree` (including self), `ancestors` (nearest first), `children`, `siblings` and `neighbors` (self, parent and children). Pass a non-null `nextOffset` as `offset` for the next page. Maximum page sizes are 50 nodes, 15 hits, or 4,000 Unicode characters for a single message.

### Limit the size of tool results

Each tool accepts an optional `tokenBudget` between 256 and 8,192. The default is 1,200 per call. To change the server default, set `THREAD_TREE_TOKEN_BUDGET` in its MCP environment. Explicit arguments take precedence.

```json
{
  "query": "login API",
  "scope": "project",
  "limit": 10,
  "tokenBudget": 512
}
```

The budget covers the serialized JSON text returned by the tool, including IDs, titles and pagination fields. A local `o200k_base` tokenizer measures larger responses. Other model tokenizers may count differently. The surrounding MCP envelope, tool definitions, prompt and model response are outside this limit.

Search and tree results preserve their original order. If the page ends early, repeat the call with `offset` set to the returned `nextOffset`. On a stable dataset this returns the next item without skipping rows. A single oversized hit can lose its title or some snippet text. Its `messageId` and `offset` still locate the original passage for `read_message`. Message offsets count Unicode code points. Stop when `nextOffset` is null or you have enough evidence.

### Indexes and privacy

The server opens `~/.t3/userdata/statev2.sqlite` read-only and uses T3's native FTS5 trigram and CJK pair indexes. Queries take up to eight literal, whitespace-separated terms with AND semantics. Short terms without index coverage use a literal filter on eligible messages. Use project keywords, file names or error strings. This is lexical search. Only committed, indexed user and assistant messages are searchable. Archived threads can appear in tree metadata but archived bodies, tool logs, subagent and side chat messages are outside the native search index. Project scope follows the T3 database rather than client-only panel filters.

The separate private index `~/.local/share/t3-thread-tree/memory/relations.sqlite` stores IDs, kinds and change stamps. On first use and after source changes, the server reconciles project edges and reads first-message markers only for new or changed candidates. Native relationships win. A full rebuild uses `node memory-server.mjs --sync`. It does not copy the message corpus or contact a model. The UI cache and MCP index both derive links from the initial marker. The MCP server runs independently of the desktop patch. Helpers require the local 7111 database schema and Node with SQLite FTS5 and contentless delete support (tested with Node 26.15.1).

### Install or update the model tools

Run `npm ci --ignore-scripts`, `npm test`, then `python install-memory.py`. The installer creates a separate runtime with locked dependencies under the user data directory and switches the `memory-server` symlink after synchronization. Register the environment server through T3's `t3_mcp_server_update` with name `thread_memory`, the absolute path returned by `command -v node` as the command and the absolute path to `~/.local/share/t3-thread-tree/memory-server/memory-server.mjs` as its only argument. Open a new session to refresh tool discovery. To disable the model tools, remove that server using the same T3 tool with `server: null`. Restoring the desktop launcher alone does not remove the server.

## Install and verify

Install the official Linux Nightly AppImage at `~/Applications/T3-Code.AppImage` and keep its standard user menu entry `t3code.desktop`. The installer also recognizes T3's extracted Nightly launchers and previous Thread Tree installations. It requires Python 3.11+, Node.js 24+, the Electron `asar` CLI and `desktop-file-utils`. The desktop patch works without the optional MCP server.

```sh
python3 install.py
python3 install.py --status
```

Fully quit T3 Code and start **T3 Code (Nightly)** from the application menu. The tree icon appears in an open thread's header. An already running instance keeps its current code until it exits. Opening the original AppImage directly bypasses the patch.

### Updates and recovery

- Keep replacing the official AppImage at the same path. The launcher checks for changes on startup. It does not download updates. The first launch after an update can take longer while the installer builds a separate AppDir. Subsequent launches reuse the verified copy.
- The installer checks the bundle structure, runs a JavaScript syntax check, verifies that only the ChatView module changed inside the archive and runs the packaged CLI version command. These checks cannot guarantee UI compatibility with every future Nightly.
- If adaptation fails, the launcher opens the stock AppImage and caches that decision until the image or patch changes. Check `~/.local/share/t3-thread-tree/install.log` and run `python3 install.py --update` to force a retry after updating this repository or fixing dependencies. The status command reports `tree` or `stock` for the last prepared build.
- A private installer copy under `~/.local/share/t3-thread-tree/installer` keeps the launcher independent of this checkout. The hidden URL handler shares the same command. On systems with a user systemd manager, `t3-thread-tree-menu.path` watches for desktop entry changes and repairs recognized T3 launchers. Without it, rerun the installer if an updater replaces the menu entry.
- Old numbered Thread Tree shortcuts move to `launchers/retired/` under the same data directory. Unrelated desktop entries are left alone. Earlier AppDirs are retained so a running session can finish. Each build can take around 700 MB.

Run `python3 -m unittest` for installer tests using a temporary home. Run `npm ci --ignore-scripts` and `npm test` for the tree, reference and memory tests.

## Restore

Run `python3 install.py --restore` to disable the user watcher and restore the stock menu entry and matching URL handler. You can also run `python3 ~/.local/share/t3-thread-tree/installer/install.py --restore` without the checkout. Quit T3 and launch it again. The numbered shortcuts stay retired. Only remove unused `T3-Code-*` build directories after exiting any sessions that use them. The original AppImage and optional MCP memory server are independent of the menu installer.
