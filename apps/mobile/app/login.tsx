import { LoginScreen } from '../src/features/auth/screens/LoginScreen';
import { LightThemeScope } from '../src/ui/theme';

export default function LoginRoute() {
  return (
    <LightThemeScope>
      <LoginScreen />
    </LightThemeScope>
  );
}
