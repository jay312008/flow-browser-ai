import React, { useEffect, useRef, useState } from 'react';
import {
  SafeAreaView,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Modal,
  ScrollView,
  Platform,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { WebView, WebViewMessageEvent, WebViewNavigation } from 'react-native-webview';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AgentBottomSheet } from './src/components/AgentBottomSheet';
import { SettingsModal } from './src/components/SettingsModal';
import { DiscoveredModel, JobMode, JobStepLog } from './src/types';
import { callNvidiaChat, discoverNvidiaModels } from './src/services/NvidiaService';
import {
  SNAPSHOT_SCRIPT,
  buildClickScript,
  buildTypeScript,
  buildScrollScript,
  CAPTURE_LAST_FRAME_SCRIPT,
} from './src/services/WebViewBridge';

const CHROME_MOBILE_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

interface BrowserTab {
  id: string;
  title: string;
  url: string;
}

const QUICK_SITES = [
  { label: 'Google Flow', url: 'https://labs.google/fx/tools/flow' },
  { label: 'Google', url: 'https://www.google.com' },
  { label: 'YouTube', url: 'https://m.youtube.com' },
  { label: 'Gmail', url: 'https://mail.google.com' },
];

function normalizeUrlOrSearch(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return 'https://www.google.com';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.includes('.') && !trimmed.includes(' ')) {
    return `https://${trimmed}`;
  }
  return `https://www.google.com/search?q=${encodeURIComponent(trimmed)}`;
}

export default function App() {
  const webViewRef = useRef<WebView | null>(null);
  const snapshotResolverRef = useRef<((snap: any) => void) | null>(null);
  const stopFlagRef = useRef(false);

  const [tabs, setTabs] = useState<BrowserTab[]>([
    { id: 'tab-1', title: 'Google Flow', url: 'https://labs.google/fx/tools/flow' },
  ]);
  const [activeTabId, setActiveTabId] = useState('tab-1');
  const activeTab = tabs.find((t) => t.id === activeTabId) || tabs[0];

  const [urlInput, setUrlInput] = useState(activeTab.url);
  const [canGoBack, setCanGoBack] = useState(false);
  const [canGoForward, setCanGoForward] = useState(false);
  const [loadProgress, setLoadProgress] = useState(0);

  const [agentOpen, setAgentOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [tabsOpen, setTabsOpen] = useState(false);

  // NVIDIA AI State (persisted on-device via AsyncStorage)
  const [apiKey, setApiKey] = useState('');
  const [models, setModels] = useState<DiscoveredModel[]>([]);
  const [plannerModel, setPlannerModel] = useState('');
  const [visionModel, setVisionModel] = useState('');

  // Live Agent State
  const [isRunning, setIsRunning] = useState(false);
  const [stage, setStage] = useState('');
  const [logs, setLogs] = useState<JobStepLog[]>([]);
  const [capturedFrameUri, setCapturedFrameUri] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const savedKey = await AsyncStorage.getItem('nvidia_api_key');
        const savedPlanner = await AsyncStorage.getItem('nvidia_planner_model');
        const savedVision = await AsyncStorage.getItem('nvidia_vision_model');
        const savedModels = await AsyncStorage.getItem('nvidia_models');
        if (savedKey) setApiKey(savedKey);
        if (savedPlanner) setPlannerModel(savedPlanner);
        if (savedVision) setVisionModel(savedVision);
        if (savedModels) setModels(JSON.parse(savedModels));
      } catch {
        // Ignore storage errors
      }
    })();
  }, []);

  const addLog = (message: string, level: JobStepLog['level'] = 'info') => {
    setLogs((prev) => [{ timestamp: new Date().toISOString(), message, level }, ...prev]);
  };

  const handleDiscoverAndSave = async (key: string) => {
    const { models: found, defaultPlanner, defaultVision } = await discoverNvidiaModels(key);
    setApiKey(key);
    setModels(found);
    setPlannerModel(defaultPlanner);
    setVisionModel(defaultVision);
    await AsyncStorage.setItem('nvidia_api_key', key);
    await AsyncStorage.setItem('nvidia_planner_model', defaultPlanner);
    await AsyncStorage.setItem('nvidia_vision_model', defaultVision);
    await AsyncStorage.setItem('nvidia_models', JSON.stringify(found));
  };

  const handleSelectModels = async (planner: string, vision: string) => {
    setPlannerModel(planner);
    setVisionModel(vision);
    await AsyncStorage.setItem('nvidia_planner_model', planner);
    await AsyncStorage.setItem('nvidia_vision_model', vision);
  };

  const navigateCurrentTab = (raw: string) => {
    const nextUrl = normalizeUrlOrSearch(raw);
    setUrlInput(nextUrl);
    setTabs((prev) =>
      prev.map((t) => (t.id === activeTab.id ? { ...t, url: nextUrl } : t))
    );
  };

  const handleNavStateChange = (nav: WebViewNavigation) => {
    setCanGoBack(nav.canGoBack);
    setCanGoForward(nav.canGoForward);
    if (nav.url) {
      setUrlInput(nav.url);
      setTabs((prev) =>
        prev.map((t) =>
          t.id === activeTab.id
            ? { ...t, url: nav.url, title: nav.title || t.title }
            : t
        )
      );
    }
  };

  const requestPageSnapshot = (): Promise<any> => {
    return new Promise((resolve) => {
      snapshotResolverRef.current = resolve;
      webViewRef.current?.injectJavaScript(SNAPSHOT_SCRIPT);
      setTimeout(() => {
        if (snapshotResolverRef.current) {
          snapshotResolverRef.current(null);
          snapshotResolverRef.current = null;
        }
      }, 4000);
    });
  };

  const handleWebViewMessage = (event: WebViewMessageEvent) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data);
      if (msg.type === 'snapshot' && snapshotResolverRef.current) {
        snapshotResolverRef.current(msg);
        snapshotResolverRef.current = null;
      } else if (msg.type === 'last_frame') {
        if (msg.ok && msg.dataUrl) {
          setCapturedFrameUri(msg.dataUrl);
          addLog(
            `Captured exact last frame (${Number(msg.duration || 0).toFixed(1)}s video).`,
            'success'
          );
        } else {
          addLog(`Could not capture last frame: ${msg.error || 'No video found'}`, 'warn');
        }
      }
    } catch {
      // Ignore non-JSON messages
    }
  };

  const handleRunPrompt = async (prompt: string, mode: JobMode, durationSec: number) => {
    if (!apiKey || !plannerModel) {
      setSettingsOpen(true);
      return;
    }

    stopFlagRef.current = false;
    setIsRunning(true);
    setLogs([]);
    setStage(mode === 'flow_continuity' ? 'Planning Flow storyboard...' : 'Inspecting page...');
    addLog(`Goal: "${prompt}"`, 'info');

    try {
      const maxSteps = mode === 'flow_continuity' ? 12 : 8;
      const history: string[] = [];

      for (let step = 1; step <= maxSteps; step++) {
        if (stopFlagRef.current) {
          addLog('Stopped by user.', 'warn');
          break;
        }

        setStage(`Step ${step}/${maxSteps}: Reading page...`);
        const snap = await requestPageSnapshot();
        if (!snap) {
          addLog('Page did not respond to DOM snapshot.', 'warn');
          break;
        }

        const elementsText = (snap.elements || [])
          .map(
            (el: any) =>
              `[${el.index}] <${el.tag}> text="${el.text}" aria="${el.ariaLabel}" placeholder="${el.placeholder}"`
          )
          .join('\n');

        const systemPrompt = `You control a real mobile Chrome browser. Reply ONLY with JSON (no markdown):
{"thought":"brief reason","action":"click"|"type"|"navigate"|"scroll"|"wait"|"capture_last_frame"|"done","elementIndex":0,"text":"","url":"","deltaY":400,"summary":""}`;

        const userPrompt = `Mode: ${mode === 'flow_continuity' ? `Google Flow continuous video (${durationSec}s)` : 'General Web Task'}
Goal: ${prompt}
Current URL: ${snap.url}
Page Title: ${snap.title}
Videos on page: ${(snap.videos || []).length}
History: ${history.slice(-4).join(' | ') || 'None'}
Elements:
${elementsText || '(none)'}`;

        setStage(`Step ${step}/${maxSteps}: Thinking...`);
        const raw = await callNvidiaChat(apiKey, plannerModel, [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ]);

        const first = raw.indexOf('{');
        const last = raw.lastIndexOf('}');
        const action = JSON.parse(first >= 0 && last > first ? raw.slice(first, last + 1) : raw);

        addLog(`${action.thought || action.action} → ${action.action}`, 'action');
        history.push(`${action.action}(${action.thought || ''})`);

        if (action.action === 'done') {
          addLog(action.summary || 'Task finished!', 'success');
          setStage('Completed');
          break;
        } else if (action.action === 'navigate' && action.url) {
          navigateCurrentTab(action.url);
        } else if (action.action === 'click' && action.elementIndex !== undefined) {
          webViewRef.current?.injectJavaScript(buildClickScript(action.elementIndex));
        } else if (action.action === 'type' && action.elementIndex !== undefined) {
          webViewRef.current?.injectJavaScript(
            buildTypeScript(action.elementIndex, action.text || '')
          );
        } else if (action.action === 'scroll') {
          webViewRef.current?.injectJavaScript(buildScrollScript(action.deltaY ?? 400));
        } else if (action.action === 'capture_last_frame') {
          webViewRef.current?.injectJavaScript(CAPTURE_LAST_FRAME_SCRIPT);
        }

        await new Promise((r) => setTimeout(r, 1800));
      }
    } catch (err) {
      addLog(err instanceof Error ? err.message : String(err), 'error');
      setStage('Error');
    } finally {
      setIsRunning(false);
    }
  };

  const openNewTab = (url = 'https://www.google.com', title = 'New Tab') => {
    const id = `tab-${Date.now()}`;
    setTabs((prev) => [...prev, { id, title, url }]);
    setActiveTabId(id);
    setUrlInput(url);
    setTabsOpen(false);
  };

  const displayHost = (() => {
    try {
      const u = new URL(urlInput);
      return u.hostname.replace(/^www\./, '') + (u.pathname !== '/' ? u.pathname.slice(0, 18) : '');
    } catch {
      return urlInput;
    }
  })();

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="light" backgroundColor="#0B0D12" />

      {/* Thin Electric-Indigo Loading Bar */}
      {loadProgress > 0 && loadProgress < 1 && (
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${Math.round(loadProgress * 100)}%` }]} />
        </View>
      )}

      {/* REAL On-Device Chromium WebView */}
      <View style={styles.webWrap}>
        <WebView
          ref={webViewRef}
          source={{ uri: activeTab.url }}
          userAgent={CHROME_MOBILE_UA}
          javaScriptEnabled
          domStorageEnabled
          sharedCookiesEnabled
          thirdPartyCookiesEnabled
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
          allowsBackForwardNavigationGestures
          pullToRefreshEnabled
          onNavigationStateChange={handleNavStateChange}
          onLoadProgress={({ nativeEvent }) => setLoadProgress(nativeEvent.progress)}
          onMessage={handleWebViewMessage}
          style={styles.webview}
        />
      </View>

      {/* Floating Glass Chrome-Style Bottom Dock (matching mockup) */}
      <View style={styles.dockOuter}>
        <View style={styles.dock}>
          <TouchableOpacity
            style={[styles.dockIconBtn, !canGoBack && styles.dockIconDisabled]}
            onPress={() => webViewRef.current?.goBack()}
            disabled={!canGoBack}
          >
            <Text style={styles.dockIconText}>‹</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.dockIconBtn, !canGoForward && styles.dockIconDisabled]}
            onPress={() => webViewRef.current?.goForward()}
            disabled={!canGoForward}
          >
            <Text style={styles.dockIconText}>›</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.dockIconBtn}
            onPress={() => webViewRef.current?.reload()}
          >
            <Text style={styles.dockReloadText}>↻</Text>
          </TouchableOpacity>

          {/* Pill URL / Search Bar */}
          <View style={styles.urlPill}>
            <Text style={styles.lockIcon}>🔒</Text>
            <TextInput
              style={styles.urlInput}
              value={urlInput}
              onChangeText={setUrlInput}
              onSubmitEditing={() => navigateCurrentTab(urlInput)}
              placeholder={displayHost}
              placeholderTextColor="#9CA3AF"
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="go"
              selectTextOnFocus
            />
          </View>

          {/* Glowing Indigo AI Agent Sparkle Button */}
          <TouchableOpacity
            style={[styles.aiOrb, isRunning && styles.aiOrbRunning]}
            onPress={() => setAgentOpen(true)}
          >
            <Text style={styles.aiOrbText}>✦</Text>
          </TouchableOpacity>

          {/* Tabs & Quick Sites Button */}
          <TouchableOpacity style={styles.tabsBtn} onPress={() => setTabsOpen(true)}>
            <View style={styles.tabsBox}>
              <Text style={styles.tabsCount}>{tabs.length}</Text>
            </View>
          </TouchableOpacity>
        </View>
      </View>

      {/* Slide-Up AI Agent Bottom Sheet */}
      <AgentBottomSheet
        visible={agentOpen}
        onClose={() => setAgentOpen(false)}
        onOpenSettings={() => {
          setAgentOpen(false);
          setSettingsOpen(true);
        }}
        hasNvidiaKey={Boolean(apiKey)}
        activeModelName={plannerModel}
        isRunning={isRunning}
        stage={stage}
        logs={logs}
        capturedFrameUri={capturedFrameUri}
        onRunPrompt={handleRunPrompt}
        onStop={() => {
          stopFlagRef.current = true;
        }}
        onCaptureLastFrame={() => {
          webViewRef.current?.injectJavaScript(CAPTURE_LAST_FRAME_SCRIPT);
        }}
      />

      {/* Settings Modal */}
      <SettingsModal
        visible={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        apiKey={apiKey}
        models={models}
        plannerModel={plannerModel}
        visionModel={visionModel}
        onDiscoverAndSave={handleDiscoverAndSave}
        onSelectModels={handleSelectModels}
      />

      {/* Tabs & Quick Sites Sheet */}
      <Modal
        visible={tabsOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setTabsOpen(false)}
      >
        <View style={styles.tabsOverlay}>
          <TouchableOpacity
            style={styles.tabsBackdrop}
            activeOpacity={1}
            onPress={() => setTabsOpen(false)}
          />
          <View style={styles.tabsSheet}>
            <View style={styles.tabsHeader}>
              <Text style={styles.tabsTitle}>Tabs &amp; Quick Sites</Text>
              <TouchableOpacity style={styles.newTabBtn} onPress={() => openNewTab()}>
                <Text style={styles.newTabText}>+ New Tab</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.quickRow}>
              {QUICK_SITES.map((s) => (
                <TouchableOpacity
                  key={s.label}
                  style={styles.quickChip}
                  onPress={() => {
                    navigateCurrentTab(s.url);
                    setTabsOpen(false);
                  }}
                >
                  <Text style={styles.quickChipText}>{s.label}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <ScrollView style={{ maxHeight: 300 }}>
              <View style={styles.tabGrid}>
                {tabs.map((t) => {
                  const isActive = t.id === activeTab.id;
                  return (
                    <TouchableOpacity
                      key={t.id}
                      style={[styles.tabCard, isActive && styles.tabCardActive]}
                      onPress={() => {
                        setActiveTabId(t.id);
                        setUrlInput(t.url);
                        setTabsOpen(false);
                      }}
                    >
                      <View style={styles.tabCardTop}>
                        <Text style={styles.tabRowTitle} numberOfLines={1}>
                          {t.title || 'Tab'}
                        </Text>
                        {tabs.length > 1 && (
                          <TouchableOpacity
                            style={styles.tabCloseBtn}
                            onPress={() => {
                              const remaining = tabs.filter((x) => x.id !== t.id);
                              setTabs(remaining);
                              if (isActive && remaining[0]) {
                                setActiveTabId(remaining[0].id);
                                setUrlInput(remaining[0].url);
                              }
                            }}
                          >
                            <Text style={styles.tabCloseText}>×</Text>
                          </TouchableOpacity>
                        )}
                      </View>
                      <Text style={styles.tabRowUrl} numberOfLines={2}>
                        {t.url}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: '#0B0D12',
    paddingTop: Platform.OS === 'android' ? 28 : 0,
  },
  progressTrack: { height: 2.5, backgroundColor: '#13161F', width: '100%' },
  progressFill: { height: 2.5, backgroundColor: '#6366F1' },
  webWrap: { flex: 1, backgroundColor: '#0B0D12' },
  webview: { flex: 1, backgroundColor: '#0B0D12' },
  dockOuter: {
    backgroundColor: '#0B0D12',
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderColor: '#1E2230',
  },
  dock: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#13161F',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#262B3D',
    paddingHorizontal: 8,
    paddingVertical: 6,
    gap: 4,
  },
  dockIconBtn: {
    width: 30,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dockIconDisabled: { opacity: 0.3 },
  dockIconText: { color: '#E5E7EB', fontSize: 22, fontWeight: '500', marginTop: -2 },
  dockReloadText: { color: '#E5E7EB', fontSize: 17, fontWeight: '600' },
  urlPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1C202E',
    borderRadius: 999,
    paddingHorizontal: 10,
    height: 36,
    gap: 5,
  },
  lockIcon: { fontSize: 11 },
  urlInput: {
    flex: 1,
    color: '#F3F4F6',
    fontSize: 13,
    paddingVertical: 0,
  },
  aiOrb: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#5B50F6',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 2,
    shadowColor: '#6366F1',
    shadowOpacity: 0.65,
    shadowRadius: 8,
    elevation: 6,
  },
  aiOrbRunning: { backgroundColor: '#22C55E' },
  aiOrbText: { color: '#FFFFFF', fontSize: 18, fontWeight: '700' },
  tabsBtn: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabsBox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.8,
    borderColor: '#D1D5DB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabsCount: { color: '#F3F4F6', fontSize: 11, fontWeight: '700' },
  tabsOverlay: { flex: 1, justifyContent: 'flex-end' },
  tabsBackdrop: { flex: 1, backgroundColor: 'rgba(5,7,12,0.55)' },
  tabsSheet: {
    backgroundColor: '#13161F',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 18,
    borderTopWidth: 1,
    borderColor: '#262B3D',
  },
  tabsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  tabsTitle: { color: '#F9FAFB', fontSize: 17, fontWeight: '700' },
  newTabBtn: {
    backgroundColor: '#5B50F6',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  newTabText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  quickRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  quickChip: {
    backgroundColor: '#1A1E2B',
    borderWidth: 1,
    borderColor: '#2B3147',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  quickChipText: { color: '#E5E7EB', fontSize: 12, fontWeight: '600' },
  tabGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  tabCard: {
    width: '48%',
    backgroundColor: '#0E1118',
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: '#262B3D',
    minHeight: 88,
    justifyContent: 'space-between',
  },
  tabCardActive: {
    borderColor: '#6366F1',
    backgroundColor: 'rgba(91, 80, 246, 0.12)',
  },
  tabCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 6,
  },
  tabCloseBtn: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#1E2230',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabCloseText: { color: '#9CA3AF', fontSize: 15, fontWeight: '700', marginTop: -2 },
  tabRowTitle: { color: '#F9FAFB', fontSize: 13, fontWeight: '700', flex: 1 },
  tabRowUrl: { color: '#9CA3AF', fontSize: 11, marginTop: 6 },
});
