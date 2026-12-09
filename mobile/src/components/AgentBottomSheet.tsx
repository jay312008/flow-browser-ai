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
  Image,
} from 'react-native';
import { JobMode, JobStepLog } from '../types';

interface Props {
  visible: boolean;
  onClose: () => void;
  onOpenSettings: () => void;
  hasNvidiaKey: boolean;
  activeModelName: string;
  isRunning: boolean;
  stage: string;
  logs: JobStepLog[];
  capturedFrameUri: string | null;
  onRunPrompt: (prompt: string, mode: JobMode, durationSec: number) => void;
  onStop: () => void;
  onCaptureLastFrame: () => void;
}

export const AgentBottomSheet: React.FC<Props> = ({
  visible,
  onClose,
  onOpenSettings,
  hasNvidiaKey,
  activeModelName,
  isRunning,
  stage,
  logs,
  capturedFrameUri,
  onRunPrompt,
  onStop,
  onCaptureLastFrame,
}) => {
  const [mode, setMode] = useState<JobMode>('flow_continuity');
  const [prompt, setPrompt] = useState('');
  const [durationSec, setDurationSec] = useState(60);

  const shortModel = activeModelName
    ? activeModelName.split('/').pop()?.slice(0, 20) || 'NVIDIA'
    : 'No Key';

  const handleSend = () => {
    if (!prompt.trim() || isRunning) return;
    onRunPrompt(prompt.trim(), mode, durationSec);
    setPrompt('');
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.overlay}
      >
        <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={onClose} />

        <View style={styles.sheet}>
          <View style={styles.handle} />

          {/* Header matching mockup */}
          <View style={styles.header}>
            <Text style={styles.title}>Flow AI Agent</Text>
            <TouchableOpacity style={styles.modelPill} onPress={onOpenSettings}>
              <View style={[styles.statusDot, hasNvidiaKey ? styles.dotReady : styles.dotOff]} />
              <Text style={styles.modelPillText}>
                {hasNvidiaKey ? `${shortModel} • Ready` : 'Add NVIDIA Key'}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Segmented Mode Pill */}
          <View style={styles.segmentedWrap}>
            <TouchableOpacity
              style={[styles.segBtn, mode === 'flow_continuity' && styles.segBtnActive]}
              onPress={() => setMode('flow_continuity')}
            >
              <Text
                style={[styles.segText, mode === 'flow_continuity' && styles.segTextActive]}
              >
                Flow Video
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.segBtn, mode === 'general' && styles.segBtnActive]}
              onPress={() => setMode('general')}
            >
              <Text style={[styles.segText, mode === 'general' && styles.segTextActive]}>
                Web Task
              </Text>
            </TouchableOpacity>
          </View>

          {/* Prompt Input Box with circular indigo Send button */}
          <View style={styles.promptBox}>
            <TextInput
              style={styles.promptInput}
              placeholder={
                mode === 'flow_continuity'
                  ? 'Generate a 1-min UGC ad in Google Flow...'
                  : 'Tell the AI what to do on this page...'
              }
              placeholderTextColor="#6B7280"
              value={prompt}
              onChangeText={setPrompt}
              multiline
            />
            <TouchableOpacity
              style={[
                styles.sendCircle,
                (!prompt.trim() || !hasNvidiaKey || isRunning) && styles.sendDisabled,
              ]}
              onPress={handleSend}
              disabled={!prompt.trim() || !hasNvidiaKey || isRunning}
            >
              <Text style={styles.sendIcon}>➤</Text>
            </TouchableOpacity>
          </View>

          {/* Quick Action Chips */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.chipsRow}
            contentContainerStyle={styles.chipsContent}
          >
            {mode === 'flow_continuity' &&
              [16, 32, 60].map((sec) => (
                <TouchableOpacity
                  key={sec}
                  style={[styles.chip, durationSec === sec && styles.chipActive]}
                  onPress={() => setDurationSec(sec)}
                >
                  <Text style={[styles.chipText, durationSec === sec && styles.chipTextActive]}>
                    Duration: {sec}s
                  </Text>
                </TouchableOpacity>
              ))}
            <TouchableOpacity style={styles.chip} onPress={onCaptureLastFrame}>
              <Text style={styles.chipText}>Capture Last Frame</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.chip} onPress={onOpenSettings}>
              <Text style={styles.chipText}>Settings</Text>
            </TouchableOpacity>
          </ScrollView>

          {/* Live Execution Status & Logs */}
          {(isRunning || logs.length > 0 || capturedFrameUri) && (
            <View style={styles.logPanel}>
              <View style={styles.logHeader}>
                <Text style={styles.stageLabel}>
                  {isRunning ? `● ${stage}` : stage || 'Activity Log'}
                </Text>
                {isRunning && (
                  <TouchableOpacity style={styles.stopBtn} onPress={onStop}>
                    <Text style={styles.stopText}>Stop</Text>
                  </TouchableOpacity>
                )}
              </View>

              {capturedFrameUri && (
                <View style={styles.framePreviewRow}>
                  <Image source={{ uri: capturedFrameUri }} style={styles.frameThumb} />
                  <Text style={styles.frameCaption}>
                    Last frame captured for seamless next-clip continuity
                  </Text>
                </View>
              )}

              <ScrollView style={styles.logScroll}>
                {logs.map((l, i) => (
                  <Text
                    key={`${l.timestamp}-${i}`}
                    style={[
                      styles.logLine,
                      l.level === 'error' && styles.logError,
                      l.level === 'success' && styles.logSuccess,
                      l.level === 'action' && styles.logAction,
                    ]}
                  >
                    • {l.message}
                  </Text>
                ))}
              </ScrollView>
            </View>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { flex: 1, backgroundColor: 'rgba(5, 7, 12, 0.55)' },
  sheet: {
    backgroundColor: '#13161F',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 26,
    borderTopWidth: 1,
    borderColor: '#262B3D',
    maxHeight: '80%',
  },
  handle: {
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#374151',
    alignSelf: 'center',
    marginBottom: 14,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  title: { color: '#F9FAFB', fontSize: 19, fontWeight: '700', letterSpacing: -0.3 },
  modelPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1A1E2B',
    borderWidth: 1,
    borderColor: '#2B3147',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    gap: 6,
  },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  dotReady: { backgroundColor: '#22C55E' },
  dotOff: { backgroundColor: '#F59E0B' },
  modelPillText: { color: '#D1D5DB', fontSize: 12, fontWeight: '500' },
  segmentedWrap: {
    flexDirection: 'row',
    backgroundColor: '#1A1E2B',
    borderRadius: 999,
    padding: 4,
    borderWidth: 1,
    borderColor: '#262B3D',
    marginBottom: 14,
  },
  segBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 999,
    alignItems: 'center',
  },
  segBtnActive: {
    backgroundColor: '#5B50F6',
  },
  segText: { color: '#9CA3AF', fontSize: 14, fontWeight: '600' },
  segTextActive: { color: '#FFFFFF' },
  promptBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0E1118',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#262B3D',
    paddingLeft: 14,
    paddingRight: 8,
    paddingVertical: 8,
    marginBottom: 12,
    gap: 8,
  },
  promptInput: {
    flex: 1,
    color: '#F3F4F6',
    fontSize: 14,
    maxHeight: 84,
    paddingVertical: 4,
  },
  sendCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#5B50F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendDisabled: { opacity: 0.35 },
  sendIcon: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  chipsRow: { marginBottom: 10 },
  chipsContent: { gap: 8, paddingRight: 8 },
  chip: {
    backgroundColor: '#1A1E2B',
    borderWidth: 1,
    borderColor: '#2B3147',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  chipActive: {
    backgroundColor: 'rgba(91, 80, 246, 0.22)',
    borderColor: '#6366F1',
  },
  chipText: { color: '#9CA3AF', fontSize: 12, fontWeight: '500' },
  chipTextActive: { color: '#C7D2FE', fontWeight: '600' },
  logPanel: {
    backgroundColor: '#0E1118',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#262B3D',
    padding: 12,
    maxHeight: 200,
  },
  logHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  stageLabel: { color: '#A5B4FC', fontSize: 12, fontWeight: '700', flex: 1 },
  stopBtn: {
    backgroundColor: '#7F1D1D',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  stopText: { color: '#FECACA', fontSize: 11, fontWeight: '700' },
  framePreviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 8,
    backgroundColor: '#161A26',
    padding: 6,
    borderRadius: 10,
  },
  frameThumb: { width: 64, height: 36, borderRadius: 6, backgroundColor: '#000' },
  frameCaption: { color: '#9CA3AF', fontSize: 11, flex: 1 },
  logScroll: { maxHeight: 120 },
  logLine: { color: '#D1D5DB', fontSize: 12, lineHeight: 18, marginBottom: 2 },
  logError: { color: '#F87171' },
  logSuccess: { color: '#4ADE80' },
  logAction: { color: '#93C5FD' },
});
