import { type ReactNode, useRef, useState } from "react";
import {
  Animated,
  type GestureResponderEvent,
  type PanResponderGestureState,
  PanResponder,
  Platform,
  View,
} from "react-native";
import type { CalendarItem } from "../shared/contracts";

type Rect = { x: number; y: number; width: number; height: number };
type Point = { x: number; y: number };

interface DragSession {
  item: CalendarItem;
  pointer: Point;
  hoverDate: string | null;
  targets: [string, Rect][];
  offset: Point | null;
}

function measureView(view: View | null | undefined): Promise<Rect | null> {
  return new Promise((resolve) => {
    if (!view) return resolve(null);
    view.measureInWindow((x, y, width, height) => resolve({ x, y, width, height }));
  });
}

const pointOf = (e: GestureResponderEvent): Point => ({
  x: e.nativeEvent.pageX,
  y: e.nativeEvent.pageY,
});

const inside = (p: Point, r: Rect): boolean =>
  p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;

export type CalendarDrag = ReturnType<typeof useCalendarDrag>;

export function useCalendarDrag(onDrop: (item: CalendarItem, targetDate: string) => void) {
  const rootRef = useRef<View>(null);
  const targets = useRef(new Map<string, View>()).current;
  const position = useRef(new Animated.ValueXY()).current;
  const session = useRef<DragSession | null>(null);
  const endedAt = useRef(0);
  const [dragging, setDragging] = useState<{ item: CalendarItem; width: number } | null>(null);
  const [hoverDate, setHoverDate] = useState<string | null>(null);
  const [armedId, setArmedId] = useState<string | null>(null);
  const latest = useRef({ onDrop, armedId });
  latest.current = { onDrop, armedId };

  const follow = (s: DragSession) => {
    if (!s.offset) return;
    position.setValue({ x: s.pointer.x - s.offset.x, y: s.pointer.y - s.offset.y });
    const next = s.targets.find(([, rect]) => inside(s.pointer, rect))?.[0] ?? null;
    if (next !== s.hoverDate) {
      s.hoverDate = next;
      setHoverDate(next);
    }
  };

  return {
    rootRef,
    position,
    dragging,
    hoverDate,
    active: !!armedId || !!dragging,
    target: (ymd: string) => (view: View | null) => {
      if (view) targets.set(ymd, view);
      else targets.delete(ymd);
    },
    arm: Platform.OS === "web" ? undefined : (id: string) => setArmedId(id),
    disarm: () => setArmedId(null),
    justDropped: () => Date.now() - endedAt.current < 300,
    shouldStart(item: CalendarItem, gesture: PanResponderGestureState) {
      if (session.current) return false;
      return Platform.OS === "web"
        ? Math.hypot(gesture.dx, gesture.dy) > 5
        : latest.current.armedId === item.id;
    },
    async start(item: CalendarItem, tile: View | null, e: GestureResponderEvent) {
      const s: DragSession = {
        item,
        pointer: pointOf(e),
        hoverDate: null,
        targets: [],
        offset: null,
      };
      const grabbedAt = s.pointer;
      session.current = s;
      const [root, rect, ...rects] = await Promise.all([
        measureView(rootRef.current),
        measureView(tile),
        ...[...targets].map(async ([ymd, view]) => [ymd, await measureView(view)] as const),
      ]);
      if (session.current !== s || !root || !rect) return;
      s.targets = rects.flatMap(([ymd, r]) => (r ? [[ymd, r] as [string, Rect]] : []));
      s.offset = { x: root.x + grabbedAt.x - rect.x, y: root.y + grabbedAt.y - rect.y };
      follow(s);
      setDragging({ item, width: Math.max(rect.width, 130) });
    },
    move(e: GestureResponderEvent) {
      const s = session.current;
      if (!s) return;
      s.pointer = pointOf(e);
      follow(s);
    },
    end(commit: boolean) {
      const s = session.current;
      session.current = null;
      if (s) endedAt.current = Date.now();
      if (commit && s?.hoverDate && s.hoverDate !== s.item.displayDate) {
        latest.current.onDrop(s.item, s.hoverDate);
      }
      setDragging(null);
      setHoverDate(null);
      setArmedId(null);
    },
  };
}

export function DraggableCalendarItem({
  drag,
  item,
  children,
}: {
  drag: CalendarDrag;
  item: CalendarItem;
  children: ReactNode;
}) {
  const ref = useRef<View>(null);
  const latest = useRef({ drag, item });
  latest.current = { drag, item };
  const responder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_e, gesture) =>
        latest.current.drag.shouldStart(latest.current.item, gesture),
      onPanResponderGrant: (e) => void latest.current.drag.start(latest.current.item, ref.current, e),
      onPanResponderMove: (e) => latest.current.drag.move(e),
      onPanResponderRelease: () => latest.current.drag.end(true),
      onPanResponderTerminate: () => latest.current.drag.end(false),
      onPanResponderTerminationRequest: () => false,
    }),
  ).current;

  const lifted = drag.dragging?.item.id === item.id;
  return (
    <View ref={ref} {...responder.panHandlers} style={{ opacity: lifted ? 0.3 : 1 }}>
      {children}
    </View>
  );
}

export function CalendarDragOverlay({
  drag,
  children,
}: {
  drag: CalendarDrag;
  children: (item: CalendarItem, hoverDate: string | null) => ReactNode;
}) {
  if (!drag.dragging) return null;
  return (
    <Animated.View
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        zIndex: 100,
        width: drag.dragging.width,
        pointerEvents: "none",
        transform: [...drag.position.getTranslateTransform(), { rotate: "1.5deg" }],
      }}
    >
      {children(drag.dragging.item, drag.hoverDate)}
    </Animated.View>
  );
}
