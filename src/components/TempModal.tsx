import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Btn, Chip, Field, Row, c } from '../ui/kit';

function SheetBody({ title, children }: { title: string; children: React.ReactNode }) {
  // Keep content clear of the Android navigation bar / iOS home indicator.
  const insets = useSafeAreaInsets();
  return (
    <View
      style={{
        backgroundColor: c.card,
        paddingTop: 16,
        paddingHorizontal: 16,
        paddingBottom: 16 + insets.bottom,
        borderTopLeftRadius: 18,
        borderTopRightRadius: 18,
        maxHeight: '88%',
      }}
    >
      <Text style={{ color: c.text, fontSize: 17, fontWeight: '700', marginBottom: 12 }}>{title}</Text>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12 }}>
        {children}
      </ScrollView>
    </View>
  );
}

export function Sheet({ visible, onClose, title, children }: { visible: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      {/* A Modal is its own root, so it needs its own provider for safe-area insets. */}
      <SafeAreaProvider>
        <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
          <Pressable style={{ flex: 1, backgroundColor: '#000a' }} onPress={onClose} />
          <SheetBody title={title}>{children}</SheetBody>
        </KeyboardAvoidingView>
      </SafeAreaProvider>
    </Modal>
  );
}

export function TempModal({
  visible,
  title,
  current,
  presets = [0, 60, 200, 220, 250, 280],
  onClose,
  onSubmit,
}: {
  visible: boolean;
  title: string;
  current: number;
  presets?: number[];
  onClose: () => void;
  onSubmit: (target: number) => void;
}) {
  const [text, setText] = useState(String(Math.round(current)));
  useEffect(() => {
    if (visible) setText(String(Math.round(current)));
  }, [visible, current]);
  const value = Math.max(0, Math.min(400, parseInt(text, 10) || 0));
  return (
    <Sheet visible={visible} onClose={onClose} title={title}>
      <Row>
        {presets.map((p) => (
          <Chip key={p} label={p === 0 ? 'Off' : `${p}°`} active={String(p) === text} onPress={() => setText(String(p))} />
        ))}
      </Row>
      <Field label="Target °C" value={text} onChangeText={setText} keyboardType="number-pad" />
      <Row>
        <Btn label="Cancel" kind="ghost" onPress={onClose} style={{ flex: 1 }} />
        <Btn
          label={value === 0 ? 'Turn off' : `Set ${value}°`}
          kind="primary"
          style={{ flex: 1 }}
          onPress={() => {
            onSubmit(value);
            onClose();
          }}
        />
      </Row>
    </Sheet>
  );
}
