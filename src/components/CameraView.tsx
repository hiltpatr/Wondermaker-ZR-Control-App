import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Image, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { Chip, Dim, Row } from '../ui/kit';
import { mjpegHtml } from './mjpegHtml';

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

function CameraViewImpl({ streamUrl, snapshotUrl, service, flipH, flipV, rotation }: CameraProps) {
  const isMjpeg = !service || /mjpeg/i.test(service);
  const [mode, setMode] = useState<Mode>('live');
  const [reloadKey, setReloadKey] = useState(0);

  const source = useMemo(
    () => (isMjpeg ? { html: mjpegHtml(streamUrl, flipH, flipV, rotation), baseUrl: originOf(streamUrl) } : { uri: streamUrl }),
    [isMjpeg, streamUrl, flipH, flipV, rotation],
  );

  return (
    <View style={{ gap: 8 }}>
      <View style={{ width: '100%', aspectRatio: 16 / 9, backgroundColor: '#000', borderRadius: 8, overflow: 'hidden', justifyContent: 'center' }}>
        {mode === 'live' ? (
          <WebView
            key={reloadKey}
            source={source}
            originWhitelist={['*']}
            style={{ backgroundColor: '#000' }}
            scrollEnabled={false}
            bounces={false}
            javaScriptEnabled={!isMjpeg}
            mixedContentMode="always"
            allowsInlineMediaPlayback
            mediaPlaybackRequiresUserAction={false}
            androidLayerType="hardware"
            cacheEnabled={false}
            onError={() => setMode('snapshot')}
          />
        ) : mode === 'snapshot' ? (
          <SnapshotLoop url={snapshotUrl} flipH={flipH} flipV={flipV} rotation={rotation} />
        ) : (
          <Dim>Camera paused</Dim>
        )}
      </View>
      <Row>
        <Chip label="Live" active={mode === 'live'} onPress={() => setMode('live')} />
        <Chip label="Snapshots" active={mode === 'snapshot'} onPress={() => setMode('snapshot')} />
        <Chip label="Off" active={mode === 'off'} onPress={() => setMode('off')} />
        <Chip label="Reload" onPress={() => { setReloadKey((k) => k + 1); if (mode === 'off') setMode('live'); }} />
      </Row>
    </View>
  );
}

/** Memoised on its primitive props so printer status updates never re-render (or reload) the stream. */
export const CameraView = memo(CameraViewImpl);
