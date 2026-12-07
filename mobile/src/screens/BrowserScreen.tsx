import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Image,
  StyleSheet,
  GestureResponderEvent,
  LayoutChangeEvent,
} from 'react-native';

interface Props {
  connected: boolean;
  currentUrl: string;
  frameBase64: string | null;
  remoteViewport: { width: number; height: number };
  onNavigate: (url: string) => void;
  onBack: () => void;
  onForward: () => void;
  onReload: () => void;
  onClick: (x: number, y: number) => void;
  onType: (text: string, pressEnter: boolean) => void;
  onScroll: (deltaY: number) => void;
  onOpenAgent: () => void;
  hasActiveJob: boolean;
}

export const BrowserScreen: React.FC<Props> = ({
  connected,
  currentUrl,
  frameBase64,
  remoteViewport,
  onNavigate,
  onBack,
  onForward,
  onReload,
  onClick,
  onType,
  onScroll,
  onOpenAgent,
  hasActiveJob,
}) => {
  const [urlInput, setUrlInput] = useState(currentUrl || 'https://labs.google/fx/tools/flow');
  const [typeInput, setTypeInput] = useState('');
  const [showKeyboardBar, setShowKeyboardBar] = useState(false);
  const [containerSize, setContainerSize] = useState({ width: 1, height: 1 });

  React.useEffect(() => {
    if (currentUrl) setUrlInput(currentUrl);
  }, [currentUrl]);

  const handleLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width > 0 && height > 0) {
      setContainerSize({ width, height });
    }
  };

  const handleTouch = (e: GestureResponderEvent) => {
    const { locationX, locationY } = e.nativeEvent;
    const remoteX = Math.round((locationX / containerSize.width) * remoteViewport.width);
    const remoteY = Math.round((locationY / containerSize.height) * remoteViewport.height);
    onClick(remoteX, remoteY);
  };

  const handleSendText = () => {
    if (!typeInput) return;
    onType(typeInput, true);
    setTypeInput('');
  };

  return (
    <View style={styles.container}>
      {/* Top Browser Bar */}
      <View style={styles.toolbar}>
        <TouchableOpacity onPress={onBack} style={styles.navBtn}>
          <Text style={styles.navBtnText}>‹</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={onForward} style={styles.navBtn}>
          <Text style={styles.navBtnText}>›</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={onReload} style={styles.navBtn}>
          <Text style={styles.navBtnText}>↻</Text>
        </TouchableOpacity>

        <TextInput
          style={styles.urlInput}
          value={urlInput}
          onChangeText={setUrlInput}
          onSubmitEditing={() => onNavigate(urlInput)}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="go"
          placeholder="Enter URL..."
          placeholderTextColor="#71717a"
        />

        <View style={[styles.dot, connected ? styles.dotOn : styles.dotOff]} />
      </View>

      {/* Live Remote Chromium Viewport */}
      <View style={styles.viewportWrap} onLayout={handleLayout}>
        {frameBase64 ? (
          <TouchableOpacity
            activeOpacity={1}
            style={styles.touchLayer}
            onPress={handleTouch}
          >
            <Image
              source={{ uri: `data:image/jpeg;base64,${frameBase64}` }}
              style={styles.streamImage}
              resizeMode="stretch"
            />
          </TouchableOpacity>
        ) : (
          <View style={styles.placeholder}>
            <Text style={styles.placeholderTitle}>
              {connected ? 'Loading Cloud Browser...' : 'Disconnected from Backend'}
            </Text>
            <Text style={styles.placeholderSub}>
              {connected
                ? 'Tap anywhere once loaded to sign into Gmail / Google Flow.'
                : 'Check your Backend Server URL in the Settings tab.'}
            </Text>
          </View>
        )}
      </View>

      {/* Optional Keyboard Input Bar for typing into web forms */}
      {showKeyboardBar && (
        <View style={styles.keyboardBar}>
          <TextInput
            style={styles.typeInput}
            value={typeInput}
            onChangeText={setTypeInput}
            onSubmitEditing={handleSendText}
            placeholder="Type into focused web field..."
            placeholderTextColor="#71717a"
            autoCapitalize="none"
          />
          <TouchableOpacity style={styles.sendTypeBtn} onPress={handleSendText}>
            <Text style={styles.sendTypeText}>Send</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Quick Action Bar + Bottom-Sheet AI Trigger */}
      <View style={styles.actionBar}>
        <TouchableOpacity style={styles.smallBtn} onPress={() => onScroll(-350)}>
          <Text style={styles.smallBtnText}>↑</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.smallBtn} onPress={() => onScroll(350)}>
          <Text style={styles.smallBtnText}>↓</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.smallBtn, showKeyboardBar && styles.smallBtnActive]}
          onPress={() => setShowKeyboardBar((v) => !v)}
        >
          <Text style={styles.smallBtnText}>⌨</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.agentBtn} onPress={onOpenAgent}>
          <Text style={styles.agentBtnText}>
            {hasActiveJob ? '● AI Agent Running...' : '✦ Open AI Agent'}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#09090b' },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 8,
    gap: 6,
    backgroundColor: '#121216',
    borderBottomWidth: 1,
    borderColor: '#27272a',
  },
  navBtn: {
    width: 30,
    height: 32,
    borderRadius: 8,
    backgroundColor: '#1e1e24',
    alignItems: 'center',
    justifyContent: 'center',
  },
  navBtnText: { color: '#e4e4e7', fontSize: 18, fontWeight: '600' },
  urlInput: {
    flex: 1,
    backgroundColor: '#1e1e24',
    color: '#fafafa',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 13,
  },
  dot: { width: 9, height: 9, borderRadius: 5, marginHorizontal: 4 },
  dotOn: { backgroundColor: '#22c55e' },
  dotOff: { backgroundColor: '#ef4444' },
  viewportWrap: { flex: 1, backgroundColor: '#000' },
  touchLayer: { flex: 1 },
  streamImage: { width: '100%', height: '100%' },
  placeholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  placeholderTitle: { color: '#fafafa', fontSize: 16, fontWeight: '700', marginBottom: 6 },
  placeholderSub: { color: '#a1a1aa', fontSize: 13, textAlign: 'center' },
  keyboardBar: {
    flexDirection: 'row',
    padding: 8,
    gap: 8,
    backgroundColor: '#18181b',
    borderTopWidth: 1,
    borderColor: '#27272a',
  },
  typeInput: {
    flex: 1,
    backgroundColor: '#27272a',
    color: '#fff',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
  },
  sendTypeBtn: {
    backgroundColor: '#2563eb',
    borderRadius: 8,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  sendTypeText: { color: '#fff', fontWeight: '600', fontSize: 13 },
  actionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 8,
    backgroundColor: '#121216',
    borderTopWidth: 1,
    borderColor: '#27272a',
  },
  smallBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#1e1e24',
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallBtnActive: { backgroundColor: '#2563eb' },
  smallBtnText: { color: '#e4e4e7', fontSize: 15, fontWeight: '700' },
  agentBtn: {
    flex: 1,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#2563eb',
    alignItems: 'center',
    justifyContent: 'center',
  },
  agentBtnText: { color: '#ffffff', fontWeight: '700', fontSize: 14 },
});
