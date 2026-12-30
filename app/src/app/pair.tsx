import { CameraView, useCameraPermissions } from 'expo-camera';
import { type ReactNode, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Bell } from '../bell';
import { useButler } from '../butler';
import { color, font } from '../theme';
import { Button, ErrorText } from '../ui';

function Step({ number, children }: { number: number; children: ReactNode }) {
  return (
    <View style={styles.step}>
      <Text style={styles.number}>{number}</Text>
      <View style={styles.stepBody}>{children}</View>
    </View>
  );
}

export default function Pair() {
  const { pair } = useButler();
  const { top, bottom } = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const [scanning, setScanning] = useState(false);
  const [typing, setTyping] = useState(false);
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
    else {
      setTyping(true);
      setError('Butler has no camera access. Allow it in Android settings, or paste the code below.');
    }
  }

  return (
    <View style={styles.fill}>
      <KeyboardAwareScrollView style={styles.fill} bottomOffset={90} contentContainerStyle={{ paddingBottom: bottom + 24 }} keyboardShouldPersistTaps="handled">
        <View style={[styles.board, { paddingTop: top }]}>
          <View style={styles.rail} />
          {scanning ? (
            <View style={styles.camera}>
              <CameraView style={styles.fill} barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={({ data }) => void connect(data)} />
            </View>
          ) : (
            <Bell mood={busy ? 'swaying' : 'ringing'} size={150} shine />
          )}
          <Text style={styles.name} accessibilityRole="header">Butler</Text>
          <Text style={styles.promise}>Your computer does the work. You get rung when it needs you.</Text>
        </View>
        <View style={styles.steps}>
          <Step number={1}>
            <Text style={styles.text}>On your Linux computer, open a terminal and type:</Text>
            <Text style={styles.command} selectable>butler pair</Text>
            <Text style={styles.small}>Not installed yet? Follow github.com/abdullah-netiz/BtlerB on that computer.</Text>
          </Step>
          <Step number={2}>
            <Text style={styles.text}>Scan the code it shows.</Text>
            <Button
              label={busy ? 'Connecting' : scanning ? 'Stop scanning' : 'Scan the code'} busy={busy}
              onPress={() => (scanning ? setScanning(false) : void scan())}
            />
            <ErrorText>{error}</ErrorText>
            {typing ? (
              <>
                <TextInput
                  style={styles.input} value={code} onChangeText={setCode} placeholder="butler:" placeholderTextColor={color.muted}
                  accessibilityLabel="Pairing code" autoCapitalize="none" autoCorrect={false} editable={!busy}
                />
                <Button kind="quiet" label="Connect with this code" disabled={busy || !code.trim()} onPress={() => void connect(code)} />
              </>
            ) : (
              <Button kind="quiet" label="Paste the code instead" onPress={() => setTyping(true)} />
            )}
          </Step>
        </View>
      </KeyboardAwareScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  board: { backgroundColor: color.baize, alignItems: 'center', paddingBottom: 28 },
  rail: { alignSelf: 'stretch', height: 12, backgroundColor: color.baizeDeep, borderBottomWidth: 1.5, borderBottomColor: color.baizeLight },
  name: { fontFamily: font.sign, fontSize: 46, lineHeight: 54, color: color.white, marginTop: 10 },
  promise: { fontFamily: font.regular, fontSize: 20, lineHeight: 26, color: color.baizeSoft, textAlign: 'center', maxWidth: 300 },
  camera: { alignSelf: 'stretch', height: 320, margin: 18, borderRadius: 6, overflow: 'hidden', backgroundColor: color.ink },
  steps: { padding: 20, paddingTop: 26, gap: 28 },
  step: { flexDirection: 'row', gap: 14 },
  number: { fontFamily: font.sign, fontSize: 30, lineHeight: 32, color: color.baize, width: 22 },
  stepBody: { flex: 1, gap: 12, paddingTop: 3 },
  text: { fontFamily: font.regular, fontSize: 19, lineHeight: 26, color: color.ink },
  small: { fontFamily: font.regular, fontSize: 16, lineHeight: 22, color: color.muted },
  command: { fontFamily: font.terminal, fontSize: 18, color: color.white, backgroundColor: color.ink, padding: 14, borderRadius: 6 },
  input: { minHeight: 50, borderWidth: 1.5, borderColor: color.muted, borderRadius: 6, paddingHorizontal: 14, fontSize: 16, fontFamily: font.terminal, color: color.ink, backgroundColor: color.white },
});
