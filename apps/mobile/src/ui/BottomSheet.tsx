import type { ReactNode } from 'react';
import {
  Dimensions,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from './Button';
import { useTheme } from './theme';

type Props = {
  visible: boolean;
  title: string;
  closeLabel: string;
  onClose: () => void;
  children: ReactNode;
};

/** 아래에서 올라오는 시트. 바깥을 누르거나 [닫기]로 닫는다. 본문은 스크롤·키보드 회피. */
export function BottomSheet({ visible, title, closeLabel, onClose, children }: Props) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const windowH = Dimensions.get('window').height;
  const maxBody = Math.round(windowH * 0.62);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1, justifyContent: 'flex-end' }} behavior="padding">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={closeLabel}
          onPress={onClose}
          style={{
            position: 'absolute',
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            backgroundColor: theme.colors.ink,
            opacity: 0.4,
          }}
        />
        <View
          accessibilityViewIsModal
          accessibilityLabel={title}
          style={{
            backgroundColor: theme.colors.surface,
            borderTopLeftRadius: theme.radius.lg,
            borderTopRightRadius: theme.radius.lg,
            padding: theme.space[4],
            paddingBottom: theme.space[4] + insets.bottom,
            gap: theme.space[3],
            maxHeight: Math.round(windowH * 0.9),
            // 시트 높이를 가두고 본문 ScrollView만 굴리게 한다 (웹 overflow)
            overflow: 'hidden',
          }}
        >
          <Text accessibilityRole="header" style={{ ...theme.text.heading, color: theme.colors.ink }}>
            {title}
          </Text>
          <ScrollView
            style={{ maxHeight: maxBody }}
            contentContainerStyle={{ gap: theme.space[3], paddingBottom: theme.space[2] }}
            keyboardShouldPersistTaps="handled"
            nestedScrollEnabled
          >
            {children}
          </ScrollView>
          <Button label={closeLabel} variant="secondary" onPress={onClose} />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
