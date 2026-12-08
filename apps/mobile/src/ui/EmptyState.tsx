import { Text, View } from 'react-native';

import { Button } from './Button';
import { useTheme } from './theme';

type Props = {
  message: string;
  actionLabel: string;
  onAction: () => void;
};

export function EmptyState({ message, actionLabel, onAction }: Props) {
  const theme = useTheme();

  return (
    <View
      style={{
        alignItems: 'center',
        justifyContent: 'center',
        padding: theme.space[6],
        gap: theme.space[4],
      }}
    >
      <Text
        accessibilityRole="text"
        accessibilityLabel={message}
        style={{ ...theme.text.body, color: theme.colors.inkMuted, textAlign: 'center' }}
      >
        {message}
      </Text>
      <Button label={actionLabel} onPress={onAction} />
    </View>
  );
}
