import React, { useEffect, useRef, useState, useCallback } from 'react';
import { SafeAreaView, View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { BrowserScreen } from './src/screens/BrowserScreen';
import { VideosScreen } from './src/screens/VideosScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { AgentBottomSheet } from './src/components/AgentBottomSheet';
import { AgentJob, JobMode, NvidiaConfigState, VideoArtifact } from './src/types';

type TabKey = 'browser' | 'videos' | 'settings';

export default function App() {
  const [tab, setTab] = useState<TabKey>('browser');
  const [serverUrl, setServerUrl] = useState('http://localhost:4000');
  const [connected, setConnected] = useState(false);
  const [currentUrl, setCurrentUrl] = useState('https://labs.google/fx/tools/flow');
  const [frameBase64, setFrameBase64] = useState<string | null>(null);
  const [remoteViewport, setRemoteViewport] = useState({ width: 1280, height: 720 });
  const [agentSheetOpen, setAgentSheetOpen] = useState(false);

  const [nvidiaConfig, setNvidiaConfig] = useState<NvidiaConfigState>({
    hasApiKey: false,
    plannerModel: '',
    visionModel: '',
    discoveredModels: [],
  });
  const [jobs, setJobs] = useState<AgentJob[]>([]);
  const [videos, setVideos] = useState<VideoArtifact[]>([]);

  const wsRef = useRef<WebSocket | null>(null);

  const fetchVideos = useCallback(async () => {
    try {
      const res = await fetch(`${serverUrl.replace(/\/$/, '')}/api/videos`);
      if (res.ok) {
        const data = (await res.json()) as VideoArtifact[];
        setVideos(data);
      }
    } catch {
      // Ignore offline fetch errors
    }
  }, [serverUrl]);

  useEffect(() => {
    const wsUrl = serverUrl.replace(/^http/i, 'ws').replace(/\/$/, '') + '/ws';
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      setConnected(true);
      fetchVideos();
    };
    ws.onclose = () => setConnected(false);
    ws.onerror = () => setConnected(false);

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(String(event.data));
        if (msg.type === 'init') {
          if (msg.viewport) setRemoteViewport(msg.viewport);
          if (msg.config) setNvidiaConfig(msg.config);
          if (Array.isArray(msg.jobs)) setJobs(msg.jobs);
        } else if (msg.type === 'frame') {
          setFrameBase64(msg.data);
          if (msg.url) setCurrentUrl(msg.url);
        } else if (msg.type === 'url' && msg.url) {
          setCurrentUrl(msg.url);
        } else if (msg.type === 'config' && msg.config) {
          setNvidiaConfig(msg.config);
        } else if (msg.type === 'job_update' && msg.job) {
          setJobs((prev) => {
            const idx = prev.findIndex((j) => j.id === msg.job.id);
            if (idx >= 0) {
              const copy = [...prev];
              copy[idx] = msg.job;
              return copy;
            }
            return [msg.job, ...prev];
          });
          if (msg.job.videos?.length) {
            fetchVideos();
          }
        }
      } catch {
        // Ignore malformed messages
      }
    };

    return () => {
      ws.close();
      wsRef.current = null;
    };
  }, [serverUrl, fetchVideos]);

  const sendWs = (payload: Record<string, unknown>) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  };

  const handleSaveNvidiaKey = async (apiKey: string) => {
    const res = await fetch(`${serverUrl.replace(/\/$/, '')}/api/config/nvidia`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to save API key');
    setNvidiaConfig(data);
  };

  const handleSelectModels = async (plannerModel: string, visionModel: string) => {
    const res = await fetch(`${serverUrl.replace(/\/$/, '')}/api/config/nvidia`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ plannerModel, visionModel }),
    });
    if (res.ok) {
      setNvidiaConfig(await res.json());
    }
  };

  const handleStartTask = async (
    prompt: string,
    mode: JobMode,
    targetDurationSec: number
  ) => {
    const res = await fetch(`${serverUrl.replace(/\/$/, '')}/api/agent/task`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, mode, targetDurationSec }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to start job');
    setJobs((prev) => [data, ...prev]);
  };

  const handleCancelJob = async (jobId: string) => {
    await fetch(`${serverUrl.replace(/\/$/, '')}/api/jobs/${jobId}/cancel`, {
      method: 'POST',
    });
  };

  const activeJob = jobs[0] || null;

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="light" />

      <View style={styles.body}>
        {tab === 'browser' && (
          <BrowserScreen
            connected={connected}
            currentUrl={currentUrl}
            frameBase64={frameBase64}
            remoteViewport={remoteViewport}
            onNavigate={(url) => sendWs({ type: 'navigate', url })}
            onBack={() => sendWs({ type: 'back' })}
            onForward={() => sendWs({ type: 'forward' })}
            onReload={() => sendWs({ type: 'reload' })}
            onClick={(x, y) => sendWs({ type: 'click', x, y })}
            onType={(text, pressEnter) => sendWs({ type: 'type', text, pressEnter })}
            onScroll={(deltaY) => sendWs({ type: 'scroll', deltaY })}
            onOpenAgent={() => setAgentSheetOpen(true)}
            hasActiveJob={activeJob?.status === 'running'}
          />
        )}

        {tab === 'videos' && (
          <VideosScreen serverUrl={serverUrl} videos={videos} onRefresh={fetchVideos} />
        )}

        {tab === 'settings' && (
          <SettingsScreen
            serverUrl={serverUrl}
            onChangeServerUrl={setServerUrl}
            nvidiaConfig={nvidiaConfig}
            onSaveNvidiaKey={handleSaveNvidiaKey}
            onSelectModels={handleSelectModels}
          />
        )}
      </View>

      {/* Bottom Tab Bar */}
      <View style={styles.tabBar}>
        {(['browser', 'videos', 'settings'] as TabKey[]).map((key) => (
          <TouchableOpacity
            key={key}
            style={styles.tabItem}
            onPress={() => setTab(key)}
          >
            <Text style={[styles.tabText, tab === key && styles.tabTextActive]}>
              {key === 'browser' ? 'Browser' : key === 'videos' ? 'Videos' : 'Settings'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <AgentBottomSheet
        visible={agentSheetOpen}
        onClose={() => setAgentSheetOpen(false)}
        activeJob={activeJob}
        onStartTask={handleStartTask}
        onCancelJob={handleCancelJob}
        hasNvidiaKey={nvidiaConfig.hasApiKey}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#09090b' },
  body: { flex: 1 },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: '#121216',
    borderTopWidth: 1,
    borderColor: '#27272a',
    paddingVertical: 10,
  },
  tabItem: { flex: 1, alignItems: 'center' },
  tabText: { color: '#71717a', fontSize: 13, fontWeight: '600' },
  tabTextActive: { color: '#60a5fa' },
});
