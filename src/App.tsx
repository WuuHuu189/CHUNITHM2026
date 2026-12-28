import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, LoaderCircle, Orbit, X } from "lucide-react";
import type { HealthResponse, ReportEnvelope, SessionResponse } from "../shared/api";
import type { ReportSource } from "../shared/report";
import { api, humanizeError } from "./api";
import { Landing } from "./components/Landing";
import { ReportView } from "./components/ReportView";

interface LastRequest {
  source: ReportSource;
  friendCode?: string;
}

export default function App() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [session, setSession] = useState<SessionResponse | null>(null);
  const [envelope, setEnvelope] = useState<ReportEnvelope | null>(null);
  const [busy, setBusy] = useState<string | null>("boot");
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const lastRequest = useRef<LastRequest | null>(null);
  const booted = useRef(false);

  const loadReport = useCallback(
    async (source: ReportSource, friendCode?: string, silent = false) => {
      lastRequest.current = { source, friendCode };
      if (!silent) setBusy(source);
      setError(null);
      try {
        const data =
          source === "demo"
            ? await api.demo()
            : await api.report(source, friendCode);
        setEnvelope(data);
        window.scrollTo({ top: 0, behavior: "auto" });
      } catch (cause) {
        setError(humanizeError(cause));
      } finally {
        if (!silent) setBusy(null);
      }
    },
    [],
  );

  useEffect(() => {
    if (booted.current) return;
    booted.current = true;
    const params = new URLSearchParams(window.location.search);
    const hadAuthError = params.has("auth_error");
    const authNotice =
      params.get("auth_error") ??
      (params.get("auth") === "success" ? "LXNS 授权已完成，正在读取你的官方数据。" : null);
    if (authNotice) {
      setNotice(authNotice);
      params.delete("auth");
      params.delete("auth_error");
      const query = params.toString();
      window.history.replaceState({}, "", `${window.location.pathname}${query ? `?${query}` : ""}`);
    }
    void (async () => {
      const [healthResult, sessionResult] = await Promise.allSettled([
        api.health(),
        api.session(),
      ]);
      if (healthResult.status === "fulfilled") setHealth(healthResult.value);
      else setError(humanizeError(healthResult.reason));
      if (sessionResult.status === "fulfilled") {
        setSession(sessionResult.value);
        const requiredScopes =
          healthResult.status === "fulfilled" && healthResult.value.features.oauthConfigured
            ? healthResult.value.oauth.scopes
            : [];
        const grantedScopes = new Set((sessionResult.value.scope ?? "").split(/\s+/).filter(Boolean));
        const missingScopes = requiredScopes.filter((scope) => !grantedScopes.has(scope));
        if (
          sessionResult.value.authenticated &&
          missingScopes.length > 0 &&
          !hadAuthError
        ) {
          setBusy("oauth");
          window.location.assign(api.oauthStartUrl);
          return;
        }
        if (sessionResult.value.authenticated && params.get("auth") !== "error") {
          await loadReport("oauth", undefined, true);
        }
      }
      setBusy(null);
    })();
  }, [loadReport]);

  const handleOAuth = () => {
    setBusy("oauth");
    window.location.assign(api.oauthStartUrl);
  };

  const handleDeveloper = (friendCode: string) => {
    void loadReport("developer", friendCode);
  };

  const handleDemo = () => {
    void loadReport("demo");
  };

  const handleRefresh = async () => {
    if (!lastRequest.current || refreshing) return;
    setRefreshing(true);
    setError(null);
    try {
      const { source, friendCode } = lastRequest.current;
      const data = await api.refresh(source, friendCode);
      setEnvelope(data);
    } catch (cause) {
      setError(humanizeError(cause));
    } finally {
      setRefreshing(false);
    }
  };

  const handleBack = () => {
    setEnvelope(null);
    lastRequest.current = null;
    setError(null);
    window.scrollTo({ top: 0, behavior: "auto" });
    void api.session().then(setSession).catch(() => undefined);
  };

  const handleLogout = async () => {
    try {
      await api.logout();
      setSession({ authenticated: false, source: null, scope: null, expiresAt: null, canRefresh: false });
      setEnvelope(null);
      lastRequest.current = null;
      setNotice("已退出 OAuth 会话，本地会话令牌已删除。");
    } catch (cause) {
      setError(humanizeError(cause));
    }
  };

  return (
    <div className="app-frame">
      <div className="global-noise" aria-hidden="true" />
      <div className="global-glow glow-left" aria-hidden="true" />
      <div className="global-glow glow-right" aria-hidden="true" />

      {envelope ? (
        <ReportView
          report={envelope.report}
          source={envelope.report.dataQuality.source}
          refreshing={refreshing}
          onBack={handleBack}
          onRefresh={() => void handleRefresh()}
          onLogout={session?.authenticated ? () => void handleLogout() : undefined}
        />
      ) : (
        <Landing
          health={health}
          session={session}
          busy={busy === "boot" ? null : busy}
          notice={error ?? notice}
          onOAuth={handleOAuth}
          onDeveloper={handleDeveloper}
          onDemo={handleDemo}
        />
      )}

      {busy && busy !== "boot" && busy !== "oauth" ? (
        <div className="busy-overlay" role="status" aria-live="polite">
          <div className="busy-card">
            <span className="busy-orbit"><Orbit size={32} /><i /></span>
            <b>{busy === "demo" ? "正在编排演示档案" : "正在读取 LXNS 官方数据"}</b>
            <span>
              {busy === "demo"
                ? "准备真实曲目元数据并合成演示指标…"
                : "首次会完整扫描今年游玩曲目的成绩历史，通常需要 1–2 分钟；结果会缓存 24 小时。"}
            </span>
            <LoaderCircle className="spin" size={20} />
          </div>
        </div>
      ) : null}

      {busy === "boot" ? (
        <div className="boot-screen">
          <Orbit size={32} />
          <span>正在校准年度档案…</span>
        </div>
      ) : null}

      {envelope && error ? (
        <div className="floating-error" role="alert">
          <AlertTriangle size={18} />
          <span>{error}</span>
          <button onClick={() => setError(null)} aria-label="关闭错误提示"><X size={17} /></button>
        </div>
      ) : null}
    </div>
  );
}
