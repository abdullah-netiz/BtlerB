import { FREE_ANSWER, isFinished, type Key, type Menu, type MenuOption, type Screen } from '@butler/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useButler } from '../../butler';
import { Markdown } from '../../reply';
import { terminalText } from '../../terminal';
import { color, font } from '../../theme';
import { Button, ErrorText, folderName, Header, Icon, IconButton, stateText, statusText } from '../../ui';

const KEY_BUTTONS: { key: Key; label: string; spoken?: string }[] = [
  { key: 'Enter', label: 'Enter' },
  { key: 'Up', label: '↑', spoken: 'Up' },
  { key: 'Down', label: '↓', spoken: 'Down' },
  { key: '1', label: '1' },
  { key: '2', label: '2' },
  { key: '3', label: '3' },
  { key: 'Escape', label: 'Esc' },
  { key: 'Tab', label: 'Tab' },
  { key: 'BTab', label: 'Change mode' },
];

/** The agent's question, with its answers as buttons. */
function Question({ menu, busy, onChoose }: { menu: Menu; busy: boolean; onChoose: (option: MenuOption) => void }) {
  return (
    <View style={styles.question} accessibilityLiveRegion="polite">
      <Text style={styles.questionText}>{menu.question}</Text>
      <ScrollView style={styles.answers} contentContainerStyle={styles.answersBody}>
        {menu.options.filter(({ label }) => !FREE_ANSWER.test(label)).map((option) => (
          <Pressable
            key={option.label} disabled={busy} onPress={() => onChoose(option)}
            accessibilityRole={option.checked === undefined ? 'button' : 'checkbox'} accessibilityState={{ checked: option.checked, disabled: busy }}
            style={({ pressed }) => [styles.answer, (pressed || busy) && { opacity: 0.6 }]}
          >
            {option.checked !== undefined && <Icon name={option.checked ? 'checkbox-marked' : 'checkbox-blank-outline'} size={24} color={color.baize} />}
            <View style={styles.fill}>
              <Text style={styles.answerText}>{option.label}</Text>
              {option.detail && <Text style={styles.answerDetail}>{option.detail}</Text>}
            </View>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

export default function TaskScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { tasks, status, call, onScreen } = useButler();
  const { bottom } = useSafeAreaInsets();
  const task = tasks?.find((candidate) => candidate.id === id);
  const online = status === 'online';
  const [screen, setScreen] = useState<Screen | null>(null);
  const [view, setView] = useState<'reply' | 'terminal' | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [ending, setEnding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const terminal = useRef<ComponentRef<typeof ScrollView>>(null);
  const atEnd = useRef(true);

  useEffect(() => {
    if (!online) return;
    const off = onScreen((changed, now) => changed === id && setScreen(now));
    call('watch', { id }).then(setScreen, (cause: Error) => setError(cause.message));
    return () => {
      off();
      call('watch', { id: null }).catch(() => {});
    };
  }, [id, online, call, onScreen]);

  if (!task) {
    return (
      <View style={styles.fill}>
        <Header title="Task" subtitle={online && tasks ? 'This task is no longer in the list' : statusText[status]} onBack={() => router.back()} />
      </View>
    );
  }

  const over = isFinished(task.state);
  // A finished turn is easiest to read as text. Anything else is best seen live.
  const hasReply = task.agent !== 'command' && task.state === 'idle' && task.detail !== '';
  const showing = hasReply ? (view ?? 'reply') : 'terminal';
  const menu = over ? null : (screen?.menu ?? null);
  const writable = !menu || menu.options.some(({ label }) => FREE_ANSWER.test(label));

  async function run(action: () => Promise<unknown>) {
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
  const send = () =>
    void run(async () => {
      await call('send', { id, text: message });
      setMessage('');
      setView(null);
    });
  const end = () =>
    void run(async () => {
      await call('stop', { id });
      setEnding(false);
    });

  return (
    <KeyboardAvoidingView behavior="padding" style={styles.fill}>
      <Header
        title={task.prompt || 'New conversation'}
        subtitle={online ? `${stateText[task.state]} in ${folderName(task.cwd)}` : statusText[status]}
        onBack={() => router.back()}
        right={over ? null : <IconButton icon="stop-circle-outline" label="End task" onPress={() => setEnding(true)} />}
      />
      {ending && !over && (
        <View style={styles.confirm}>
          <Text style={styles.text}>End this task? Work it has already saved stays on your computer.</Text>
          <View style={styles.confirmButtons}>
            <Button kind="danger" label="End task" busy={busy} disabled={!online} onPress={end} />
            <Button kind="quiet" label="Keep it" onPress={() => setEnding(false)} />
          </View>
        </View>
      )}
      {task.state === 'needs_input' && !menu && (
        <Text style={styles.needs} accessibilityLiveRegion="polite">
          {task.detail || 'It is waiting for you.'} Answer with the keys below.
        </Text>
      )}
      {hasReply && (
        <View style={styles.tabs} accessibilityRole="tablist">
          {(['reply', 'terminal'] as const).map((name) => (
            <Pressable key={name} onPress={() => setView(name)} accessibilityRole="tab" accessibilityState={{ selected: showing === name }} style={[styles.tab, showing === name && styles.tabSelected]}>
              <Text style={[styles.tabText, showing === name && { color: color.ink }]}>{name === 'reply' ? 'Reply' : 'Terminal'}</Text>
            </Pressable>
          ))}
        </View>
      )}
      {showing === 'reply' ? (
        <ScrollView key="reply" style={styles.fill} contentContainerStyle={styles.reply}>
          <Markdown text={task.detail} />
        </ScrollView>
      ) : (
        <ScrollView
          key="terminal" // a scroll view of its own, or the reply would open where the terminal was
          ref={terminal}
          style={styles.terminal}
          contentContainerStyle={styles.terminalBody}
          scrollEventThrottle={100}
          onScroll={({ nativeEvent: { contentOffset, contentSize, layoutMeasurement } }) => {
            atEnd.current = contentOffset.y + layoutMeasurement.height > contentSize.height - 40;
          }}
          // Follows new output, unless the user scrolled up to read.
          onLayout={() => atEnd.current && terminal.current?.scrollToEnd({ animated: false })}
          onContentSizeChange={() => atEnd.current && terminal.current?.scrollToEnd({ animated: false })}
        >
          <ScrollView horizontal>
            <Text style={styles.terminalText} selectable>
              {(screen && terminalText(screen)) ?? (over ? 'The terminal of this task is closed.' : 'Opening the terminal')}
            </Text>
          </ScrollView>
        </ScrollView>
      )}
      {!over && (
        <View style={[styles.controls, menu && styles.asking, { paddingBottom: bottom + 12 }]}>
          {menu && <Question menu={menu} busy={busy || !online} onChoose={({ label }) => void run(() => call('choose', { id, label }))} />}
          <ErrorText>{error}</ErrorText>
          {showing === 'terminal' && !menu && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.keys}>
              {KEY_BUTTONS.map(({ key, label, spoken }) => (
                <Pressable
                  key={key} disabled={!online} accessibilityRole="button" accessibilityLabel={spoken ?? label}
                  onPress={() => { setError(null); call('press', { id, key }).catch((cause: Error) => setError(cause.message)); }}
                  style={({ pressed }) => [styles.key, pressed && { backgroundColor: color.rule }]}
                >
                  <Text style={styles.keyText}>{label}</Text>
                </Pressable>
              ))}
            </ScrollView>
          )}
          {writable && <View style={styles.composer}>
            <TextInput
              style={styles.input} value={message} onChangeText={setMessage} multiline
              placeholder={menu ? 'Or write your own answer' : task.agent === 'command' ? 'Type into the terminal' : 'Tell it what to do next'} placeholderTextColor={color.muted} accessibilityLabel="Message"
            />
            <Pressable
              onPress={send} disabled={busy || !online || !message.trim()} accessibilityRole="button" accessibilityLabel="Send"
              style={[styles.send, (busy || !online || !message.trim()) && { opacity: 0.45 }]}
            >
              <Icon name="arrow-up" size={26} color={color.white} />
            </Pressable>
          </View>}
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  text: { fontFamily: font.regular, fontSize: 19, lineHeight: 27, color: color.ink },
  confirm: { padding: 16, gap: 12, borderBottomWidth: 1, borderBottomColor: color.rule },
  confirmButtons: { flexDirection: 'row', gap: 10 },
  needs: { fontFamily: font.medium, fontSize: 17, lineHeight: 23, color: color.ink, backgroundColor: color.brass, paddingHorizontal: 16, paddingVertical: 12 },
  asking: { paddingTop: 16, backgroundColor: color.brass },
  question: { gap: 10 },
  questionText: { fontFamily: font.sign, fontSize: 21, lineHeight: 26, color: color.ink },
  answers: { maxHeight: 290 },
  answersBody: { gap: 8 },
  answer: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingHorizontal: 16, paddingVertical: 11, borderRadius: 6, backgroundColor: color.white },
  answerText: { fontFamily: font.bold, fontSize: 18, lineHeight: 23, color: color.ink },
  answerDetail: { fontFamily: font.regular, fontSize: 16, lineHeight: 21, color: color.muted },
  tabs: { flexDirection: 'row', paddingHorizontal: 8, borderBottomWidth: 1, borderBottomColor: color.rule },
  tab: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 12, borderBottomWidth: 3, borderBottomColor: 'transparent' },
  tabSelected: { borderBottomColor: color.baize },
  tabText: { fontFamily: font.sign, fontSize: 18, color: color.muted },
  reply: { padding: 16 },
  terminal: { flex: 1, backgroundColor: color.ink },
  terminalBody: { padding: 12 },
  terminalText: { fontFamily: font.terminal, fontSize: 12, lineHeight: 17, color: '#DCE8E1' },
  controls: { paddingTop: 10, paddingHorizontal: 12, gap: 10 },
  keys: { gap: 6 },
  key: { minHeight: 46, minWidth: 46, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center', borderRadius: 6, borderWidth: 1.5, borderColor: color.rule, backgroundColor: color.white },
  keyText: { fontFamily: font.bold, fontSize: 17, color: color.ink },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  input: { flex: 1, minHeight: 50, maxHeight: 140, borderWidth: 1.5, borderColor: color.muted, borderRadius: 6, paddingHorizontal: 14, paddingVertical: 12, fontFamily: font.regular, fontSize: 18, color: color.ink, backgroundColor: color.white },
  send: { width: 50, height: 50, borderRadius: 25, backgroundColor: color.baize, alignItems: 'center', justifyContent: 'center' },
});
