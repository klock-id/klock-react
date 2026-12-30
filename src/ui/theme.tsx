'use client';

import {
  createContext,
  useContext,
  useMemo,
  type ButtonHTMLAttributes,
  type ComponentType,
  type CSSProperties,
  type ReactNode,
} from 'react';
import type { AuthBrokers } from '../flows.js';

export type KlockThemeVariable =
  | 'primary'
  | 'primaryForeground'
  | 'bg'
  | 'surface'
  | 'text'
  | 'muted'
  | 'border'
  | 'inputBg'
  | 'inputBorder'
  | 'danger'
  | 'radius'
  | 'cardRadius'
  | 'font';

export type KlockSlotName =
  | 'container'
  | 'card'
  | 'header'
  | 'title'
  | 'subtitle'
  | 'form'
  | 'field'
  | 'label'
  | 'input'
  | 'button'
  | 'secondaryButton'
  | 'linkButton'
  | 'divider'
  | 'socialButton'
  | 'error'
  | 'notice'
  | 'footer'
  | 'orgSwitcher';

export type KlockAppearance = {
  theme?: 'light' | 'dark' | 'auto';
  variables?: Partial<Record<KlockThemeVariable, string>>;
  style?: string;
  classNames?: Partial<Record<KlockSlotName, string>>;
};

export const defaultLocalization = {
  signInTitle: 'Sign in',
  signInSubtitle: 'Sign in to continue to your account.',
  signUpTitle: 'Create an account',
  signUpSubtitle: 'Enter your email and a password to get started.',
  verifyEmailTitle: 'Verify your email',
  forgotPasswordTitle: 'Reset your password',
  resetPasswordTitle: 'Set a new password',
  mfaTitle: 'Verify your identity',
  mfaSubtitle: 'Enter a code from your authenticator app or a backup code.',
  profileTitle: 'Account & security',
  sessionsTitle: 'Active sessions',
  passkeysTitle: 'Passkeys',
  emailLabel: 'Email address',
  passwordLabel: 'Password',
  newPasswordLabel: 'New password',
  currentPasswordLabel: 'Current password',
  codeLabel: 'Verification code',
  nameLabel: 'Display name',
  continueButton: 'Continue',
  signInButton: 'Sign in',
  signUpButton: 'Create account',
  verifyButton: 'Verify',
  resendCodeButton: 'Resend code',
  passkeyButton: 'Sign in with a passkey',
  emailCodeButton: 'Email me a sign-in code',
  forgotPasswordLink: 'Forgot password?',
  backToSignIn: 'Back to sign in',
  useDifferentEmail: 'Use a different email',
  usePasswordInstead: 'Use password instead',
  orDivider: 'or',
  ssoManagedBy: 'Managed by your organization',
  ssoContinueButton: 'Sign in with SSO',
  saveButton: 'Save changes',
  signOutButton: 'Sign out',
  revokeButton: 'Revoke',
  noSessionsText: 'No active sessions found.',
  noPasskeysText: 'No passkeys registered.',
  addPasskeyButton: 'Add passkey',
  removePasskeyButton: 'Remove',
  orgLabel: 'Organization',
} as const;

export type KlockLocalizationKey = keyof typeof defaultLocalization;
export type KlockLocalization = Partial<Record<KlockLocalizationKey, string>>;

export type KlockOverrideProps<P> = P & { DefaultComponent: ComponentType<P> };

export type HeaderSlotProps = { title: string; subtitle?: string };
export type FooterSlotProps = { children?: ReactNode };
export type SubmitButtonSlotProps = ButtonHTMLAttributes<HTMLButtonElement> & { loading?: boolean };
export type ErrorBannerSlotProps = { message: string | null };
export type SocialButtonsSlotProps = {
  brokers: AuthBrokers['brokers'];
  onSelect: (slug: string) => void;
};

export type KlockUIComponents = {
  Header?: ComponentType<KlockOverrideProps<HeaderSlotProps>>;
  Footer?: ComponentType<KlockOverrideProps<FooterSlotProps>>;
  SubmitButton?: ComponentType<KlockOverrideProps<SubmitButtonSlotProps>>;
  ErrorBanner?: ComponentType<KlockOverrideProps<ErrorBannerSlotProps>>;
  SocialButtons?: ComponentType<KlockOverrideProps<SocialButtonsSlotProps>>;
};

export type KlockUIContextValue = {
  appearance: KlockAppearance;
  components: KlockUIComponents;
  localization: Record<KlockLocalizationKey, string>;
};

const KlockUIContext = createContext<KlockUIContextValue | null>(null);

const varMap: Record<KlockThemeVariable, string> = {
  primary: '--klk-primary',
  primaryForeground: '--klk-primary-foreground',
  bg: '--klk-bg',
  surface: '--klk-surface',
  text: '--klk-text',
  muted: '--klk-muted',
  border: '--klk-border',
  inputBg: '--klk-input-bg',
  inputBorder: '--klk-input-border',
  danger: '--klk-danger',
  radius: '--klk-radius',
  cardRadius: '--klk-card-radius',
  font: '--klk-font',
};

export function KlockUIProvider({
  appearance,
  components,
  localization,
  children,
}: {
  appearance?: KlockAppearance;
  components?: KlockUIComponents;
  localization?: KlockLocalization;
  children: ReactNode;
}) {
  const value = useMemo<KlockUIContextValue>(
    () => ({
      appearance: appearance ?? {},
      components: components ?? {},
      localization: { ...defaultLocalization, ...(localization ?? {}) },
    }),
    [appearance, components, localization],
  );
  return <KlockUIContext.Provider value={value}>{children}</KlockUIContext.Provider>;
}

function decodeCssForInspection(css: string): string {
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
  return withoutComments.replace(
    /\\([0-9a-fA-F]{1,6})\s?|\\(.)/g,
    (_match, hex: string | undefined, escaped: string | undefined) => {
      if (hex) {
        const codePoint = Number.parseInt(hex, 16);
        if (codePoint > 0 && codePoint <= 0x10ffff) {
          try {
            return String.fromCodePoint(codePoint);
          } catch {
            return '';
          }
        }
        return '';
      }
      return escaped ?? '';
    },
  );
}

const UNSAFE_CSS_RE =
  /(<\s*\/\s*style|<\s*script|<!--|@import\b|@charset\b|@namespace\b|url\s*\(|image-set\s*\(|expression\s*\(|behavior\s*:|-moz-binding\s*:|javascript\s*:|vbscript\s*:)/i;

export function sanitizeCustomStyle(css: string | undefined): string {
  if (!css || typeof css !== 'string') return '';
  if (UNSAFE_CSS_RE.test(css)) return '';
  if (UNSAFE_CSS_RE.test(decodeCssForInspection(css))) return '';
  return css;
}

export function useKlockUI(
  localAppearance?: KlockAppearance,
  localComponents?: KlockUIComponents,
  localLocalization?: KlockLocalization,
): KlockUIContextValue {
  const parent = useContext(KlockUIContext);
  return useMemo(
    () => ({
      appearance: {
        theme: localAppearance?.theme ?? parent?.appearance.theme ?? 'auto',
        variables: { ...(parent?.appearance.variables ?? {}), ...(localAppearance?.variables ?? {}) },
        style: sanitizeCustomStyle(
          [sanitizeCustomStyle(parent?.appearance.style), sanitizeCustomStyle(localAppearance?.style)]
            .filter(Boolean)
            .join('\n'),
        ),
        classNames: { ...(parent?.appearance.classNames ?? {}), ...(localAppearance?.classNames ?? {}) },
      },
      components: { ...(parent?.components ?? {}), ...(localComponents ?? {}) },
      localization: {
        ...defaultLocalization,
        ...(parent?.localization ?? {}),
        ...(localLocalization ?? {}),
      },
    }),
    [parent, localAppearance, localComponents, localLocalization],
  );
}

const baseCSS = `
:where([data-klock="container"]) {
  --klk-primary: #5039f6;
  --klk-primary-foreground: #ffffff;
  --klk-bg: #ffffff;
  --klk-surface: #f8f8fc;
  --klk-text: #14121d;
  --klk-muted: #5b5770;
  --klk-border: #e4e2ee;
  --klk-input-bg: #ffffff;
  --klk-input-border: #d5d2e4;
  --klk-danger: #dc2626;
  --klk-radius: 9px;
  --klk-card-radius: 16px;
  --klk-font: Inter, ui-sans-serif, system-ui, -apple-system, sans-serif;
  font-family: var(--klk-font);
  color: var(--klk-text);
}
:where([data-klock="container"][data-klock-theme="dark"]) {
  --klk-primary: #7c6bff;
  --klk-bg: #181526;
  --klk-surface: #221e35;
  --klk-text: #f4f3fa;
  --klk-muted: #a6a1bd;
  --klk-border: #322c4a;
  --klk-input-bg: #14121d;
  --klk-input-border: #3b3550;
  --klk-danger: #f87171;
}
:where([data-klock="card"]) {
  width: min(100%, 420px);
  padding: 28px;
  background: var(--klk-bg);
  border: 1px solid var(--klk-border);
  border-radius: var(--klk-card-radius);
  box-sizing: border-box;
}
:where([data-klock="header"]) { margin-bottom: 18px; }
:where([data-klock="title"]) { margin: 0; font-size: 22px; font-weight: 700; letter-spacing: -0.025em; }
:where([data-klock="subtitle"]) { margin: 6px 0 0; font-size: 14px; color: var(--klk-muted); line-height: 1.5; }
:where([data-klock="form"]) { display: flex; flex-direction: column; gap: 14px; }
:where([data-klock="field"]) { display: flex; flex-direction: column; gap: 6px; }
:where([data-klock="label"]) { font-size: 13px; font-weight: 600; color: var(--klk-text); }
:where([data-klock="input"]) {
  width: 100%; box-sizing: border-box; padding: 10px 12px; font: inherit; font-size: 14px;
  color: var(--klk-text); background: var(--klk-input-bg);
  border: 1px solid var(--klk-input-border); border-radius: var(--klk-radius);
}
:where([data-klock="button"]) {
  width: 100%; padding: 10px 14px; font: inherit; font-size: 14px; font-weight: 600;
  color: var(--klk-primary-foreground); background: var(--klk-primary);
  border: 1px solid transparent; border-radius: var(--klk-radius); cursor: pointer;
}
:where([data-klock="button"]:disabled) { opacity: 0.6; cursor: progress; }
:where([data-klock="secondary-button"]), :where([data-klock="social-button"]) {
  width: 100%; padding: 10px 14px; font: inherit; font-size: 14px; font-weight: 600;
  color: var(--klk-text); background: var(--klk-surface);
  border: 1px solid var(--klk-border); border-radius: var(--klk-radius); cursor: pointer;
}
:where([data-klock="link-button"]) {
  padding: 0; border: 0; background: transparent; color: var(--klk-primary);
  font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; text-align: left;
}
:where([data-klock="divider"]) {
  display: flex; align-items: center; gap: 10px; margin: 4px 0;
  font-size: 12px; color: var(--klk-muted);
}
:where([data-klock="divider"])::before, :where([data-klock="divider"])::after {
  content: ""; flex: 1; border-top: 1px solid var(--klk-border);
}
:where([data-klock="error"]) {
  margin: 0; font-size: 13px; color: var(--klk-danger);
}
:where([data-klock="footer"]) {
  margin-top: 16px; display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap;
}
:where([data-klock="org-switcher"]) {
  display: flex; flex-direction: column; gap: 6px;
}
`;

export function KlockSurface({
  appearance,
  bare = false,
  children,
}: {
  appearance: KlockAppearance;
  bare?: boolean;
  children: ReactNode;
}) {
  const inlineVars: Record<string, string> = {};
  if (appearance.variables) {
    for (const [k, v] of Object.entries(appearance.variables) as [KlockThemeVariable, string][]) {
      if (v && k in varMap) inlineVars[varMap[k]] = v;
    }
  }
  const safeCustomStyle = sanitizeCustomStyle(appearance.style);
  const containerClass = appearance.classNames?.container;
  const cardClass = appearance.classNames?.card;
  return (
    <div
      data-klock="container"
      data-klock-theme={appearance.theme ?? 'auto'}
      className={containerClass}
      style={inlineVars as CSSProperties}
    >
      <style data-klock-ui-base="">{baseCSS}</style>
      {safeCustomStyle ? <style data-klock-ui-custom="">{safeCustomStyle}</style> : null}
      {bare ? (
        children
      ) : (
        <div data-klock="card" className={cardClass}>
          {children}
        </div>
      )}
    </div>
  );
}
