# Session recycle bin

Deletes a conversation from a workspace into a recycle bin, and keeps it recoverable there.

- **Delete**: hover a session row in the sidebar and click the trash button, or pick **Move to recycle bin** in the row's `...` menu. The conversation leaves the workspace list.
- **Recycle bin**: click the recycle-bin button above **Settings** in the sidebar foot. It lists the deleted conversations.
- **Restore** puts a conversation back in its saved place.
- **Delete permanently** (per item, or **Empty recycle bin**) erases the stored session log, including its subagent transcripts. This cannot be undone.

## Where the data lives

The recycle bin is the Workspace registry's durable archive set, so the built-in **Archive** action and this plugin share one hidden set: sessions archived natively appear here too. Nothing is copied or cached by the plugin; the browser half reads the list over a plugin-owned route served by the Host half.

Permanent deletion removes the session log files from the session-storage directory, including every stored generation of that session. It works for a conversation that is still loaded in the running app: the JSONL store opens the log per append batch, so an idle session holds no file handle. The deleted conversation keeps showing its loaded content until the app restarts or the page reloads, and anything typed into it afterwards is not saved again. If the operating system reports the log as locked, nothing is deleted and the dialog says so — restart DeepSeek Harness and retry.

## Platforms

Windows, macOS, and Linux. The Host half uses only Node's `fs` and `path` plus DSH services; it takes the log directory from `sessionPersistence.stat()` instead of assuming a location, so it erases files under the platform's own `~/.dsh/sessions` tree and never depends on a path separator or a Windows-only API. The browser half is plain React in the same page.

Deletion semantics are the same everywhere, with one platform difference: on macOS and Linux an open log can be unlinked while its Session is still loaded, so no lock is ever reported there and later writes to that Session go to the removed file and are discarded; on Windows a real sharing violation is reported instead of guessed at.

The package has no build step, native module, or install script, but installation is per machine: copy this directory to the Mac and add it with **Settings → Plugins → Add plugin**, keeping the folder where it will stay, because the profile links it rather than copying it.

## Turning it off

Disabling the bundle removes the buttons and the panel. Previously deleted conversations stay archived and can be restored with the built-in Archive menu, or by re-enabling this plugin.
