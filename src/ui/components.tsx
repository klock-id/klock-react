'use client';

import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useAuth, useOrganization } from '../index.js';
import {
  useBrokers,
  useMfa,
  usePasskeys,
  usePasswordless,
  useProfile,
  useSessions,
  useSignIn,
  useSignUp,
  useSsoDiscovery,
  type SsoDiscovery,
} from '../flows.js';
import {
  KlockSurface,
  useKlockUI,
  type ErrorBannerSlotProps,
  type FooterSlotProps,
  type HeaderSlotProps,
  type KlockAppearance,
  type KlockLocalization,
  type KlockUIComponents,
  type KlockUIContextValue,
  type SocialButtonsSlotProps,
  type SubmitButtonSlotProps,
} from './theme.js';

type BaseUIProps = {
  appearance?: KlockAppearance;
  components?: KlockUIComponents;
  localization?: KlockLocalization;
};

function getClientConfig(client: unknown): { baseUrl?: string; tenant?: string } {
  if (!client || typeof client !== 'object') return {};
  const record = client as { baseUrl?: unknown; tenant?: unknown };
  return {
    baseUrl: typeof record.baseUrl === 'string' && record.baseUrl.trim() !== '' ? record.baseUrl.trim() : undefined,
    tenant: typeof record.tenant === 'string' && record.tenant.trim() !== '' ? record.tenant.trim() : undefined,
  };
}

export function resolveSafeAuthUrl(url: string | undefined, clientBaseUrl?: string): string | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed || /[\u0000-\u001f\u007f]/.test(trimmed)) return null;
  if (trimmed.startsWith('/')) {
    if (trimmed.startsWith('//') || trimmed.startsWith('/\\')) return null;
    return trimmed;
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  let allowedOrigin: string | null = null;
  if (clientBaseUrl) {
    try {
      const base =
        clientBaseUrl.startsWith('/') && typeof window !== 'undefined' && window.location?.origin
          ? new URL(clientBaseUrl, window.location.origin)
          : new URL(clientBaseUrl);
      allowedOrigin = base.origin;
    } catch {
      allowedOrigin = null;
    }
  } else if (typeof window !== 'undefined' && window.location?.origin) {
    allowedOrigin = window.location.origin;
  }
  if (!allowedOrigin || parsed.origin !== allowedOrigin) return null;
  return parsed.href;
}

export function buildBrokerStartUrl(client: unknown, slug: string, fallbackTenant?: string): string {
  const { baseUrl, tenant } = getClientConfig(client);
  const path = `/auth/broker/${encodeURIComponent(slug)}/start`;
  if (baseUrl) {
    return `${baseUrl.replace(/\/+$/, '')}${path}`;
  }
  const resolvedTenant = tenant ?? fallbackTenant;
  if (resolvedTenant) {
    return `/t/${encodeURIComponent(resolvedTenant)}${path}`;
  }
  return path;
}

function renderHeader(ui: KlockUIContextValue, props: HeaderSlotProps) {
  const DefaultHeader = ({ title, subtitle }: HeaderSlotProps) => (
    <div data-klock="header" className={ui.appearance.classNames?.header}>
      <h2 data-klock="title" className={ui.appearance.classNames?.title}>
        {title}
      </h2>
      {subtitle ? (
        <p data-klock="subtitle" className={ui.appearance.classNames?.subtitle}>
          {subtitle}
        </p>
      ) : null}
    </div>
  );
  const Override = ui.components.Header;
  return Override ? <Override {...props} DefaultComponent={DefaultHeader} /> : <DefaultHeader {...props} />;
}

function renderFooter(ui: KlockUIContextValue, children: ReactNode) {
  const DefaultFooter = ({ children: slot }: FooterSlotProps) =>
    slot ? (
      <div data-klock="footer" className={ui.appearance.classNames?.footer}>
        {slot}
      </div>
    ) : null;
  const Override = ui.components.Footer;
  return Override ? (
    <Override DefaultComponent={DefaultFooter}>{children}</Override>
  ) : (
    <DefaultFooter>{children}</DefaultFooter>
  );
}

function renderError(ui: KlockUIContextValue, message: string | null) {
  const DefaultError = ({ message: msg }: ErrorBannerSlotProps) =>
    msg ? (
      <p role="alert" data-klock="error" className={ui.appearance.classNames?.error}>
        {msg}
      </p>
    ) : null;
  const Override = ui.components.ErrorBanner;
  return Override ? (
    <Override message={message} DefaultComponent={DefaultError} />
  ) : (
    <DefaultError message={message} />
  );
}

function renderSubmit(ui: KlockUIContextValue, props: SubmitButtonSlotProps) {
  const DefaultSubmit = ({ loading, children, disabled, ...rest }: SubmitButtonSlotProps) => (
    <button
      type="submit"
      data-klock="button"
      className={ui.appearance.classNames?.button}
      disabled={disabled || loading}
      {...rest}
    >
      {children}
    </button>
  );
  const Override = ui.components.SubmitButton;
  return Override ? <Override {...props} DefaultComponent={DefaultSubmit} /> : <DefaultSubmit {...props} />;
}

function renderSocialButtons(ui: KlockUIContextValue, props: SocialButtonsSlotProps) {
  const DefaultSocial = ({ brokers, onSelect }: SocialButtonsSlotProps) =>
    brokers.length > 0 ? (
      <>
        <div data-klock="divider" className={ui.appearance.classNames?.divider}>
          {ui.localization.orDivider}
        </div>
        {brokers.map((b) => (
          <button
            key={b.slug}
            type="button"
            data-klock="social-button"
            className={ui.appearance.classNames?.socialButton}
            onClick={() => onSelect(b.slug)}
          >
            Continue with {b.name}
          </button>
        ))}
      </>
    ) : null;
  const Override = ui.components.SocialButtons;
  return Override ? <Override {...props} DefaultComponent={DefaultSocial} /> : <DefaultSocial {...props} />;
}

// --- <MfaChallenge /> ---

export type MfaChallengeProps = BaseUIProps & {
  mfaTicket: string;
  onSuccess?: () => void;
  onBack?: () => void;
};

export function MfaChallenge({
  mfaTicket,
  onSuccess,
  onBack,
  appearance,
  components,
  localization,
}: MfaChallengeProps) {
  const { client, user, reload } = useAuth();
  const clientConfig = getClientConfig(client);
  const ui = useKlockUI(appearance, components, localization);
  const mfa = useMfa(client);
  const [code, setCode] = useState('');

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const tokens = await mfa.verify(mfaTicket, code.replace(/\s+/g, ''));
    if (tokens) {
      await reload();
      onSuccess?.();
    }
  }

  return (
    <KlockSurface appearance={ui.appearance}>
      {renderHeader(ui, { title: ui.localization.mfaTitle, subtitle: ui.localization.mfaSubtitle })}
      <form data-klock="form" className={ui.appearance.classNames?.form} onSubmit={onSubmit}>
        <div data-klock="field" className={ui.appearance.classNames?.field}>
          <label data-klock="label" className={ui.appearance.classNames?.label} htmlFor="klk-mfa-code">
            {ui.localization.codeLabel}
          </label>
          <input
            id="klk-mfa-code"
            data-klock="input"
            className={ui.appearance.classNames?.input}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            autoComplete="one-time-code"
            required
          />
        </div>
        {renderError(ui, mfa.error?.message ?? null)}
        {renderSubmit(ui, { loading: mfa.loading, children: ui.localization.verifyButton })}
      </form>
      {renderFooter(
        ui,
        onBack ? (
          <button
            type="button"
            data-klock="link-button"
            className={ui.appearance.classNames?.linkButton}
            onClick={onBack}
          >
            {ui.localization.backToSignIn}
          </button>
        ) : null,
      )}
    </KlockSurface>
  );
}

// --- <SignIn /> ---

export type SignInProps = BaseUIProps & {
  showPasskey?: boolean;
  showEmailCode?: boolean;
  showBrokers?: boolean;
  signUpUrl?: string;
  forgotPasswordUrl?: string;
  onSuccess?: () => void;
};

export function SignIn({
  showPasskey = true,
  showEmailCode = true,
  showBrokers = true,
  signUpUrl,
  forgotPasswordUrl,
  onSuccess,
  appearance,
  components,
  localization,
}: SignInProps) {
  const { client, user, reload } = useAuth();
  const clientConfig = getClientConfig(client);
  const ui = useKlockUI(appearance, components, localization);
  const sso = useSsoDiscovery(client);
  const pwd = useSignIn(client);
  const otp = usePasswordless(client);
  const passkey = usePasskeys(client);
  const { brokers, load: loadBrokers } = useBrokers(client);

  const [step, setStep] = useState<'email' | 'sso' | 'password' | 'otp' | 'mfa'>('email');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [discovered, setDiscovered] = useState<SsoDiscovery | null>(null);
  const [mfaTicket, setMfaTicket] = useState('');

  useEffect(() => {
    if (showBrokers) void loadBrokers();
  }, [showBrokers, loadBrokers]);

  if (step === 'mfa') {
    return (
      <MfaChallenge
        mfaTicket={mfaTicket}
        appearance={appearance}
        components={components}
        localization={localization}
        onSuccess={onSuccess}
        onBack={() => setStep('password')}
      />
    );
  }

  async function handleEmailContinue(e: FormEvent) {
    e.preventDefault();
    const res = await sso.discover(email);
    const safeStartUrl = resolveSafeAuthUrl(res?.startUrl, clientConfig.baseUrl);
    if (res?.matched && safeStartUrl) {
      setDiscovered({ ...res, startUrl: safeStartUrl });
      setStep('sso');
    } else {
      setStep('password');
    }
  }

  async function handlePasswordSubmit(e: FormEvent) {
    e.preventDefault();
    const res = await pwd.signIn(email, password);
    if (!res) return;
    if (res.status === 'mfa_required') {
      setMfaTicket(res.mfaTicket);
      setStep('mfa');
      return;
    }
    await reload();
    onSuccess?.();
  }

  async function handleEmailOtpStart() {
    const ch = await otp.startEmail(email, 'otp');
    if (ch) setStep('otp');
  }

  async function handleEmailOtpVerify(e: FormEvent) {
    e.preventDefault();
    const res = await otp.verifyEmail(otpCode.replace(/\s+/g, ''));
    if (!res) return;
    if (res.status === 'mfa_required') {
      setMfaTicket(res.mfaTicket);
      setStep('mfa');
      return;
    }
    await reload();
    onSuccess?.();
  }

  async function handlePasskey() {
    const tokens = await passkey.signIn(email);
    if (tokens) {
      await reload();
      onSuccess?.();
    }
  }

  const activeError = sso.error ?? pwd.error ?? otp.error ?? passkey.error;

  return (
    <KlockSurface appearance={ui.appearance}>
      {renderHeader(ui, { title: ui.localization.signInTitle, subtitle: ui.localization.signInSubtitle })}

      {step === 'email' && (
        <form data-klock="form" className={ui.appearance.classNames?.form} onSubmit={handleEmailContinue}>
          <div data-klock="field" className={ui.appearance.classNames?.field}>
            <label data-klock="label" className={ui.appearance.classNames?.label} htmlFor="klk-signin-email">
              {ui.localization.emailLabel}
            </label>
            <input
              id="klk-signin-email"
              type="email"
              data-klock="input"
              className={ui.appearance.classNames?.input}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="username webauthn"
              required
            />
          </div>
          {renderError(ui, activeError?.message ?? null)}
          {renderSubmit(ui, { loading: sso.loading, children: ui.localization.continueButton })}
          {showPasskey && (
            <button
              type="button"
              data-klock="secondary-button"
              className={ui.appearance.classNames?.secondaryButton}
              onClick={handlePasskey}
            >
              {ui.localization.passkeyButton}
            </button>
          )}
          {showBrokers &&
            renderSocialButtons(ui, {
              brokers: brokers?.brokers ?? [],
              onSelect: (slug) => {
                if (typeof window !== 'undefined') {
                  const target = resolveSafeAuthUrl(
                    buildBrokerStartUrl(client, slug, user?.tenant),
                    clientConfig.baseUrl,
                  );
                  if (target) window.location.assign(target);
                }
              },
            })}
        </form>
      )}

      {step === 'sso' && discovered && (
        <div data-klock="form" className={ui.appearance.classNames?.form}>
          <p data-klock="subtitle" className={ui.appearance.classNames?.subtitle}>
            {discovered.name ?? discovered.provider} — {ui.localization.ssoManagedBy}
          </p>
          {(() => {
            const safeSsoUrl = resolveSafeAuthUrl(discovered.startUrl, clientConfig.baseUrl);
            return safeSsoUrl ? (
              <a
                href={safeSsoUrl}
                data-klock="button"
                className={ui.appearance.classNames?.button}
                style={{ textAlign: 'center', textDecoration: 'none' }}
              >
                {ui.localization.ssoContinueButton}
              </a>
            ) : null;
          })()}
          <button
            type="button"
            data-klock="link-button"
            className={ui.appearance.classNames?.linkButton}
            onClick={() => setStep('email')}
          >
            {ui.localization.useDifferentEmail}
          </button>
          <button
            type="button"
            data-klock="link-button"
            className={ui.appearance.classNames?.linkButton}
            onClick={() => setStep('password')}
          >
            {ui.localization.usePasswordInstead}
          </button>
        </div>
      )}

      {step === 'password' && (
        <form data-klock="form" className={ui.appearance.classNames?.form} onSubmit={handlePasswordSubmit}>
          <div data-klock="field" className={ui.appearance.classNames?.field}>
            <label data-klock="label" className={ui.appearance.classNames?.label} htmlFor="klk-signin-password">
              {ui.localization.passwordLabel}
            </label>
            <input
              id="klk-signin-password"
              type="password"
              data-klock="input"
              className={ui.appearance.classNames?.input}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
          </div>
          {renderError(ui, activeError?.message ?? null)}
          {renderSubmit(ui, { loading: pwd.loading, children: ui.localization.signInButton })}
          {showEmailCode && (
            <button
              type="button"
              data-klock="secondary-button"
              className={ui.appearance.classNames?.secondaryButton}
              onClick={handleEmailOtpStart}
            >
              {ui.localization.emailCodeButton}
            </button>
          )}
          {showPasskey && (
            <button
              type="button"
              data-klock="secondary-button"
              className={ui.appearance.classNames?.secondaryButton}
              onClick={handlePasskey}
            >
              {ui.localization.passkeyButton}
            </button>
          )}
        </form>
      )}

      {step === 'otp' && (
        <form data-klock="form" className={ui.appearance.classNames?.form} onSubmit={handleEmailOtpVerify}>
          <div data-klock="field" className={ui.appearance.classNames?.field}>
            <label data-klock="label" className={ui.appearance.classNames?.label} htmlFor="klk-signin-otp">
              {ui.localization.codeLabel}
            </label>
            <input
              id="klk-signin-otp"
              data-klock="input"
              className={ui.appearance.classNames?.input}
              value={otpCode}
              onChange={(e) => setOtpCode(e.target.value)}
              autoComplete="one-time-code"
              required
            />
          </div>
          {renderError(ui, activeError?.message ?? null)}
          {renderSubmit(ui, { loading: otp.loading, children: ui.localization.verifyButton })}
          <button
            type="button"
            data-klock="link-button"
            className={ui.appearance.classNames?.linkButton}
            onClick={() => setStep('password')}
          >
            {ui.localization.usePasswordInstead}
          </button>
        </form>
      )}

      {renderFooter(
        ui,
        <>
          {forgotPasswordUrl ? (
            <a href={forgotPasswordUrl} data-klock="link-button" className={ui.appearance.classNames?.linkButton}>
              {ui.localization.forgotPasswordLink}
            </a>
          ) : null}
          {signUpUrl ? (
            <a href={signUpUrl} data-klock="link-button" className={ui.appearance.classNames?.linkButton}>
              {ui.localization.signUpButton}
            </a>
          ) : null}
        </>,
      )}
    </KlockSurface>
  );
}

// --- <SignUp /> ---

export type SignUpProps = BaseUIProps & {
  signInUrl?: string;
  onSuccess?: () => void;
};

export function SignUp({ signInUrl, onSuccess, appearance, components, localization }: SignUpProps) {
  const { client, user, reload } = useAuth();
  const clientConfig = getClientConfig(client);
  const ui = useKlockUI(appearance, components, localization);
  const reg = useSignUp(client);
  const [step, setStep] = useState<'signup' | 'verify'>('signup');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [enrollmentToken, setEnrollmentToken] = useState<string | undefined>();
  const [code, setCode] = useState('');
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);

  async function handleSignUp(e: FormEvent) {
    e.preventDefault();
    const res = await reg.signUp(email, password);
    if (res) {
      setEnrollmentToken(res.enrollmentToken);
      setStep('verify');
    }
  }

  async function handleVerify(e: FormEvent) {
    e.preventDefault();
    setVerifying(true);
    setVerifyError(null);
    try {
      const { response, error } = await client.POST('/auth/email/verify', {
        body: { code, ...(enrollmentToken ? { enrollmentToken } : {}) },
      });
      if (!response.ok) throw new Error(error?.message ?? 'Verification failed');
      await reload();
      onSuccess?.();
    } catch (cause) {
      setVerifyError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setVerifying(false);
    }
  }

  return (
    <KlockSurface appearance={ui.appearance}>
      {renderHeader(ui, {
        title: step === 'signup' ? ui.localization.signUpTitle : ui.localization.verifyEmailTitle,
        subtitle: step === 'signup' ? ui.localization.signUpSubtitle : undefined,
      })}
      {step === 'signup' ? (
        <form data-klock="form" className={ui.appearance.classNames?.form} onSubmit={handleSignUp}>
          <div data-klock="field" className={ui.appearance.classNames?.field}>
            <label data-klock="label" className={ui.appearance.classNames?.label} htmlFor="klk-signup-email">
              {ui.localization.emailLabel}
            </label>
            <input
              id="klk-signup-email"
              type="email"
              data-klock="input"
              className={ui.appearance.classNames?.input}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
          <div data-klock="field" className={ui.appearance.classNames?.field}>
            <label data-klock="label" className={ui.appearance.classNames?.label} htmlFor="klk-signup-password">
              {ui.localization.passwordLabel}
            </label>
            <input
              id="klk-signup-password"
              type="password"
              data-klock="input"
              className={ui.appearance.classNames?.input}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={8}
              required
            />
          </div>
          {renderError(ui, reg.error?.message ?? null)}
          {renderSubmit(ui, { loading: reg.loading, children: ui.localization.signUpButton })}
        </form>
      ) : (
        <form data-klock="form" className={ui.appearance.classNames?.form} onSubmit={handleVerify}>
          <div data-klock="field" className={ui.appearance.classNames?.field}>
            <label data-klock="label" className={ui.appearance.classNames?.label} htmlFor="klk-verify-code">
              {ui.localization.codeLabel}
            </label>
            <input
              id="klk-verify-code"
              data-klock="input"
              className={ui.appearance.classNames?.input}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              required
            />
          </div>
          {renderError(ui, verifyError)}
          {renderSubmit(ui, { loading: verifying, children: ui.localization.verifyButton })}
          <button
            type="button"
            data-klock="secondary-button"
            className={ui.appearance.classNames?.secondaryButton}
            onClick={() => void client.POST('/auth/email/resend', { body: { email, ...(enrollmentToken ? { enrollmentToken } : {}) } })}
          >
            {ui.localization.resendCodeButton}
          </button>
        </form>
      )}
      {renderFooter(
        ui,
        signInUrl ? (
          <a href={signInUrl} data-klock="link-button" className={ui.appearance.classNames?.linkButton}>
            {ui.localization.backToSignIn}
          </a>
        ) : null,
      )}
    </KlockSurface>
  );
}

// --- <ForgotPassword /> ---

export type ForgotPasswordProps = BaseUIProps & {
  signInUrl?: string;
  onSuccess?: () => void;
};

export function ForgotPassword({
  signInUrl,
  onSuccess,
  appearance,
  components,
  localization,
}: ForgotPasswordProps) {
  const { client } = useAuth();
  const ui = useKlockUI(appearance, components, localization);
  const flow = usePasswordless(client);
  const [step, setStep] = useState<'request' | 'reset'>('request');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');

  async function handleRequest(e: FormEvent) {
    e.preventDefault();
    if (await flow.forgotPassword(email)) setStep('reset');
  }

  async function handleReset(e: FormEvent) {
    e.preventDefault();
    if (await flow.resetPassword(code, password)) onSuccess?.();
  }

  return (
    <KlockSurface appearance={ui.appearance}>
      {renderHeader(ui, {
        title: step === 'request' ? ui.localization.forgotPasswordTitle : ui.localization.resetPasswordTitle,
      })}
      {step === 'request' ? (
        <form data-klock="form" className={ui.appearance.classNames?.form} onSubmit={handleRequest}>
          <div data-klock="field" className={ui.appearance.classNames?.field}>
            <label data-klock="label" className={ui.appearance.classNames?.label} htmlFor="klk-forgot-email">
              {ui.localization.emailLabel}
            </label>
            <input
              id="klk-forgot-email"
              type="email"
              data-klock="input"
              className={ui.appearance.classNames?.input}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
          {renderError(ui, flow.error?.message ?? null)}
          {renderSubmit(ui, { loading: flow.loading, children: ui.localization.continueButton })}
        </form>
      ) : (
        <form data-klock="form" className={ui.appearance.classNames?.form} onSubmit={handleReset}>
          <div data-klock="field" className={ui.appearance.classNames?.field}>
            <label data-klock="label" className={ui.appearance.classNames?.label} htmlFor="klk-reset-code">
              {ui.localization.codeLabel}
            </label>
            <input
              id="klk-reset-code"
              data-klock="input"
              className={ui.appearance.classNames?.input}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              required
            />
          </div>
          <div data-klock="field" className={ui.appearance.classNames?.field}>
            <label data-klock="label" className={ui.appearance.classNames?.label} htmlFor="klk-reset-pw">
              {ui.localization.newPasswordLabel}
            </label>
            <input
              id="klk-reset-pw"
              type="password"
              data-klock="input"
              className={ui.appearance.classNames?.input}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={8}
              required
            />
          </div>
          {renderError(ui, flow.error?.message ?? null)}
          {renderSubmit(ui, { loading: flow.loading, children: ui.localization.saveButton })}
        </form>
      )}
      {renderFooter(
        ui,
        signInUrl ? (
          <a href={signInUrl} data-klock="link-button" className={ui.appearance.classNames?.linkButton}>
            {ui.localization.backToSignIn}
          </a>
        ) : null,
      )}
    </KlockSurface>
  );
}

// --- <UserProfile /> ---

export type UserProfileProps = BaseUIProps;

export function UserProfile({ appearance, components, localization }: UserProfileProps) {
  const { client, user, signOut } = useAuth();
  const ui = useKlockUI(appearance, components, localization);
  const profile = useProfile(client);
  const sessionsHook = useSessions(client);
  const passkeysHook = usePasskeys(client);
  const [name, setName] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  useEffect(() => {
    if (user) {
      void sessionsHook.list();
      void passkeysHook.list();
    }
  }, [user]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <KlockSurface appearance={ui.appearance}>
      {renderHeader(ui, { title: ui.localization.profileTitle, subtitle: user?.email })}
      <form
        data-klock="form"
        className={ui.appearance.classNames?.form}
        onSubmit={async (e) => {
          e.preventDefault();
          await profile.update({ name });
        }}
      >
        <div data-klock="field" className={ui.appearance.classNames?.field}>
          <label data-klock="label" className={ui.appearance.classNames?.label} htmlFor="klk-profile-name">
            {ui.localization.nameLabel}
          </label>
          <input
            id="klk-profile-name"
            data-klock="input"
            className={ui.appearance.classNames?.input}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        {renderSubmit(ui, { loading: profile.loading, children: ui.localization.saveButton })}
      </form>

      <form
        data-klock="form"
        className={ui.appearance.classNames?.form}
        style={{ marginTop: 18 }}
        onSubmit={async (e) => {
          e.preventDefault();
          if (await profile.changePassword(currentPassword, newPassword)) {
            setCurrentPassword('');
            setNewPassword('');
          }
        }}
      >
        <div data-klock="field" className={ui.appearance.classNames?.field}>
          <label data-klock="label" className={ui.appearance.classNames?.label} htmlFor="klk-pw-current">
            {ui.localization.currentPasswordLabel}
          </label>
          <input
            id="klk-pw-current"
            type="password"
            data-klock="input"
            className={ui.appearance.classNames?.input}
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
          />
        </div>
        <div data-klock="field" className={ui.appearance.classNames?.field}>
          <label data-klock="label" className={ui.appearance.classNames?.label} htmlFor="klk-pw-new">
            {ui.localization.newPasswordLabel}
          </label>
          <input
            id="klk-pw-new"
            type="password"
            data-klock="input"
            className={ui.appearance.classNames?.input}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
          />
        </div>
        {renderError(ui, profile.error?.message ?? null)}
        <button
          type="submit"
          data-klock="secondary-button"
          className={ui.appearance.classNames?.secondaryButton}
          disabled={profile.loading}
        >
          {ui.localization.saveButton}
        </button>
      </form>

      <div style={{ marginTop: 18 }}>
        <strong data-klock="label" className={ui.appearance.classNames?.label}>
          {ui.localization.sessionsTitle}
        </strong>
        {sessionsHook.sessions.length === 0 ? (
          <p data-klock="subtitle" className={ui.appearance.classNames?.subtitle}>
            {ui.localization.noSessionsText}
          </p>
        ) : (
          sessionsHook.sessions.map((s) => (
            <div key={s.id} style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8 }}>
              <span style={{ fontSize: 13 }}>{(s as { device?: string }).device ?? s.id}</span>
              <button
                type="button"
                data-klock="link-button"
                className={ui.appearance.classNames?.linkButton}
                onClick={() => void sessionsHook.revoke(s.id)}
              >
                {ui.localization.revokeButton}
              </button>
            </div>
          ))
        )}
      </div>

      <div style={{ marginTop: 18 }} data-klock="passkeys">
        <strong data-klock="label" className={ui.appearance.classNames?.label}>
          {ui.localization.passkeysTitle}
        </strong>
        {renderError(ui, passkeysHook.error?.message ?? null)}
        {passkeysHook.passkeys.length === 0 ? (
          <p data-klock="subtitle" className={ui.appearance.classNames?.subtitle}>
            {ui.localization.noPasskeysText}
          </p>
        ) : (
          passkeysHook.passkeys.map((pk) => (
            <div key={pk.id} style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8 }}>
              <span style={{ fontSize: 13 }}>{pk.name || pk.id}</span>
              <button
                type="button"
                data-klock="link-button"
                className={ui.appearance.classNames?.linkButton}
                disabled={passkeysHook.loading}
                onClick={() => void passkeysHook.remove(pk.id)}
              >
                {ui.localization.removePasskeyButton}
              </button>
            </div>
          ))
        )}
        <button
          type="button"
          data-klock="secondary-button"
          className={ui.appearance.classNames?.secondaryButton}
          style={{ marginTop: 8 }}
          disabled={passkeysHook.loading}
          onClick={async () => {
            if (await passkeysHook.register()) {
              await passkeysHook.list();
            }
          }}
        >
          {ui.localization.addPasskeyButton}
        </button>
      </div>

      {renderFooter(
        ui,
        <button
          type="button"
          data-klock="secondary-button"
          className={ui.appearance.classNames?.secondaryButton}
          onClick={() => void signOut()}
        >
          {ui.localization.signOutButton}
        </button>,
      )}
    </KlockSurface>
  );
}

// --- <OrgSwitcher /> ---

export type OrgSwitcherProps = BaseUIProps & {
  organizations: Array<{ id: string; name: string }>;
  onSwitch?: (orgId: string) => void;
  onError?: (error: Error) => void;
};

export function OrgSwitcher({
  organizations,
  onSwitch,
  onError,
  appearance,
  components,
  localization,
}: OrgSwitcherProps) {
  const { orgId, switchOrganization } = useOrganization();
  const ui = useKlockUI(appearance, components, localization);
  const [switching, setSwitching] = useState(false);
  const [switchError, setSwitchError] = useState<string | null>(null);

  return (
    <KlockSurface appearance={ui.appearance} bare>
      <div data-klock="org-switcher" className={ui.appearance.classNames?.orgSwitcher}>
        <label data-klock="label" className={ui.appearance.classNames?.label} htmlFor="klk-org-select">
          {ui.localization.orgLabel}
        </label>
        <select
          id="klk-org-select"
          data-klock="input"
          className={ui.appearance.classNames?.input}
          value={orgId ?? ''}
          disabled={switching}
          onChange={async (e) => {
            const next = e.target.value;
            setSwitching(true);
            setSwitchError(null);
            try {
              await switchOrganization(next);
              onSwitch?.(next);
            } catch (cause) {
              const err = cause instanceof Error ? cause : new Error(String(cause));
              setSwitchError(err.message);
              onError?.(err);
            } finally {
              setSwitching(false);
            }
          }}
        >
          {organizations.map((org) => (
            <option key={org.id} value={org.id}>
              {org.name}
            </option>
          ))}
        </select>
        {renderError(ui, switchError)}
      </div>
    </KlockSurface>
  );
}
