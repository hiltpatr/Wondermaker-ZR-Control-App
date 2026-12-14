import React, { ReactNode, useEffect, useRef } from 'react';
import { Animated, GestureResponderEvent, LayoutChangeEvent, StyleSheet, View } from 'react-native';
import { distance, doubleTapStep, IDENTITY, midpoint, panStep, pinchStep, type Pt, type ZoomState } from '../lib/zoomMath';

interface Last {
  n: number;
  m: Pt;
  d: number;
}

/**
 * Digital zoom for anything (a stream, an image): pinch with two fingers, drag with one finger
 * when zoomed in, double-tap to zoom in / back out. Changing `resetSignal` snaps back to 1x.
 *
 * Touches are read from a transparent overlay, so the content underneath (a WebView, say) never
 * has to handle gestures itself, and the transform runs on the native side without re-rendering.
 */
export function ZoomableView({
  children,
  resetSignal = 0,
  onScaleChange,
}: {
  children: ReactNode;
  resetSignal?: number;
  onScaleChange?: (scale: number) => void;
}) {
  const size = useRef({ w: 1, h: 1 });
  const state = useRef<ZoomState>(IDENTITY);
  const tx = useRef(new Animated.Value(0)).current;
  const ty = useRef(new Animated.Value(0)).current;
  const sc = useRef(new Animated.Value(1)).current;
  const reported = useRef(1);
  const g = useRef({ last: null as Last | null, start: { x: 0, y: 0 } as Pt, startT: 0, moved: false, multi: false, lastTapT: 0, lastTap: { x: 0, y: 0 } as Pt });

  const apply = (s: ZoomState) => {
    state.current = s;
    tx.setValue(s.tx);
    ty.setValue(s.ty);
    sc.setValue(s.scale);
    if (onScaleChange && Math.abs(s.scale - reported.current) > 0.05) {
      reported.current = s.scale;
      onScaleChange(s.scale);
    } else if (onScaleChange && s.scale === 1 && reported.current !== 1) {
      reported.current = 1;
      onScaleChange(1);
    }
  };

  useEffect(() => {
    apply(IDENTITY);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetSignal]);

  const pts = (e: GestureResponderEvent): Pt[] => e.nativeEvent.touches.map((t) => ({ x: t.locationX, y: t.locationY }));
  const measure = (p: Pt[]): Last =>
    p.length >= 2 ? { n: p.length, m: midpoint(p[0], p[1]), d: distance(p[0], p[1]) } : { n: p.length, m: p[0] ?? { x: 0, y: 0 }, d: 0 };

  const onStart = (e: GestureResponderEvent) => {
    const p = pts(e);
    if (p.length === 1) {
      g.current.start = p[0];
      g.current.startT = Date.now();
      g.current.moved = false;
      g.current.multi = false;
    } else {
      g.current.multi = true;
    }
    g.current.last = measure(p);
  };

  const onMove = (e: GestureResponderEvent) => {
    const p = pts(e);
    if (!p.length) return;
    const cur = measure(p);
    const last = g.current.last;
    const { w, h } = size.current;
    if (last && last.n === p.length) {
      if (p.length >= 2) apply(pinchStep(state.current, last.m, cur.m, last.d, cur.d, w, h));
      else apply(panStep(state.current, cur.m.x - last.m.x, cur.m.y - last.m.y, w, h));
    }
    if (p.length === 1 && distance(cur.m, g.current.start) > 10) g.current.moved = true;
    g.current.last = cur;
  };

  const onEnd = (e: GestureResponderEvent, cancelled = false) => {
    const remaining = pts(e);
    if (remaining.length > 0) {
      g.current.last = measure(remaining);
      return;
    }
    const gs = g.current;
    gs.last = null;
    const now = Date.now();
    if (!cancelled && !gs.multi && !gs.moved && now - gs.startT < 300) {
      if (now - gs.lastTapT < 300 && distance(gs.start, gs.lastTap) < 40) {
        apply(doubleTapStep(state.current, gs.start, size.current.w, size.current.h));
        gs.lastTapT = 0;
      } else {
        gs.lastTapT = now;
        gs.lastTap = gs.start;
      }
    }
  };

  return (
    <View
      style={styles.fill}
      onLayout={(e: LayoutChangeEvent) => {
        size.current = { w: e.nativeEvent.layout.width || 1, h: e.nativeEvent.layout.height || 1 };
      }}
    >
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { transform: [{ translateX: tx }, { translateY: ty }, { scale: sc }] }]}
      >
        {children}
      </Animated.View>
      <View
        style={StyleSheet.absoluteFill}
        onTouchStart={onStart}
        onTouchMove={onMove}
        onTouchEnd={(e) => onEnd(e)}
        onTouchCancel={(e) => onEnd(e, true)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, overflow: 'hidden', backgroundColor: '#000' },
});
