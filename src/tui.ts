import type { Plugin } from "@opencode/plugin/tui";
import { watch } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  ExportRenamer,
  moveWithOverwrite,
  PLUGIN_ID,
  readConfig,
} from "./plugin.ts";

const RenameExportTuiPlugin: Plugin.Definition = {
  id: PLUGIN_ID,
  setup(ctx) {
    const config = readConfig(ctx.options);
    const directory = process.cwd();
    const renamer = new ExportRenamer({
      directory,
      projectName: path.basename(ctx.location?.directory ?? directory),
      format: config.format,
      now: () => new Date(),
      readFile: (file) => readFile(file, "utf8"),
      async getSession(sessionID) {
        return (
          ctx.data.session.get(sessionID) ??
          (await ctx.client.session.get({ sessionID }))
        );
      },
      move: moveWithOverwrite,
      report(result) {
        // OpenCode's "Session exported" dialog still points at the pre-rename
        // path. Closing it lets /export run its own dialog.clear(), which
        // would otherwise close this plugin's dialog, so ours is deferred
        // until after that.
        ctx.ui.dialog.clear();
        setTimeout(() => {
          const dialog =
            result.type === "renamed"
              ? ctx.ui.dialog.alert({
                  title: "Session exported",
                  message: `Saved to ${result.path}`,
                })
              : ctx.ui.dialog.alert({
                  title: "Failed to rename session export",
                  message: `${result.error}. The export was left at ${result.path}.`,
                });
          dialog.catch(() => {});
        }, 0);
      },
    });

    const watcher = watch(
      directory,
      { encoding: "utf8", persistent: false },
      (_, filename) => {
        if (filename) {
          void renamer.handle(filename);
        }
      },
    );
    watcher.on("error", (error) => {
      ctx.ui.toast.show({
        message: `Session export renaming stopped: ${error.message}`,
        variant: "error",
      });
    });

    return () => {
      watcher.close();
    };
  },
};

export default RenameExportTuiPlugin;
