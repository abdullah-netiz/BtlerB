import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useButler } from '../butler';
import { color, font } from '../theme';
import { Button, ErrorText, Header } from '../ui';

export default function Pair() {
  const { pair } = useButler();
  const [permission, requestPermission] = useCameraPermissions();
  const [scanning, setScanning] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false); // the camera reports the same code many times

  async function connect(value: string) {
    if (started.current) return;
    started.current = true;
    setScanning(false);
    setBusy(true);
    setError(null);
    try {
      await pair(value);
    } catch (cause) {
      setError((cause as Error).message);
      setBusy(false);
      started.current = false;
    }
  }

  async function scan() {
    setError(null);
    const { granted } = permission?.granted ? permission : await requestPermission();
    if (granted) setScanning(true);
    else setError('Butler has no camera access. Allow it in Android settings, or paste the code below.');
  }

  return (
    <View style={styles.fill}>
      <Header title="Connect your computer" subtitle="You only do this once" />
      <KeyboardAwareScrollView bottomOffset={90} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Text style={styles.text}>On your computer, with Butler running, type:</Text>
        <Text style={styles.command} selectable>butler pair</Text>
        <Text style={styles.text}>Then scan the code it shows.</Text>
        {scanning ? (
          <View style={styles.camera}>
            <CameraView style={styles.fill} barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={({ data }) => void connect(data)} />
          </View>
        ) : (
          <Button label={busy ? 'Connecting' : 'Scan the code'} busy={busy} onPress={() => void scan()} />
        )}
        <ErrorText>{error}</ErrorText>
        <Text style={[styles.text, styles.or]}>Can’t scan? Paste the code here.</Text>
        <TextInput
          style={styles.input} value={code} onChangeText={setCode} placeholder="butler:" placeholderTextColor={color.muted}
          accessibilityLabel="Pairing code" autoCapitalize="none" autoCorrect={false} editable={!busy}
        />
        <Button kind="quiet" label="Connect with this code" disabled={busy || !code.trim()} onPress={() => void connect(code)} />
      </KeyboardAwareScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  body: { padding: 20, gap: 14 },
  text: { fontFamily: font.regular, fontSize: 19, lineHeight: 26, color: color.ink },
  command: { fontFamily: font.terminal, fontSize: 18, color: color.white, backgroundColor: color.ink, padding: 14, borderRadius: 6 },
  camera: { height: 320, borderRadius: 6, overflow: 'hidden', backgroundColor: color.ink },
  or: { marginTop: 20 },
  input: { minHeight: 50, borderWidth: 1.5, borderColor: color.muted, borderRadius: 6, paddingHorizontal: 14, fontSize: 16, fontFamily: font.terminal, color: color.ink, backgroundColor: color.white },
});
