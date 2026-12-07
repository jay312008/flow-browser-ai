import React, { useState } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { AgentJob, JobMode } from '../types';

interface Props {
  visible: boolean;
  onClose: () => void;
  activeJob: AgentJob | null;
  onStartTask: (prompt: string, mode: JobMode, targetDurationSec: number) => Promise<void>;
  onCancelJob: (jobId: string) => Promise<void>;
  hasNvidiaKey: boolean;
}

export const AgentBottomSheet: React.FC<Props> = ({
  visible,
  onClose,
  activeJob,
  onStartTask,
  onCancelJob,
  hasNvidiaKey,
}) => {
  const [mode, setMode] = useState<JobMode>('flow_continuity');
  const [prompt, setPrompt] = useState('');
  const [durationSec, setDurationSec] = useState(60);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    if (!prompt.trim() || submitting) return;
    setSubmitting(true);
    try {
      await onStartTask(prompt.trim(), mode, durationSec);
      setPrompt('');
    } finally {
      setSubmitting(false);
    }
  };

  const isRunning = activeJob?.status === 'running';

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.overlay}
      >
        <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={onClose} />

        <View style={styles.sheet}>
          <View style={styles.handle} />

          <View style={styles.header}>
            <Text style={styles.title}>AI Browser Agent</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Text style={styles.closeText}>Close</Text>
            </TouchableOpacity>
          </View>

          {!hasNvidiaKey && (
            <View style={styles.warningBox}>
              <Text style={styles.warningText}>
                Add your NVIDIA API key in the Settings tab to activate the AI agent.
              </Text>
            </View>
          )}

          {/* Mode Toggle */}
          <View style={styles.modeRow}>
            <TouchableOpacity
              style={[styles.modeBtn, mode === 'flow_continuity' && styles.modeBtnActive]}
              onPress={() => setMode('flow_continuity')}
            >
              <Text
                style={[styles.modeText, mode === 'flow_continuity' && styles.modeTextActive]}
              >
                Google Flow Video
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.modeBtn, mode === 'general' && styles.modeBtnActive]}
              onPress={() => setMode('general')}
            >
              <Text style={[styles.modeText, mode === 'general' && styles.modeTextActive]}>
                Any Web Task
              </Text>
            </TouchableOpacity>
          </View>

          {mode === 'flow_continuity' && (
            <View style={styles.durationRow}>
              <Text style={styles.durationLabel}>Target Length:</Text>
              {[16, 32, 60].map((sec) => (
                <TouchableOpacity
                  key={sec}
                  style={[styles.durChip, durationSec === sec && styles.durChipActive]}
                  onPress={() => setDurationSec(sec)}
                >
                  <Text
                    style={[
                      styles.durChipText,
                      durationSec === sec && styles.durChipTextActive,
                    ]}
                  >
                    {sec}s
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          {/* Live Job Feed */}
          <ScrollView style={styles.feed} contentContainerStyle={styles.feedContent}>
            {activeJob ? (
              <>
                <View style={styles.statusCard}>
                  <View style={styles.statusHeader}>
                    <Text style={styles.statusBadge}>{activeJob.status.toUpperCase()}</Text>
                    {activeJob.clipCount ? (
                      <Text style={styles.clipProgress}>
                        Clip {activeJob.currentClip || 1} / {activeJob.clipCount}
                      </Text>
                    ) : null}
                  </View>
                  <Text style={styles.stageText}>{activeJob.stage}</Text>
                  <Text style={styles.bgHint}>
                    Running on cloud browser — safe to lock your phone or switch apps.
                  </Text>
                  {isRunning && (
                    <TouchableOpacity
                      style={styles.cancelBtn}
                      onPress={() => onCancelJob(activeJob.id)}
                    >
                      <Text style={styles.cancelBtnText}>Stop Job</Text>
                    </TouchableOpacity>
                  )}
                </View>

                {activeJob.logs.map((item, idx) => (
                  <View key={`${item.timestamp}-${idx}`} style={styles.logRow}>
                    <Text
                      style={[
                        styles.logText,
                        item.level === 'error' && styles.logError,
                        item.level === 'success' && styles.logSuccess,
                        item.level === 'action' && styles.logAction,
                      ]}
                    >
                      • {item.message}
                    </Text>
                  </View>
                ))}
              </>
            ) : (
              <Text style={styles.emptyFeed}>
                Tell the AI what to do. In Google Flow mode, it automatically generates clips,
                extracts each clip&apos;s exact last frame, feeds it into the next clip for
                continuity, and stitches the final MP4 in the background.
              </Text>
            )}
          </ScrollView>

          {/* Prompt Input */}
          <View style={styles.inputRow}>
            <TextInput
              style={styles.input}
              placeholder={
                mode === 'flow_continuity'
                  ? 'e.g. 1-min UGC ad for a skincare serum, sunny bathroom...'
                  : 'e.g. Open YouTube and search for...'
              }
              placeholderTextColor="#71717a"
              value={prompt}
              onChangeText={setPrompt}
              multiline
            />
            <TouchableOpacity
              style={[
                styles.sendBtn,
                (!prompt.trim() || !hasNvidiaKey || submitting) && styles.sendBtnDisabled,
              ]}
              onPress={handleSubmit}
              disabled={!prompt.trim() || !hasNvidiaKey || submitting}
            >
              <Text style={styles.sendText}>{submitting ? '...' : 'Run'}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: {
    backgroundColor: '#121216',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 16,
    paddingBottom: 24,
    paddingTop: 10,
    maxHeight: '78%',
    borderTopWidth: 1,
    borderColor: '#27272a',
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#3f3f46',
    alignSelf: 'center',
    marginBottom: 10,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  title: { color: '#fafafa', fontSize: 17, fontWeight: '700' },
  closeBtn: { paddingHorizontal: 10, paddingVertical: 4 },
  closeText: { color: '#a1a1aa', fontSize: 14 },
  warningBox: {
    backgroundColor: '#3f1d1d',
    borderRadius: 10,
    padding: 10,
    marginBottom: 10,
  },
  warningText: { color: '#fca5a5', fontSize: 12 },
  modeRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  modeBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#1e1e24',
    alignItems: 'center',
  },
  modeBtnActive: { backgroundColor: '#2563eb' },
  modeText: { color: '#a1a1aa', fontSize: 13, fontWeight: '600' },
  modeTextActive: { color: '#ffffff' },
  durationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  durationLabel: { color: '#a1a1aa', fontSize: 12 },
  durChip: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: '#1e1e24',
  },
  durChipActive: { backgroundColor: '#1d4ed8' },
  durChipText: { color: '#a1a1aa', fontSize: 12, fontWeight: '600' },
  durChipTextActive: { color: '#fff' },
  feed: { maxHeight: 240, marginBottom: 12 },
  feedContent: { gap: 6 },
  emptyFeed: { color: '#71717a', fontSize: 13, lineHeight: 19, paddingVertical: 8 },
  statusCard: {
    backgroundColor: '#1b1b22',
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#27272a',
  },
  statusHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  statusBadge: { color: '#60a5fa', fontSize: 11, fontWeight: '700' },
  clipProgress: { color: '#e4e4e7', fontSize: 12, fontWeight: '600' },
  stageText: { color: '#fafafa', fontSize: 14, fontWeight: '600', marginBottom: 4 },
  bgHint: { color: '#71717a', fontSize: 11 },
  cancelBtn: {
    marginTop: 8,
    alignSelf: 'flex-start',
    backgroundColor: '#7f1d1d',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
  },
  cancelBtnText: { color: '#fecaca', fontSize: 12, fontWeight: '600' },
  logRow: { paddingVertical: 2 },
  logText: { color: '#d4d4d8', fontSize: 12, lineHeight: 17 },
  logError: { color: '#f87171' },
  logSuccess: { color: '#4ade80' },
  logAction: { color: '#93c5fd' },
  inputRow: { flexDirection: 'row', gap: 8, alignItems: 'flex-end' },
  input: {
    flex: 1,
    backgroundColor: '#1e1e24',
    color: '#fafafa',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    maxHeight: 90,
  },
  sendBtn: {
    backgroundColor: '#2563eb',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  sendBtnDisabled: { opacity: 0.4 },
  sendText: { color: '#fff', fontWeight: '700', fontSize: 14 },
});
