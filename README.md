# Cobalt Stash Sync

An Obsidian plugin that pushes your [Obsidian Web Clipper](https://obsidian.md/clipper) notes to the **Stash** app on a Kobo e-reader running [Cobalt](https://github.com/BandarLabs/Cobalt), and merges read/tag changes back into each note's frontmatter.

Read your clipping backlog on a Kobo, mark articles read and tag them from the device, and have that flow back into the exact notes in your vault — nothing to copy by hand, nothing to reconcile manually.

## Requirements

- A Kobo e-reader running [Cobalt](https://github.com/BandarLabs/Cobalt), with the **Stash** app installed on it.
- A Kobo set up once over USB with `kobo setup`.
- A version of the `kobo` command-line tool that has `kobo stash sync`, built or installed on the same computer that runs Obsidian (see [Cobalt's install instructions](https://github.com/BandarLabs/Cobalt/blob/main/docs/INSTALL.md)).
- Obsidian on desktop. This plugin shells out to `kobo`, so it cannot run on Obsidian mobile.
- Notes clipped with Obsidian Web Clipper. The `read` and `tags` frontmatter fields are added if a note doesn't have them.

> **Note:** this plugin needs `kobo stash sync`, which arrives with Cobalt 0.3.83 and Stash 0.1.1 on both the reader and the computer. These may still be in beta. Until your `kobo` has the command, syncing fails. Before the first real sync, preview the changes from a terminal, which writes nothing:
>
> ```sh
> kobo stash sync /path/to/vault/Clippings --dry-run
> ```

## Installing

This plugin isn't in Obsidian's official Community Plugins directory (yet), so install it with [BRAT](https://github.com/TfTHacker/obsidian42-brat):

1. Install **BRAT** from Community Plugins if you don't already have it.
2. Open BRAT's settings, or run the command palette action **BRAT: Add a beta plugin for testing**.
3. Paste this repository's URL: `https://github.com/teonbrooks/cobalt-stash-sync`.
4. Enable **Stash Sync** under Community Plugins once BRAT finishes installing it.

BRAT will also keep it updated as new releases are published here.

## Choosing your Kobo

By default the plugin uses the reader that `kobo setup` saved, so there is nothing to enter. To target a different reader, give its address on your Wi-Fi network. The easiest way to find it is to let Cobalt look for you:

```sh
kobo devices
```

This scans your computer's own network for readers running Cobalt and prints their address, e.g.:

```
192.168.1.173  N873 · firmware 4.38.23697 · Cobalt 0.3.15
```

If nothing turns up, make sure the Kobo is awake and connected to the same Wi-Fi network as your computer — the radio goes down whenever the reader sleeps, so a reader that's been idle for a few minutes won't answer until you wake it. The address can also change the next time the reader reconnects (it's assigned by your router's DHCP), so re-run `kobo devices` if sync suddenly stops working.

You can also find it by hand: on the Kobo, go to **Settings → Wi-Fi**, tap the network you're connected to, and its IP address is shown there.

## Setup

Once installed, open **Settings → Stash Sync** in Obsidian. The defaults work if `kobo setup` has saved your reader and Obsidian can find `kobo`:

| Setting | What it is |
|---|---|
| **Kobo address** | Optional. Leave blank to use the reader saved by `kobo setup`, or enter an IP address from `kobo devices`, e.g. `192.168.1.173`. |
| **kobo CLI path** | Path to the `kobo` binary. Apps opened from the macOS Dock don't see your shell's `PATH`, so you will likely need the full path, which `which kobo` prints in a terminal. |
| **Clippings folder** | The folder in this vault where Web Clipper saves notes, relative to the vault root. Defaults to `Clippings`. |
| **Sync interval (minutes)** | How often to sync automatically while Obsidian is open. Set to `0` to turn off automatic syncing and sync only on demand. |

## Using it

- **Sync now** — the open-book check icon in the left ribbon, or the command palette's **Sync with Kobo now**. Merges whatever was marked read or tagged on the device into your notes, then updates the notes on the device.
- **Automatic sync** — runs on the interval you set, plus once when Obsidian starts. Neither happens when the interval is `0`. It fails silently on a quiet tick (the reader asleep or unreachable is normal, not an error); a manual sync reports what went wrong if something's actually broken.

A manual sync shows a "Syncing" notice while it runs, then reports what was updated and sent.

## How it works

Each sync runs `kobo stash sync` on your Web Clipper folder:

1. It reads the changes queued by the Stash app.
2. It writes `read` and added `tags` into the frontmatter of notes that haven't changed since the last sync. It never removes tags.
3. It sends the folder to the device. Only new and changed note bodies are transferred, and notes over 1 MiB are skipped.

The device is made to match the folder, including read notes. A note you delete from the folder is removed from the reader on the next sync. Nothing on your computer is deleted.

A change is skipped if its note was edited on your computer after you sent it, or if its frontmatter is too complex to edit safely. It stays queued and is reported again on each sync until you make the same change in the note by hand, or undo it on the reader. Automatic syncs don't show this, so run **Sync with Kobo now** now and then.

## System access

This plugin needs more than the ordinary vault API to do its job, so here's exactly what it touches and why:

- **Shell execution.** It runs the `kobo` command-line tool (from [Cobalt](https://github.com/BandarLabs/Cobalt)) as a subprocess — the "Kobo CLI path" setting controls which binary that is. `kobo` is what actually opens an SSH connection to your reader; this plugin never talks to the device itself.
- **Network use.** All of that traffic stays on your local Wi-Fi network — nothing on the wider internet, no third-party service, no account. It reaches only your reader: the one saved by `kobo setup`, or the address you set in **Settings → Stash Sync**.
- **File changes outside the vault API.** `kobo` edits the frontmatter of notes in your Web Clipper folder directly on disk, and Obsidian picks the changes up.

No data leaves your own network, and nothing here is used for anything other than the sync described above.

## Troubleshooting

- **"No reader is saved"** — run `kobo setup` with the reader plugged in, or fill in **Kobo address** from `kobo devices`.
- **A sync fails with a `kobo` error** — check the "kobo CLI path" setting points at a real, executable `kobo` binary, and that `kobo doctor --device <address>` succeeds from a terminal on the same computer.
- **A sync silently does nothing** — the reader is very likely asleep. Wake it and try again, or use `kobo session --device <address> --wifi-always-on on --keep-awake on` while you work if you want it to stay reachable.

## License

MIT
