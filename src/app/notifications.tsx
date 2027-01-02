import React from 'react';
import { Alert, Text } from 'react-native';
import type { PrintEventKind } from '../api/printEvents';
import { notifyAllowed, requestNotifyPermission, showTestNotification } from '../lib/notifications';
import { updateNotifySettings, useNotifySettings } from '../store/notifySettings';
import { Btn, Card, Dim, Screen, ToggleRow } from '../ui/kit';

const EVENTS: { kind: PrintEventKind; label: string; sub: string }[] = [
  { kind: 'complete', label: 'Print complete', sub: 'When a print finishes.' },
  { kind: 'paused', label: 'Print paused', sub: 'Including pauses caused by a filament or printer error.' },
  { kind: 'error', label: 'Print failed', sub: 'Klipper errors and shutdowns during a print.' },
  { kind: 'cancelled', label: 'Print cancelled', sub: 'When a print is cancelled, from the app or the printer.' },
];

export default function Notifications() {
  const s = useNotifySettings();

  const setEnabled = async (on: boolean) => {
    if (!on) return updateNotifySettings({ enabled: false });
    if (await requestNotifyPermission()) return updateNotifySettings({ enabled: true });
    Alert.alert('Notifications are blocked', 'Allow notifications for ZR Control in your phone\'s app settings, then turn this on again.');
  };

  const setKeepAlive = async (on: boolean) => {
    if (on && !(await notifyAllowed()) && !(await requestNotifyPermission())) {
      Alert.alert('Notifications are blocked', 'The background service needs notifications allowed in your phone\'s app settings.');
      return;
    }
    await updateNotifySettings({ keepAlive: on });
  };

  return (
    <Screen>
      <Card title="Print alerts">
        <ToggleRow label="Send alerts" sub="Shown when the app is not on screen." value={s.enabled} onValueChange={(v) => void setEnabled(v)} />
        {EVENTS.map((e) => (
          <ToggleRow
            key={e.kind}
            label={e.label}
            sub={e.sub}
            value={s.events[e.kind]}
            disabled={!s.enabled}
            onValueChange={(v) => void updateNotifySettings({ events: { [e.kind]: v } as Record<PrintEventKind, boolean> })}
          />
        ))}
        <Btn label="Send a test alert" kind="ghost" disabled={!s.enabled} onPress={() => void showTestNotification()} />
      </Card>
      <Card title="Background">
        <ToggleRow
          label="Keep watching while I use other apps"
          sub="Shows a small ongoing notification while a print runs so Android keeps the connection alive with the phone locked."
          value={s.keepAlive}
          onValueChange={(v) => void setKeepAlive(v)}
        />
        <Dim>
          Start or open the app while the print is running so the service can start. It stops by itself when the print ends. Alerts only work for printers
          the app is connected to. If alerts stop arriving, set the app's battery usage to Unrestricted in your phone's settings.
        </Dim>
        <Text style={{ height: 0 }} />
      </Card>
    </Screen>
  );
}
