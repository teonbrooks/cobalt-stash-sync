import {
	App,
	FileSystemAdapter,
	Notice,
	Plugin,
	PluginSettingTab,
	SettingDefinitionItem,
} from "obsidian";
import * as childProcess from "child_process";
import * as pathModule from "path";

/** Explicit shapes for exactly the Node APIs this plugin calls, so a type
 * checker that can't resolve `@types/node` (and so falls back to typing the
 * whole module `any`) still sees these as fully typed rather than letting
 * every downstream call and member access read as unsafe. */
interface ExecFileError {
	message: string;
}
const typedChildProcess = childProcess as {
	execFile: (
		command: string,
		args: readonly string[],
		options: { maxBuffer: number },
		callback: (error: ExecFileError | null, stdout: string, stderr: string) => void,
	) => void;
};
const execFile = typedChildProcess.execFile;
const path = pathModule as { join(...segments: string[]): string };

interface StashSyncSettings {
	deviceHost: string;
	koboPath: string;
	clippingsFolder: string;
	pollMinutes: number;
}

const DEFAULT_SETTINGS: StashSyncSettings = {
	deviceHost: "",
	koboPath: "kobo",
	clippingsFolder: "Clippings",
	pollMinutes: 20,
};

function run(command: string, args: string[]): Promise<string> {
	return new Promise((resolve, reject) => {
		execFile(
			command,
			args,
			{ maxBuffer: 64 * 1024 * 1024 },
			(error, stdout, stderr) => {
				if (error) {
					reject(new Error(stderr.trim() || stdout.trim() || error.message));
				} else {
					resolve(stdout);
				}
			},
		);
	});
}

export default class StashSyncPlugin extends Plugin {
	settings: StashSyncSettings = DEFAULT_SETTINGS;
	private pollHandle: number | null = null;

	async onload() {
		await this.loadSettings();

		this.addRibbonIcon("book-open-check", "Sync Stash with Kobo", async () => {
			await this.syncNow(true);
		});

		this.addCommand({
			id: "sync-with-kobo",
			name: "Sync with Kobo now",
			callback: async () => {
				await this.syncNow(true);
			},
		});

		this.addSettingTab(new StashSyncSettingTab(this.app, this));

		this.armPolling();
		// Give Obsidian a moment to finish indexing the vault before the
		// first background sync reads it.
		this.registerInterval(
			window.setTimeout(() => {
				if (this.settings.pollMinutes > 0) {
					void this.syncNow(false);
				}
			}, 15_000),
		);
	}

	onunload() {
		this.disarmPolling();
	}

	async loadSettings() {
		const saved = (await this.loadData()) as Partial<StashSyncSettings> | null;
		this.settings = Object.assign({}, DEFAULT_SETTINGS, saved ?? {});
	}

	async saveSettings() {
		await this.saveData(this.settings);
		this.armPolling();
	}

	armPolling() {
		this.disarmPolling();
		const minutes = this.settings.pollMinutes;
		if (!Number.isFinite(minutes) || minutes <= 0) {
			return;
		}
		this.pollHandle = window.setInterval(() => {
			void this.syncNow(false);
		}, minutes * 60_000);
		this.registerInterval(this.pollHandle);
	}

	disarmPolling() {
		if (this.pollHandle !== null) {
			window.clearInterval(this.pollHandle);
			this.pollHandle = null;
		}
	}

	/** `announce` controls whether a quiet failure (the reader asleep,
	 * nothing to sync) surfaces a Notice — on for a manual "sync now", off
	 * for the background poll, which should not nag every tick just because
	 * the Kobo is asleep. */
	private async syncNow(announce: boolean) {
		// Stays up until the sync ends: a large folder takes a while.
		const progress = announce ? new Notice("Syncing with Kobo…", 0) : null;
		try {
			const message = await this.sync();
			if (announce) {
				new Notice(`Sync: ${message}`);
			}
		} catch (error) {
			if (announce) {
				const message = error instanceof Error ? error.message : String(error);
				new Notice(`Sync failed: ${message}`);
			}
		} finally {
			progress?.hide();
		}
	}

	private basePath(): string {
		const adapter = this.app.vault.adapter;
		if (!(adapter instanceof FileSystemAdapter)) {
			throw new Error("this vault is not on the local filesystem");
		}
		return adapter.getBasePath();
	}

	/** `kobo stash sync` merges what was marked read or tagged on the reader
	 * into the notes, then mirrors the folder back to the device. */
	private async sync(): Promise<string> {
		const device = this.settings.deviceHost.trim();
		const dir = path.join(this.basePath(), this.settings.clippingsFolder);
		const output = await run(this.settings.koboPath, [
			"stash",
			"sync",
			dir,
			// Without an address, kobo uses the reader saved by `kobo setup`.
			...(device ? ["--device", device] : []),
		]);
		return output.trim() || "synced";
	}
}

class StashSyncSettingTab extends PluginSettingTab {
	plugin: StashSyncPlugin;

	constructor(app: App, plugin: StashSyncPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		return [
			{
				name: "Kobo address",
				desc: "Optional. Leave blank to use the reader saved by kobo setup, or enter its IP address on your Wi-Fi.",
				control: {
					type: "text",
					key: "deviceHost",
					placeholder: "192.168.1.173",
				},
			},
			{
				name: "Kobo CLI path",
				desc: "Path to the built `kobo` binary from the Cobalt repository.",
				control: {
					type: "text",
					key: "koboPath",
					placeholder: "/Users/you/codespace/Cobalt/target/release/kobo",
				},
			},
			{
				name: "Clippings folder",
				desc: "The Web Clipper folder in this vault, relative to the vault root.",
				control: {
					type: "text",
					key: "clippingsFolder",
					placeholder: "Clippings",
				},
			},
			{
				name: "Sync interval (minutes)",
				desc: "How often to sync automatically while Obsidian is open. Set to 0 to disable automatic syncing.",
				control: {
					type: "number",
					key: "pollMinutes",
					placeholder: "20",
					min: 0,
				},
			},
		];
	}

	getControlValue(key: string): unknown {
		return settingsRecord(this.plugin.settings)[key];
	}

	async setControlValue(key: string, value: unknown): Promise<void> {
		if (key === "clippingsFolder" && value === "") {
			value = DEFAULT_SETTINGS.clippingsFolder;
		}
		if (key === "pollMinutes" && typeof value !== "number") {
			value = 0;
		}
		settingsRecord(this.plugin.settings)[key] = value;
		await this.plugin.saveSettings();
	}

}

function settingsRecord(settings: StashSyncSettings): Record<string, unknown> {
	return settings as unknown as Record<string, unknown>;
}
