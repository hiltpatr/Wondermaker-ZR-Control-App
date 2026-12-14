import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Image, Modal, Pressable, StatusBar, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { c, Chip, Dim, Row } from '../ui/kit';
import { mjpegHtml } from './mjpegHtml';
import { ZoomableView } from './ZoomableView';

export interface CameraProps {
  streamUrl: string;
  snapshotUrl: string;
  /** Moonraker webcam "service", e.g. mjpegstreamer, mjpegstreamer-adaptive, webrtc-camerastreamer. */
  service?: string;
  flipH?: boolean;
  flipV?: boolean;
  rotation?: number;
}

type Mode = 'live' | 'snapshot' | 'off';

const originOf = (url: string) => url.match(/^https?:\/\/[^/]+/i)?.[0] ?? 'http://localhost';

/**
 * One request at a time: the next frame is only requested once the previous one has arrived,
 * so it runs as fast as the link allows instead of on a fixed timer.
 */
function SnapshotLoop({ url, flipH, flipV, rotation }: { url: string; flipH?: boolean; flipV?: boolean; rotation?: number }) {
  const [n, setN] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  const next = (delay: number) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setN((x) => x + 1), delay);
  };
  return (
    <Image
      source={{ uri: `${url}${url.includes('?') ? '&' : '?'}t=${n}` }}
      onLoad={() => next(0)}
      onError={() => next(2000)}
      resizeMode="contain"
      style={{
        width: '100%',
        height: '100%',
        transform: [{ scaleX: flipH ? -1 : 1 }, { scaleY: flipV ? -1 : 1 }, { rotate: `${rotation ?? 0}deg` }],
      }}
    />
  );
}

interface SurfaceProps {
  mode: Mode;
  source: { html: string; baseUrl: string } | { uri: string };
  isMjpeg: boolean;
  reloadKey: number;
  snapshotUrl: string;
  flipH?: boolean;
  flipV?: boolean;
  rotation?: number;
  onFail: () => void;
}

/** The picture itself (live stream, snapshots, or paused). Used inline and full screen. */
const Surface = memo(function Surface({ mode, source, isMjpeg, reloadKey, snapshotUrl, flipH, flipV, rotation, onFail }: SurfaceProps) {
  if (mode === 'live') {
    return (
      <WebView
        key={reloadKey}
        source={source}
        originWhitelist={['*']}
        style={{ flex: 1, backgroundColor: '#000' }}
        scrollEnabled={false}
        bounces={false}
        javaScriptEnabled={!isMjpeg}
        mixedContentMode="always"
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        androidLayerType="hardware"
        cacheEnabled={false}
        onError={onFail}
      />
    );
  }
  if (mode === 'snapshot') return <SnapshotLoop url={snapshotUrl} flipH={flipH} flipV={flipV} rotation={rotation} />;
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      <Dim>Camera paused</Dim>
    </View>
  );
});

function FullscreenCamera({
  surface,
  mode,
  setMode,
  onReload,
  onClose,
}: {
  surface: React.ReactNode;
  mode: Mode;
  setMode: (m: Mode) => void;
  onReload: () => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [zoom, setZoom] = useState(1);
  const [resetSignal, setResetSignal] = useState(0);
  return (
    <Modal
      visible
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
      supportedOrientations={['portrait', 'landscape', 'landscape-left', 'landscape-right']}
    >
      <StatusBar hidden />
      <View style={{ flex: 1, backgroundColor: '#000' }}>
        <ZoomableView resetSignal={resetSignal} onScaleChange={setZoom}>
          {surface}
        </ZoomableView>

        <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 8, paddingLeft: insets.left + 12, paddingRight: insets.right + 12 }]}>
          <View pointerEvents="box-none" style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <View style={styles.badge} pointerEvents="none">
              <Text style={styles.badgeText}>{zoom > 1.05 ? `${zoom.toFixed(1)}×` : '1×'}</Text>
            </View>
            <Pressable accessibilityLabel="Close full screen" onPress={onClose} style={styles.closeBtn} hitSlop={8}>
              <Text style={styles.closeText}>✕  Close</Text>
            </Pressable>
          </View>
          <View style={{ flex: 1 }} pointerEvents="none" />
          <View pointerEvents="box-none" style={{ gap: 8, alignItems: 'center' }}>
            {zoom <= 1.05 ? (
              <View style={styles.badge} pointerEvents="none">
                <Text style={styles.badgeText}>Pinch to zoom · double-tap to zoom in or out</Text>
              </View>
            ) : null}
            <Row style={{ justifyContent: 'center' }}>
              <Chip label="Live" active={mode === 'live'} onPress={() => setMode('live')} />
              <Chip label="Snapshots" active={mode === 'snapshot'} onPress={() => setMode('snapshot')} />
              <Chip label="Reload" onPress={onReload} />
              {zoom > 1.05 ? <Chip label="Reset zoom" onPress={() => setResetSignal((n) => n + 1)} /> : null}
            </Row>
          </View>
        </View>
      </View>
    </Modal>
  );
}

function CameraViewImpl({ streamUrl, snapshotUrl, service, flipH, flipV, rotation }: CameraProps) {
  const isMjpeg = !service || /mjpeg/i.test(service);
  const [mode, setMode] = useState<Mode>('live');
  const [reloadKey, setReloadKey] = useState(0);
  const [full, setFull] = useState(false);

  const source = useMemo(
    () => (isMjpeg ? { html: mjpegHtml(streamUrl, flipH, flipV, rotation), baseUrl: originOf(streamUrl) } : { uri: streamUrl }),
    [isMjpeg, streamUrl, flipH, flipV, rotation],
  );
  const onFail = useMemo(() => () => setMode('snapshot'), []);
  const reload = () => {
    setReloadKey((k) => k + 1);
    if (mode === 'off') setMode('live');
  };
  const openFull = () => {
    if (mode === 'off') setMode('live');
    setFull(true);
  };

  const surface = (
    <Surface
      mode={mode}
      source={source}
      isMjpeg={isMjpeg}
      reloadKey={reloadKey}
      snapshotUrl={snapshotUrl}
      flipH={flipH}
      flipV={flipV}
      rotation={rotation}
      onFail={onFail}
    />
  );

  return (
    <View style={{ gap: 8 }}>
      <View style={{ width: '100%', aspectRatio: 16 / 9, backgroundColor: '#000', borderRadius: 8, overflow: 'hidden' }}>
        {/* Only one picture at a time: webcam streamers often limit simultaneous viewers. */}
        {full ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <Dim>Viewing full screen</Dim>
          </View>
        ) : (
          <View style={{ flex: 1 }} pointerEvents="none">
            {surface}
          </View>
        )}
        {!full ? <Pressable accessibilityLabel="Open camera full screen" style={StyleSheet.absoluteFill} onPress={openFull} /> : null}
      </View>
      <Row>
        <Chip label="⛶ Full screen" active onPress={openFull} />
        <Chip label="Live" active={mode === 'live'} onPress={() => setMode('live')} />
        <Chip label="Snapshots" active={mode === 'snapshot'} onPress={() => setMode('snapshot')} />
        <Chip label="Off" active={mode === 'off'} onPress={() => setMode('off')} />
        <Chip label="Reload" onPress={reload} />
      </Row>
      {full ? <FullscreenCamera surface={surface} mode={mode} setMode={setMode} onReload={reload} onClose={() => setFull(false)} /> : null}
    </View>
  );
}

/** Memoised on its primitive props so printer status updates never re-render (or reload) the stream. */
export const CameraView = memo(CameraViewImpl);

const styles = StyleSheet.create({
  badge: { backgroundColor: '#000a', borderRadius: 14, paddingVertical: 5, paddingHorizontal: 12 },
  badgeText: { color: c.text, fontSize: 13, fontWeight: '600' },
  closeBtn: { backgroundColor: '#000b', borderColor: c.border, borderWidth: 1, borderRadius: 20, paddingVertical: 8, paddingHorizontal: 16 },
  closeText: { color: c.text, fontSize: 15, fontWeight: '600' },
});
