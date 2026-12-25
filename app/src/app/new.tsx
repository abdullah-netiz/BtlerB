import type { Folder } from '@butler/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useButler } from '../butler';
import { color, font } from '../theme';
import { Button, ErrorText, folderName, Header, Icon } from '../ui';

const AGENTS = [
  { id: 'claude', label: 'Claude Code', hint: 'What should it do?' },
  { id: 'command', label: 'Terminal command', hint: 'npm test' },
] as const;

function Choice({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked: selected }} style={[styles.choice, selected && styles.selected]}>
      <Text style={[styles.choiceText, selected && { color: color.white }]}>{label}</Text>
    </Pressable>
  );
}

export default function New() {
  const { tasks, call } = useButler();
  const { bottom } = useSafeAreaInsets();
  const recent = [...new Set((tasks ?? []).map((task) => task.cwd))].slice(0, 6);
  const [cwd, setCwd] = useState<string | null>(recent[0] ?? null);
  const [folder, setFolder] = useState<Folder | null>(null);
  const [agent, setAgent] = useState<(typeof AGENTS)[number]>(AGENTS[0]);
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<void>) {
    setError(null);
    setBusy(true);
    try {
      await action();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const browse = (path?: string) => void run(async () => setFolder(await call('folders', path ? { path } : {})));
  const start = () =>
    void run(async () => {
      const task = await call('start', { agent: agent.id, prompt: prompt.trim(), cwd: cwd! });
      router.replace({ pathname: '/task/[id]', params: { id: task.id } });
    });

  if (folder) {
    return (
      <View style={styles.fill}>
        <Header title={folderName(folder.path)} subtitle={folder.path} onBack={() => setFolder(null)} />
        <ScrollView>
          {folder.parent && (
            <Pressable style={styles.folder} disabled={busy} onPress={() => browse(folder.parent!)}>
              <Icon name="arrow-up" size={24} color={color.baize} />
              <Text style={styles.folderText}>Up to {folderName(folder.parent)}</Text>
            </Pressable>
          )}
          {folder.folders.map((path) => (
            <Pressable key={path} style={styles.folder} disabled={busy} onPress={() => browse(path)}>
              <Icon name="folder-outline" size={24} color={color.baize} />
              <Text style={styles.folderText}>{folderName(path)}</Text>
            </Pressable>
          ))}
          {folder.folders.length === 0 && <Text style={[styles.label, styles.none]}>No folders inside this one.</Text>}
        </ScrollView>
        <View style={[styles.footer, { paddingBottom: bottom + 12 }]}>
          <ErrorText>{error}</ErrorText>
          <Button label={`Use ${folderName(folder.path)}`} onPress={() => { setCwd(folder.path); setFolder(null); }} />
        </View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView behavior="padding" style={styles.fill}>
      <Header title="New task" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <TextInput
          style={[styles.input, agent.id === 'command' && { fontFamily: font.terminal, fontSize: 16 }]}
          value={prompt} onChangeText={setPrompt} multiline autoFocus textAlignVertical="top"
          placeholder={agent.hint} placeholderTextColor={color.muted} accessibilityLabel="Task"
          autoCapitalize={agent.id === 'command' ? 'none' : 'sentences'} autoCorrect={agent.id !== 'command'}
        />
        <Text style={styles.label}>Folder</Text>
        <View style={styles.choices}>
          {[...new Set([...(cwd ? [cwd] : []), ...recent])].map((path) => (
            <Choice key={path} label={folderName(path)} selected={path === cwd} onPress={() => setCwd(path)} />
          ))}
          <Choice label="Browse" selected={false} onPress={() => browse(cwd ?? undefined)} />
        </View>
        {cwd && <Text style={styles.path}>{cwd}</Text>}
        <Text style={styles.label}>Run it with</Text>
        <View style={styles.choices} accessibilityRole="radiogroup">
          {AGENTS.map((option) => (
            <Choice key={option.id} label={option.label} selected={option === agent} onPress={() => setAgent(option)} />
          ))}
        </View>
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: bottom + 12 }]}>
        <ErrorText>{error}</ErrorText>
        <Button label="Start task" busy={busy} disabled={!cwd || !prompt.trim()} onPress={start} />
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  body: { padding: 16, gap: 10 },
  input: { minHeight: 150, borderWidth: 1.5, borderColor: color.muted, borderRadius: 6, padding: 14, fontFamily: font.regular, fontSize: 19, lineHeight: 26, color: color.ink, backgroundColor: color.white },
  label: { fontFamily: font.bold, fontSize: 18, color: color.ink, marginTop: 10 },
  none: { padding: 16 },
  path: { fontFamily: font.regular, fontSize: 16, color: color.muted },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: { minHeight: 46, justifyContent: 'center', paddingHorizontal: 16, borderRadius: 23, borderWidth: 1.5, borderColor: color.baize },
  selected: { backgroundColor: color.baize },
  choiceText: { fontFamily: font.medium, fontSize: 17, color: color.baize },
  folder: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, minHeight: 54, borderBottomWidth: 1, borderBottomColor: color.rule },
  folderText: { flex: 1, fontFamily: font.medium, fontSize: 18, color: color.ink },
  footer: { paddingHorizontal: 16, paddingTop: 12, gap: 10 },
});
