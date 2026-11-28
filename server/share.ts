import { spawn } from "node:child_process";
import { stat } from "node:fs/promises";

/**
 * Fixed macOS JXA script using built-in AppKit NSSharingServicePicker.
 * File paths are passed strictly as argv arguments, never interpolated into script source.
 */
const JXA_SHARE_PICKER_SCRIPT = `
ObjC.import("AppKit");
ObjC.import("Foundation");
ObjC.import("stdlib");

function writeStdout(str) {
  var data = $(str).dataUsingEncoding($.NSUTF8StringEncoding);
  $.NSFileHandle.fileHandleWithStandardOutput.writeData(data);
}

function writeStderr(str) {
  var data = $(str).dataUsingEncoding($.NSUTF8StringEncoding);
  $.NSFileHandle.fileHandleWithStandardError.writeData(data);
}

function run(argv) {
  if (argv.length < 1) {
    writeStderr("Usage: share <file1> [file2 ...]\\n");
    $.exit(1);
  }
  var fm = $.NSFileManager.defaultManager;
  var items = $.NSMutableArray.alloc.init;
  for (var i = 0; i < argv.length; i++) {
    var p = String(argv[i]);
    if (!fm.fileExistsAtPath($(p))) {
      writeStderr("File not found: " + p + "\\n");
      $.exit(1);
    }
    items.addObject($.NSURL.fileURLWithPath($(p)));
  }

  var state = { anchorWindow: null, activeService: null, activePicker: null };

  ObjC.registerSubclass({
    name: "CalendarShareDelegate",
    superclass: "NSObject",
    protocols: [
      "NSApplicationDelegate",
      "NSSharingServiceDelegate",
      "NSSharingServicePickerDelegate"
    ],
    methods: {
      "applicationDidFinishLaunching:": {
        types: ["void", ["id"]],
        implementation: function(_note) {
          var mouse = $.NSEvent.mouseLocation;
          var frame = $.NSMakeRect(mouse.x, mouse.y, 1, 1);

          var win = $.NSWindow.alloc.initWithContentRectStyleMaskBackingDefer(
            frame,
            $.NSWindowStyleMaskBorderless,
            $.NSBackingStoreBuffered,
            false
          );
          win.opaque = false;
          win.backgroundColor = $.NSColor.clearColor;
          win.level = $.NSFloatingWindowLevel;
          win.ignoresMouseEvents = true;
          win.collectionBehavior =
            $.NSWindowCollectionBehaviorCanJoinAllSpaces |
            $.NSWindowCollectionBehaviorTransient;
          win.makeKeyAndOrderFront(null);
          state.anchorWindow = win;

          $.NSApp.activateIgnoringOtherApps(true);

          $.NSTimer.scheduledTimerWithTimeIntervalTargetSelectorUserInfoRepeats(
            300,
            this,
            "calendarShareAutoTerminate:",
            null,
            false
          );

          var contentView = win.contentView;
          if (!contentView) {
            writeStderr("Missing anchor view\\n");
            $.exit(2);
          }
          var picker = $.NSSharingServicePicker.alloc.initWithItems(items);
          picker.delegate = this;
          state.activePicker = picker;
          writeStdout("READY\\n");
          picker.showRelativeToRectOfViewPreferredEdge(
            $.NSZeroRect,
            contentView,
            $.NSMinYEdge
          );
        }
      },
      "calendarShareAutoTerminate:": {
        types: ["void", ["id"]],
        implementation: function(_timer) {
          $.NSApp.terminate(null);
        }
      },
      "sharingServicePicker:didChooseSharingService:": {
        types: ["void", ["id", "id"]],
        implementation: function(_picker, service) {
          if (!service || service.isNil()) {
            $.NSTimer.scheduledTimerWithTimeIntervalTargetSelectorUserInfoRepeats(
              0.15,
              this,
              "calendarShareAutoTerminate:",
              null,
              false
            );
          } else {
            state.activeService = service;
          }
        }
      },
      "sharingServicePicker:delegateForSharingService:": {
        types: ["id", ["id", "id"]],
        implementation: function(_picker, _service) {
          return this;
        }
      },
      "sharingService:sourceWindowForShareItems:sharingContentScope:": {
        types: ["id", ["id", "id", "^q"]],
        implementation: function(_service, _items, _scopePtr) {
          return state.anchorWindow;
        }
      },
      "sharingService:didShareItems:": {
        types: ["void", ["id", "id"]],
        implementation: function(_service, _items) {
          $.NSTimer.scheduledTimerWithTimeIntervalTargetSelectorUserInfoRepeats(
            0.2,
            this,
            "calendarShareAutoTerminate:",
            null,
            false
          );
        }
      },
      "sharingService:didFailToShareItems:error:": {
        types: ["void", ["id", "id", "id"]],
        implementation: function(_service, _items, _error) {
          $.NSTimer.scheduledTimerWithTimeIntervalTargetSelectorUserInfoRepeats(
            0.2,
            this,
            "calendarShareAutoTerminate:",
            null,
            false
          );
        }
      }
    }
  });

  var app = $.NSApplication.sharedApplication;
  app.setActivationPolicy($.NSApplicationActivationPolicyAccessory);
  app.delegate = $.CalendarShareDelegate.alloc.init;
  app.run;
}
`;

export function buildShareCommand(paths: readonly string[]) {
  return {
    executable: "/usr/bin/osascript",
    args: ["-l", "JavaScript", "-e", JXA_SHARE_PICKER_SCRIPT, "--", ...paths],
  };
}

export async function shareLocalFiles(paths: readonly string[]): Promise<{
  ok: boolean;
  count: number;
}> {
  if (process.platform !== "darwin") {
    throw new Error("System share menu is only supported on macOS hosts.");
  }

  const uniquePaths = Array.from(new Set(paths.map((p) => p.trim()).filter(Boolean)));
  if (uniquePaths.length === 0) {
    throw new Error("Please select at least one file to share.");
  }

  for (const filePath of uniquePaths) {
    const info = await stat(filePath);
    if (!info.isFile()) {
      throw new Error(`Only files can be shared: ${filePath}`);
    }
  }

  const command = buildShareCommand(uniquePaths);

  await new Promise<void>((resolve, reject) => {
    const child = spawn(command.executable, command.args, {
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
    });

    let settled = false;
    let stderrBuf = "";
    let stdoutBuf = "";

    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      child.stdout?.removeAllListeners();
      child.stderr?.removeAllListeners();
      child.stdout?.destroy();
      child.stderr?.destroy();
      child.unref();
      if (err) reject(err);
      else resolve();
    };

    const timer = setTimeout(() => {
      finish(new Error("Timed out opening the system share menu."));
    }, 6000);

    child.stdout?.on("data", (chunk: Buffer) => {
      stdoutBuf += chunk.toString("utf8");
      if (stdoutBuf.includes("READY")) {
        finish();
      }
    });

    child.stderr?.on("data", (chunk: Buffer) => {
      stderrBuf += chunk.toString("utf8");
    });

    child.once("error", (err) => {
      finish(err);
    });

    child.once("exit", (code) => {
      if (!settled) {
        const detail =
          stderrBuf.trim() || `osascript share helper exited with code ${code ?? "unknown"}`;
        finish(new Error(detail));
      }
    });
  });

  return { ok: true, count: uniquePaths.length };
}
