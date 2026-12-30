import { isFinished, type Status, type Task, type TaskState } from '@butler/shared';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, SectionList, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BellBoard } from '../board';
import { useButler } from '../butler';
import { parseBlocks, parseInline } from '../markdown';
import { color, font } from '../theme';
import { ago, Button, ErrorText, folderName, Icon, IconButton, statusText } from '../ui';

const SECTIONS: { title: string; states: TaskState[] }[] = [
  { title: 'Waiting for your answer', states: ['needs_input'] },
  { title: 'Done, ready for more', states: ['idle'] },
  { title: 'At work', states: ['starting', 'working'] },
  { title: 'Earlier', states: ['exited', 'stopped'] },
];

const IDEAS = [
  'Run the tests and fix whatever is broken',
  'Explain what this project does, in simple words',
  'Find one thing worth improving here and do it',
];

const HELP: Partial<Record<Status, string[]>> = {
  'computer-offline': ['Is the computer on, awake and plugged in?', 'Is someone logged in? A locked screen is fine.', 'On the computer, run “butler doctor”.'],
  'relay-offline': ['Does this phone have internet?', 'Is the computer on, awake and online?', 'On the computer, run “butler doctor”.'],
};

function headline(tasks: Task[]): string {
  const count = (...states: TaskState[]) => tasks.filter(({ state }) => states.includes(state)).length;
  const waiting = count('needs_input');
  if (waiting) return waiting === 1 ? 'You are needed' : `You are needed in ${waiting} places`;
  const working = count('working', 'starting');
  if (working) return working === 1 ? 'One task at work' : `${working} tasks at work`;
  return count('idle') ? 'All done for now' : 'All quiet';
}

/** The first line of a reply, without its Markdown. */
function preview(text: string): string {
  const block = parseBlocks(text).find(({ type }) => type === 'text' || type === 'item' || type === 'heading');
  return block && 'text' in block ? parseInline(block.text).map((part) => part.text).join('').replace(/\s+/g, ' ') : '';
}

function Row({ task }: { task: Task }) {
  const waiting = task.state === 'needs_input';
  const over = isFinished(task.state);
  const line = task.exitCode ? `Ended with error ${task.exitCode}` : waiting ? task.detail : task.state === 'idle' ? preview(task.detail) : '';
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/task/[id]', params: { id: task.id } })}
      accessibilityRole="button"
      style={({ pressed }) => [styles.row, waiting && styles.waiting, pressed && { opacity: 0.7 }]}
    >
      <View style={styles.rowText}>
        <Text style={[styles.prompt, over && styles.over]} numberOfLines={over ? 1 : 2}>{task.prompt || 'New conversation'}</Text>
        {line !== '' && <Text style={[styles.line, waiting && styles.question]} numberOfLines={2}>{line}</Text>}
        <Text style={styles.meta} numberOfLines={1}>{folderName(task.cwd)}, {ago(task.updatedAt)}</Text>
      </View>
      <Icon name="chevron-right" size={24} color={waiting ? color.brassDeep : color.baizeSoft} />
    </Pressable>
  );
}

export default function Board() {
  const { computer, status, tasks, clear, forget } = useButler();
  const { top, bottom } = useSafeAreaInsets();
  const [menu, setMenu] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 30_000); // keeps "5 min ago" true
    return () => clearInterval(timer);
  }, []);

  const online = status === 'online';
  const all = tasks ?? [];
  const running = all.filter(({ state }) => !isFinished(state)).sort((a, b) => a.createdAt - b.createdAt);
  const sections = SECTIONS.map(({ title, states }) => ({
    title,
    data: all.filter(({ state }) => states.includes(state)).sort((a, b) => b.updatedAt - a.updatedAt),
  })).filter(({ data }) => data.length > 0);
  const help = !online ? HELP[status] : undefined;

  return (
    <View style={styles.fill}>
      <View style={[styles.board, { paddingTop: top + 10 }]}>
        <View style={styles.sign}>
          <View style={styles.fill}>
            <Text style={styles.computer} numberOfLines={1}>{computer?.computer ?? ''}</Text>
            <Text style={styles.headline} accessibilityRole="header" accessibilityLiveRegion="polite">
              {online && tasks ? headline(tasks) : status === 'computer-offline' ? 'Computer offline' : status === 'relay-offline' ? 'No connection' : status === 'rejected' ? 'Phone removed' : 'Connecting'}
            </Text>
          </View>
          <IconButton icon={menu ? 'close' : 'cog-outline'} label={menu ? 'Close settings' : 'Settings'} onPress={() => setMenu(!menu)} />
        </View>
        <BellBoard tasks={online ? running : []} />
      </View>
      {(menu || status === 'rejected') && (
        <View style={styles.menu}>
          <Text style={styles.line}>
            {status === 'rejected' ? statusText.rejected : 'Disconnecting removes the key from this phone. To block a lost phone, run “butler unpair” on your computer.'}
          </Text>
          <Button kind="quiet" label="Disconnect this computer" onPress={() => void forget()} />
          <Text style={styles.meta}>Butler {Constants.expoConfig?.version}</Text>
        </View>
      )}
      {help && (
        <View style={styles.help} accessibilityLiveRegion="polite">
          <Text style={styles.line}>Trying again by itself. Meanwhile, check:</Text>
          {help.map((text) => <Text key={text} style={styles.check}>{text}</Text>)}
        </View>
      )}
      <SectionList
        sections={sections}
        keyExtractor={(task) => task.id}
        renderItem={({ item }) => <Row task={item} />}
        renderSectionHeader={({ section }) => (
          <View style={styles.sectionHead}>
            <Text style={styles.section} accessibilityRole="header">{section.title}</Text>
            {section.title === 'Earlier' && online && (
              <Pressable onPress={() => { setError(null); clear().catch((cause: Error) => setError(cause.message)); }} accessibilityRole="button" hitSlop={12}>
                <Text style={styles.clear}>Clear</Text>
              </Pressable>
            )}
          </View>
        )}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          tasks ? (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>What can Butler do for you?</Text>
              <Text style={styles.emptyText}>Give it a job in one of your projects, then put your phone away. A bell rings here when it needs you.</Text>
              <Text style={[styles.section, styles.ideas]}>Try one of these</Text>
              {IDEAS.map((prompt) => (
                <Pressable
                  key={prompt} disabled={!online} accessibilityRole="button" onPress={() => router.push({ pathname: '/new', params: { prompt } })}
                  style={({ pressed }) => [styles.idea, pressed && { opacity: 0.6 }]}
                >
                  <Text style={styles.ideaText}>{prompt}</Text>
                  <Icon name="chevron-right" size={24} color={color.baizeSoft} />
                </Pressable>
              ))}
            </View>
          ) : undefined
        }
      />
      <View style={[styles.footer, { paddingBottom: bottom + 12 }]}>
        <ErrorText>{error}</ErrorText>
        <Button label="New task" disabled={!online} onPress={() => router.push('/new')} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  board: { backgroundColor: color.baize },
  sign: { flexDirection: 'row', alignItems: 'center', paddingLeft: 18, paddingRight: 10, paddingBottom: 14 },
  computer: { fontFamily: font.regular, fontSize: 17, lineHeight: 21, color: color.baizeSoft },
  headline: { fontFamily: font.sign, fontSize: 32, lineHeight: 38, color: color.white },
  list: { flexGrow: 1, paddingBottom: 16 },
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingHorizontal: 18, paddingTop: 20, paddingBottom: 4 },
  section: { fontFamily: font.sign, fontSize: 19, color: color.baize },
  clear: { fontFamily: font.bold, fontSize: 16, color: color.baize },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 18, paddingRight: 10, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: color.rule },
  waiting: { backgroundColor: color.brassSoft, borderBottomColor: color.brass },
  rowText: { flex: 1, gap: 3 },
  prompt: { fontFamily: font.bold, fontSize: 19, lineHeight: 24, color: color.ink },
  over: { fontFamily: font.regular, color: color.muted },
  line: { fontFamily: font.regular, fontSize: 17, lineHeight: 23, color: color.ink },
  question: { fontFamily: font.medium },
  meta: { fontFamily: font.regular, fontSize: 15, lineHeight: 20, color: color.muted },
  menu: { padding: 18, gap: 12, borderBottomWidth: 1, borderBottomColor: color.rule },
  help: { padding: 18, gap: 8, backgroundColor: color.white, borderBottomWidth: 1, borderBottomColor: color.rule },
  check: { fontFamily: font.medium, fontSize: 17, lineHeight: 23, color: color.ink, paddingLeft: 12, borderLeftWidth: 3, borderLeftColor: color.baizeSoft },
  empty: { paddingHorizontal: 18, paddingTop: 36, gap: 8 },
  emptyTitle: { fontFamily: font.sign, fontSize: 25, lineHeight: 31, color: color.ink },
  emptyText: { fontFamily: font.regular, fontSize: 18, lineHeight: 26, color: color.muted },
  ideas: { marginTop: 22 },
  idea: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingVertical: 10, gap: 10, borderTopWidth: 1, borderTopColor: color.rule },
  ideaText: { flex: 1, fontFamily: font.medium, fontSize: 18, lineHeight: 24, color: color.ink },
  footer: { paddingHorizontal: 16, paddingTop: 12, gap: 8 },
});
