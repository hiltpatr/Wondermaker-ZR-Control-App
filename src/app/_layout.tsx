export { ErrorBoundary } from 'expo-router';
import { router, Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { onNotificationTap } from '../lib/notifications';
import { initStore } from '../store/printers';
import { c } from '../ui/kit';

export default function RootLayout() {
  useEffect(() => {
    void initStore();
    return onNotificationTap((id) => router.navigate(`/printer/${id}`));
  }, []);
  return (
    <>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: c.card },
          headerTintColor: c.text,
          contentStyle: { backgroundColor: c.bg },
        }}
      >
        <Stack.Screen name="index" options={{ title: 'My Printers' }} />
        <Stack.Screen name="add-printer" options={{ title: 'Add Printer', presentation: 'modal' }} />
        <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
        <Stack.Screen name="remote-access" options={{ title: 'Remote Access' }} />
        <Stack.Screen name="printer/[id]" options={{ headerShown: false }} />
      </Stack>
    </>
  );
}
