import { mkdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { WorkspaceBinding } from "../shared/contracts";

const DATA_DIR = path.join(os.homedir(), ".paseo", "plugin-data", "content-calendar");
const BINDINGS_FILE = path.join(DATA_DIR, "bindings.json");

interface BindingsFileData {
  version: 1;
  workspaces: Record<string, WorkspaceBinding>;
}

async function readStore(): Promise<BindingsFileData> {
  try {
    const raw = await readFile(BINDINGS_FILE, "utf8");
    const parsed = JSON.parse(raw) as Partial<BindingsFileData>;
    if (parsed && typeof parsed.workspaces === "object" && parsed.workspaces !== null) {
      return {
        version: 1,
        workspaces: parsed.workspaces,
      };
    }
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code !== "ENOENT") {
      console.error("[content-calendar] failed to read bindings.json:", err);
    }
  }
  return { version: 1, workspaces: {} };
}

export async function getWorkspaceBinding(workspaceId: string): Promise<WorkspaceBinding | null> {
  const store = await readStore();
  return store.workspaces[workspaceId] ?? null;
}

export async function setWorkspaceBinding(binding: WorkspaceBinding): Promise<WorkspaceBinding> {
  const store = await readStore();
  store.workspaces[binding.workspaceId] = binding;
  await mkdir(DATA_DIR, { recursive: true });
  await writeFile(BINDINGS_FILE, `${JSON.stringify(store, null, 2)}\n`, "utf8");
  return binding;
}
