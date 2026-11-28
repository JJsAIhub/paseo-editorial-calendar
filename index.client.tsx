import type { PluginClientContext } from "@getpaseo/plugin/client";
import { CalendarPanel } from "./client/calendar-panel";
import { CalendarDetailPanel } from "./client/detail-panel";
import { messages } from "./client/messages";
import {
  CALENDAR_PANEL_ID,
  DETAIL_PANEL_ID,
  registerPanelOpener,
} from "./client/selection-store";

export default function contribute(client: PluginClientContext) {
  registerPanelOpener((id, options) => client.openPanel(id, options));

  client.addWorkspacePanel({
    id: CALENDAR_PANEL_ID,
    title: messages.message("panelTitle"),
    icon: "Calendar",
    locations: ["workspace", "explorer"],
    Component: CalendarPanel,
  });

  client.addWorkspacePanel({
    id: DETAIL_PANEL_ID,
    title: messages.message("detailPanelTitle"),
    icon: "FileText",
    locations: ["explorer"],
    Component: CalendarDetailPanel,
  });

  client.addCommandCenterItem({
    id: "open-calendar",
    title: messages.message("openCalendar"),
    icon: "Calendar",
    context: "workspace",
    onSelect({ openPanel }) {
      openPanel(CALENDAR_PANEL_ID);
    },
  });

  return () => {
    registerPanelOpener(null);
  };
}
