import { useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Database,
  Download,
  KeyRound,
  LockKeyhole,
  Orbit,
  Radio,
  ShieldCheck,
  Sparkles,
  UserRoundCheck,
} from "lucide-react";
import type { HealthResponse, SessionResponse } from "../../shared/api";

interface LandingProps {
  health: HealthResponse | null;
  session: SessionResponse | null;
  busy: string | null;
  notice: string | null;
  onOAuth: () => void;
  onDeveloper: (friendCode: string) => void;
  onDemo: () => void;
}

export function Landing({
  health,
  session,
  busy,
  notice,
  onOAuth,
  onDeveloper,
  onDemo,
}: LandingProps) {
  const [friendCode, setFriendCode] = useState("");
  const [touched, setTouched] = useState(false);
  const normalizedCode = friendCode.replace(/\s+/g, "");
  const friendCodeValid = /^\d{8,18}$/.test(normalizedCode);
  const isBusy = busy !== null;

  return (
    <div className="landing-shell">
      <header className="site-header">
        <a className="brand-lockup" href="/" aria-label="返回首页">
          <span className="brand-glyph">
            <Orbit size={19} strokeWidth={2.4} />
          </span>
          <span>
            <b>CHUNITHM</b>
            <small>2026 YEAR IN RHYTHM</small>
          </span>
        </a>
        <div className="header-status">
          <span className="pulse-dot" />
          官方 API · 本地分析
        </div>
      </header>

      <main className="landing-main">
        <section className="hero-grid">
          <motion.div
            className="hero-copy"
            initial={{ opacity: 0, y: 22 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
          >
            <div className="eyebrow">
              <Radio size={14} />
              CHUNITHM 2026 · LXNS OFFICIAL DATA
            </div>
            <h1>
              你的 CHUNITHM 2026，
              <span>用数据完整记录。</span>
            </h1>
            <p className="hero-lead">
              查看 Rating 变化、成绩分布、年度高光、曲风与 BPM 偏好，并导出 A4 高清年度报告。
            </p>
            <div className="hero-proof">
              <span>
                <ShieldCheck size={16} /> OAuth read_player 优先
              </span>
              <span>
                <Database size={16} /> SQLite 本地缓存
              </span>
              <span><Download size={16} /> A4 2× / 3× 高清 PNG</span>
            </div>
          </motion.div>

          <motion.div
            className="hero-art"
            initial={{ opacity: 0, scale: 0.94, rotate: -1.5 }}
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            transition={{ duration: 0.9, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
            aria-hidden="true"
          >
            <div className="orbit orbit-a" />
            <div className="orbit orbit-b" />
            <div className="orbit orbit-c" />
            <div className="hero-year">2026</div>
            <div className="hero-orb-label">
              <span>YOUR RHYTHM</span>
              <strong>ARCHIVED</strong>
            </div>
            <div className="art-chip chip-one">RATING</div>
            <div className="art-chip chip-two">OVER POWER</div>
            <div className="art-chip chip-three">TRACKS</div>
            <div className="scanline" />
          </motion.div>
        </section>

        {notice ? (
          <div className="notice-banner" role="alert">
            <LockKeyhole size={17} />
            <span>{notice}</span>
          </div>
        ) : null}

        <motion.section
          className="connect-section"
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.65, delay: 0.18 }}
        >
          <div className="section-heading">
            <div>
              <span className="section-index">CONNECT / 01</span>
              <h2>选择数据入口</h2>
            </div>
            <p>所有密钥只保存在服务端环境变量或加密会话中，不会写入浏览器脚本。</p>
          </div>

          <div className="connect-grid">
            <article className={`connect-card connect-card-primary ${health?.features.oauthConfigured ? "" : "is-disabled"}`}>
              <div className="card-topline">
                <span className="icon-box cyan">
                  <UserRoundCheck size={21} />
                </span>
                <span className="recommend-tag">推荐</span>
              </div>
              <h3>OAuth 连接 LXNS</h3>
              <p>
                把同一个网址分享给任何人。访客用各自的 LXNS 账号登录并授权读取玩家、用户资料与基本资料，只会访问授权账号的数据。
              </p>
              <ul className="feature-list">
                <li><CheckCircle2 size={15} /> 无需本站注册，登录由 LXNS 官方完成</li>
                <li><CheckCircle2 size={15} /> 每个浏览器独立会话，不共享他人成绩</li>
                <li><CheckCircle2 size={15} /> 令牌仅存于服务端并自动刷新</li>
              </ul>
              {health?.features.oauthConfigured ? (
                <button className="primary-button" onClick={onOAuth} disabled={isBusy}>
                  {busy === "oauth" ? <span className="spinner" /> : <Sparkles size={17} />}
                  {session?.authenticated ? "重新授权 LXNS" : "前往 LXNS 授权"}
                  <ArrowRight size={17} />
                </button>
              ) : (
                <div className="config-hint">
                  <KeyRound size={16} />
                  <span>待配置：在服务端设置 OAUTH_CLIENT_ID 与回调地址后启用。</span>
                </div>
              )}
            </article>

            <article className={`connect-card ${health?.features.developerConfigured ? "" : "is-muted"}`}>
              <div className="card-topline">
                <span className="icon-box magenta">
                  <KeyRound size={21} />
                </span>
                <span className="secondary-tag">缓存成绩</span>
              </div>
              <h3>好友码 + 开发者 API</h3>
              <p>输入好友码，使用服务端配置的开发者密钥读取玩家已授权的缓存数据。</p>
              {health?.features.developerConfigured ? (
                <form
                  className="friend-code-form"
                  onSubmit={(event) => {
                    event.preventDefault();
                    setTouched(true);
                    if (friendCodeValid && !isBusy) onDeveloper(normalizedCode);
                  }}
                >
                  <label htmlFor="friend-code">好友码</label>
                  <div className="input-button-row">
                    <input
                      id="friend-code"
                      inputMode="numeric"
                      autoComplete="off"
                      maxLength={18}
                      placeholder="输入 8–18 位数字"
                      value={friendCode}
                      onChange={(event) => setFriendCode(event.target.value.replace(/\D/g, ""))}
                      onBlur={() => setTouched(true)}
                      aria-invalid={touched && !friendCodeValid}
                    />
                    <button className="secondary-button" type="submit" disabled={isBusy || (touched && !friendCodeValid)}>
                      {busy === "developer" ? <span className="spinner" /> : <ArrowRight size={17} />}
                      生成
                    </button>
                  </div>
                  {touched && !friendCodeValid ? (
                    <span className="field-error">好友码需为 8–18 位纯数字。</span>
                  ) : null}
                </form>
              ) : (
                <div className="config-hint">
                  <KeyRound size={16} />
                  <span>待配置：在服务端 .env 设置 LXNS_DEVELOPER_API_KEY。</span>
                </div>
              )}
            </article>

            <article className="connect-card demo-card">
              <div className="card-topline">
                <span className="icon-box lime">
                  <BarChart3 size={21} />
                </span>
                <span className="secondary-tag">仅预览版式</span>
              </div>
              <h3>合成演示报告</h3>
              <p>无需登录即可预览六个章节、交互和 A4 图片导出。演示玩家与成绩由程序生成，页面和图片保留 DEMO 标记。</p>
              <div className="demo-warning">
                <LockKeyhole size={16} />
                <span>演示数值不是任何真实玩家的成绩。</span>
              </div>
              <button className="ghost-button" onClick={onDemo} disabled={isBusy}>
                {busy === "demo" ? <span className="spinner" /> : <Sparkles size={17} />}
                打开合成演示
                <ArrowRight size={17} />
              </button>
            </article>
          </div>
        </motion.section>

        <section className="method-strip">
          <div>
            <span className="method-number">01</span>
            <b>官方数据</b>
            <p>数据来自 LXNS API 与官方曲目资源。</p>
          </div>
          <div>
            <span className="method-number">02</span>
            <b>口径统一</b>
            <p>年度上传、Rating 趋势与当前成绩分别统计。</p>
          </div>
          <div>
            <span className="method-number">03</span>
            <b>高清导出</b>
            <p>导出 A4 纵向图片，也可按章节拆分下载。</p>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <span>CHUNITHM 2026 Annual Report · 非官方粉丝项目</span>
        <span>数据来源：LXNS 官方 API · 生成过程不向无关第三方上传玩家数据</span>
      </footer>
    </div>
  );
}
