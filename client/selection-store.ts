import type { PluginClientOpenPanelOptions } from "@getpaseo/plugin/client";
import { useSyncExternalStore } from "react";

export const CALENDAR_PANEL_ID = "calendar";
export const DETAIL_PANEL_ID = "calendar-detail";

type OpenPanelFn = (id: string, options: PluginClientOpenPanelOptions) => void;
type Listener = () => void;

const selectedByWorkspace = new Map<string, string | null>();
const listeners = new Set<Listener>();
let openPanelImpl: OpenPanelFn | null = null;

function notify() {
  for (const listener of listeners) listener();
}

export function registerPanelOpener(fn: OpenPanelFn | null) {
  openPanelImpl = fn;
}

export function setSelectedItemId(workspaceId: string, itemId: string | null) {
  if (selectedByWorkspace.get(workspaceId) === itemId) return;
  selectedByWorkspace.set(workspaceId, itemId);
  notify();
}

export function getSelectedItemId(workspaceId: string): string | null {
  return selectedByWorkspace.get(workspaceId) ?? null;
}

export function openItemInRightWindow(workspaceId: string, itemId: string) {
  setSelectedItemId(workspaceId, itemId);
  openPanelImpl?.(DETAIL_PANEL_ID, { workspaceId, location: "explorer" });
}

export function useSelectedItemId(workspaceId: string): string | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => getSelectedItemId(workspaceId),
    () => getSelectedItemId(workspaceId),
  );
}
