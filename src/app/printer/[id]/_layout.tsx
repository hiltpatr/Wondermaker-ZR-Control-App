import { Tabs, useLocalSearchParams } from 'expo-router';
import React from 'react';
import { Text } from 'react-native';
import { PrinterProvider } from '../../../store/PrinterContext';
import { useConnection, usePrinters } from '../../../store/printers';
import { Dim, Pill, Screen, c } from '../../../ui/kit';

const icon = (e: string) => () => <Text style={{ fontSize: 18 }}>{e}</Text>;

export default function PrinterLayout() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { printers } = usePrinters();
  const { conn, snap } = useConnection(id);
  const config = printers.find((p) => p.id === id);

  if (!config) {
    return (
      <Screen>
        <Dim>This printer no longer exists.</Dim>
      </Screen>
    );
  }

  const tone = snap.phase === 'connected' ? (snap.klippyState === 'ready' ? 'good' : 'warn') : snap.phase === 'connecting' ? 'warn' : 'bad';
  const label = snap.phase === 'connected' ? (snap.via === 'remote' ? 'Remote' : 'LAN') : snap.phase === 'connecting' ? '…' : 'Offline';

  return (
    <PrinterProvider value={{ config, conn, snap }}>
      <Tabs
        screenOptions={{
          title: config.name,
          headerStyle: { backgroundColor: c.card },
          headerTintColor: c.text,
          headerRight: () => (
            <Pill label={label} tone={tone} />
          ),
          headerRightContainerStyle: { paddingRight: 14 },
          tabBarStyle: { backgroundColor: c.card, borderTopColor: c.border },
          tabBarActiveTintColor: c.accent,
          tabBarInactiveTintColor: c.dim,
          sceneStyle: { backgroundColor: c.bg },
        }}
      >
        <Tabs.Screen name="index" options={{ tabBarLabel: 'Dashboard', tabBarIcon: icon('📟') }} />
        <Tabs.Screen name="control" options={{ tabBarLabel: 'Control', tabBarIcon: icon('🎛️') }} />
        <Tabs.Screen name="files" options={{ tabBarLabel: 'Print', tabBarIcon: icon('🖨️') }} />
        <Tabs.Screen name="config" options={{ tabBarLabel: 'Config', tabBarIcon: icon('📝') }} />
        <Tabs.Screen name="settings" options={{ tabBarLabel: 'Settings', tabBarIcon: icon('⚙️') }} />
      </Tabs>
    </PrinterProvider>
  );
}
