import { FormEvent, ReactNode, useEffect, useMemo, useState } from "react";
import ProductWorkspace, { ProductView } from "./ProductWorkspace";

type Route = "home" | "login" | "terms" | "privacy" | ProductView;

const Icon = ({ name, size = 18 }: { name: string; size?: number }) => {
  const paths: Record<string, ReactNode> = {
    arrow: <><path d="M5 12h14M14 7l5 5-5 5" /></>,
    check: <path d="m5 12 4 4L19 6" />,
    shield: <><path d="M12 3 5 6v5c0 4.5 2.8 8 7 10 4.2-2 7-5.5 7-10V6l-7-3Z" /><path d="m9 12 2 2 4-4" /></>,
    spark: <><path d="m12 3 1.4 4.6L18 9l-4.6 1.4L12 15l-1.4-4.6L6 9l4.6-1.4L12 3Z" /><path d="m18 15 .7 2.3L21 18l-2.3.7L18 21l-.7-2.3L15 18l2.3-.7L18 15Z" /></>,
    eye: <><path d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6Z" /><circle cx="12" cy="12" r="2.5" /></>,
    search: <><circle cx="11" cy="11" r="7" /><path d="m16.5 16.5 4 4" /></>,
    download: <><path d="M12 3v12m-4-4 4 4 4-4M5 20h14" /></>,
    menu: <><path d="M4 8h16M4 16h16" /></>,
    close: <><path d="m6 6 12 12M18 6 6 18" /></>,
    chevron: <path d="m8 10 4 4 4-4" />,
    lock: <><rect x="5" y="10" width="14" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
};

const Logo = ({ light = false }: { light?: boolean }) => (
  <button className={`logo ${light ? "logo-light" : ""}`} onClick={() => navigate("home")} aria-label="Forestye home">
    <span className="logo-mark"><i /><i /><i /></span>
    <span>FORESTYE</span>
  </button>
);

function navigate(route: Route) {
  const url = route === "home" ? "/welcome" : route === "dashboard" ? "/" : route === "analyse" || route === "compare" || route === "data" || route === "ml-lab" ? `/app/${route}` : `/${route}`;
  window.history.pushState({}, "", url);
  window.dispatchEvent(new PopStateEvent("popstate"));
  window.scrollTo({ top: 0, behavior: "smooth" });
}

const Button = ({ children, variant = "primary", onClick, type = "button", disabled = false }: {
  children: ReactNode; variant?: "primary" | "secondary" | "ghost"; onClick?: () => void; type?: "button" | "submit"; disabled?: boolean;
}) => {
  const [sweeping, setSweeping] = useState(false);
  const handleClick = () => {
    if (disabled || sweeping) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      onClick?.();
      return;
    }
    setSweeping(true);
    if (onClick) {
      window.setTimeout(onClick, 420);
    } else {
      window.setTimeout(() => setSweeping(false), 520);
    }
  };
  const trackPointer = (event: React.PointerEvent<HTMLButtonElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty("--mx", ((event.clientX - bounds.left) / bounds.width).toFixed(3));
    event.currentTarget.style.setProperty("--my", ((event.clientY - bounds.top) / bounds.height).toFixed(3));
  };
  const resetPointer = (event: React.PointerEvent<HTMLButtonElement>) => {
    event.currentTarget.style.setProperty("--mx", ".5");
    event.currentTarget.style.setProperty("--my", ".5");
  };
  return <button type={type} disabled={disabled} onClick={handleClick} onPointerMove={trackPointer} onPointerLeave={resetPointer} className={`btn btn-${variant} ${sweeping ? "is-sweeping" : ""}`}>
    <span className="btn-liquid" aria-hidden="true">
      <span className="btn-blob btn-blob-green" />
      <span className="btn-blob btn-blob-violet" />
      <span className="btn-blob btn-blob-mix" />
    </span>
    <span className="btn-glass" aria-hidden="true" />
    <span className="btn-content">{children}</span>
  </button>;
};

const Chart = ({ peers = false, light = false }: { peers?: boolean; light?: boolean }) => (
  <svg className="chart" viewBox="0 0 720 300" role="img" aria-label="Two year stock performance chart">
    <defs>
      <linearGradient id="line" x1="0" x2="1"><stop stopColor="#7C3AED" /><stop offset=".55" stopColor="#A78BFA" /><stop offset="1" stopColor="#22D3EE" /></linearGradient>
      <linearGradient id="fill" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#7C3AED" stopOpacity=".25" /><stop offset="1" stopColor="#7C3AED" stopOpacity="0" /></linearGradient>
    </defs>
    {[55, 110, 165, 220, 275].map(y => <line key={y} x1="0" y1={y} x2="720" y2={y} stroke={light ? "#fff" : "#0F1724"} opacity=".1" />)}
    {peers && <path className="chart-peer delay-2" d="M0 255 C85 220 120 245 180 198 S300 205 360 150 460 185 520 120 630 90 720 108" stroke="#A78BFA" />}
    {peers && <path className="chart-peer" d="M0 238 C70 205 135 214 190 178 S280 198 350 190 430 120 510 142 630 130 720 72" stroke="#22D3EE" />}
    <path d="M0 260 C55 250 80 195 135 220 S220 170 265 180 320 95 370 140 440 112 480 125 525 50 575 84 625 58 720 28 L720 300 L0 300Z" fill="url(#fill)" />
    <path className="chart-main" d="M0 260 C55 250 80 195 135 220 S220 170 265 180 320 95 370 140 440 112 480 125 525 50 575 84 625 58 720 28" stroke="url(#line)" />
    <circle cx="720" cy="28" r="6" fill="#22D3EE" className="pulse-dot" />
  </svg>
);

const Eyebrow = ({ children, dark = false }: { children: ReactNode; dark?: boolean }) => <div className={`eyebrow ${dark ? "on-dark" : ""}`}><span /><>{children}</></div>;

const Nav = () => {
  const [menu, setMenu] = useState(false);
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    const scroll = () => {
      setHidden(window.scrollY > last && window.scrollY > 160);
      last = window.scrollY;
      const max = document.documentElement.scrollHeight - innerHeight;
      document.documentElement.style.setProperty("--progress", `${max ? (scrollY / max) * 100 : 0}%`);
    };
    addEventListener("scroll", scroll, { passive: true });
    return () => removeEventListener("scroll", scroll);
  }, []);
  return <>
    <div className={`top-progress ${hidden ? "nav-hidden" : ""}`} />
    <nav className={`nav glass ${hidden ? "nav-hidden" : ""}`}>
      <Logo light />
      <div className="nav-links">
        <a href="#how">How it works</a><a href="#methods">Methods</a><a href="#pricing">Pricing</a><a href="#trust">Trust</a>
      </div>
      <div className="nav-actions">
        <Button variant="ghost" onClick={() => navigate("dashboard")}>Log in</Button>
        <Button onClick={() => navigate("dashboard")}>Get started <Icon name="arrow" /></Button>
      </div>
    </nav>
    <div className="mobile-nav glass">
      <Logo light />
      <button className="icon-btn" onClick={() => setMenu(!menu)} aria-label="Toggle menu"><Icon name={menu ? "close" : "menu"} /></button>
    </div>
    {menu && <div className="mobile-sheet">
      <a href="#how" onClick={() => setMenu(false)}>How it works</a><a href="#methods" onClick={() => setMenu(false)}>Methods</a>
      <a href="#pricing" onClick={() => setMenu(false)}>Pricing</a><Button onClick={() => navigate("dashboard")}>Get started</Button>
    </div>}
  </>;
};

const Stat = ({ value, label }: { value: string; label: string }) => <div className="stat"><strong>{value}</strong><span>{label}</span></div>;

const Chapter = ({ index, eyebrow, title, text, dark = false, children, id }: {
  index: string; eyebrow: string; title: ReactNode; text: string; dark?: boolean; children: ReactNode; id?: string;
}) => (
  <section id={id} className={`chapter ${dark ? "dark-section" : "light-section"}`}>
    <div className="morph-shape morph-one" aria-hidden="true" />
    <div className="morph-shape morph-two" aria-hidden="true" />
    <div className="chapter-number">{index} / 07</div>
    <div className="section-inner chapter-grid">
      <div className="chapter-copy reveal">
        <Eyebrow dark={dark}>{eyebrow}</Eyebrow>
        <h2>{title}</h2><p>{text}</p>
        <div className="complete"><span><Icon name="check" size={14} /></span> Analysis complete</div>
      </div>
      <div className="chapter-visual reveal">{children}</div>
    </div>
  </section>
);

function Landing() {
  useEffect(() => {
    let frame = 0;
    const updateMotion = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const y = window.scrollY;
        document.documentElement.style.setProperty("--scroll-wave", `${Math.sin(y / 260)}`);
      });
    };
    const updatePointer = (event: PointerEvent) => {
      document.documentElement.style.setProperty("--mouse-x", `${event.clientX}px`);
      document.documentElement.style.setProperty("--mouse-y", `${event.clientY}px`);
      document.documentElement.style.setProperty("--cursor-x", `${(event.clientX / innerWidth - .5) * 2}`);
      document.documentElement.style.setProperty("--cursor-y", `${(event.clientY / innerHeight - .5) * 2}`);
    };
    const sections = Array.from(document.querySelectorAll<HTMLElement>(".hero, .chapter, .proof, .pricing, .final-cta"));
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => entry.target.classList.toggle("section-active", entry.isIntersecting));
    }, { threshold: 0.24, rootMargin: "-8% 0px -8% 0px" });
    sections.forEach((section) => observer.observe(section));
    addEventListener("scroll", updateMotion, { passive: true });
    addEventListener("pointermove", updatePointer, { passive: true });
    updateMotion();
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener("scroll", updateMotion);
      removeEventListener("pointermove", updatePointer);
      observer.disconnect();
    };
  }, []);
  return <main className="landing">
    <div className="cursor-aura" aria-hidden="true" />
    <Nav />
    <div className="dev-workspace-link">
      <span>LOCAL APP</span>
      <Button variant="secondary" onClick={() => navigate("dashboard")}>Open workspace <Icon name="arrow" /></Button>
    </div>
    <section className="hero dark-section" id="top">
      <div data-aifx="aurora-flow" className="absolute inset-0 -z-10 pointer-events-none" aria-hidden="true" />
      <div className="grid-bg" />
      <div className="hero-morph" aria-hidden="true" />
      <div className="hero-inner">
        <div className="hero-copy reveal">
          <Eyebrow dark>AI-powered stock intelligence</Eyebrow>
          <h1>See where your stock <span>stands</span> before the market moves.</h1>
          <p>A clear, probability-based view of every stock—benchmarked against peers, market scenarios, and the signals that matter.</p>
          <div className="hero-actions"><Button onClick={() => navigate("dashboard")}>Analyse a stock <Icon name="arrow" /></Button><Button variant="secondary">See how it works</Button></div>
          <div className="trust-line"><span className="avatars">A M J</span><span>Trusted by <strong>12,000+</strong> thoughtful investors</span></div>
        </div>
        <div className="hero-dashboard reveal">
          <div className="dash-head"><div><span className="ticker">AAPL</span><small>Apple Inc.</small></div><div className="price">$231.42 <span>↗ +2.4%</span></div></div>
          <Chart light />
          <div className="chart-labels"><span>JAN 2024</span><span>JAN 2025</span><span>NOW</span></div>
          <div className="signal-float glass"><span className="signal-icon"><Icon name="spark" /></span><div><small>FORESTYE SIGNAL</small><strong>Hold <em>68%</em></strong></div><span className="live">LIVE</span></div>
          <div className="mini-float"><small>2Y RETURN</small><strong>↗ 34.8%</strong></div>
        </div>
      </div>
      <div className="ticker-strip"><span>NVDA <b>↗ 2.8%</b></span><span>MSFT <b>↗ 0.9%</b></span><span>TSLA <b className="down">↘ LOSS 1.4%</b></span><span>AMZN <b>↗ 1.2%</b></span><span>META <b>↗ 0.6%</b></span></div>
    </section>

    <Chapter id="history" index="01" eyebrow="Two years in context" title={<>History is more useful with <span className="gradient-text">context.</span></>} text="Forestye connects price movement to the moments that shaped it—from earnings surprises to product cycles.">
      <div className="visual-card light-card chart-card">
        <div className="card-top"><div><span className="ticker dark">AAPL</span><strong>Price history</strong></div><button className="range">2Y</button></div>
        <Chart /><div className="event-marker e1"><i />Q2 earnings <b>Beat +8%</b></div><div className="event-marker e2"><i />Vision Pro launch</div>
      </div>
    </Chapter>

    <Chapter id="competitors" index="02" eyebrow="Versus competitors" dark title={<>Know who is <span className="gradient-text">really</span> leading.</>} text="See relative strength, growth quality, and valuation together—not in disconnected tabs.">
      <div className="visual-card dark-card peer-card">
        <div className="legend"><span><i className="dot purple" />AAPL</span><span><i className="dot cyan" />MSFT</span><span><i className="dot lilac" />GOOGL</span></div>
        <Chart peers light />
        <div className="leader"><span>#1</span><div><small>PEER LEADER</small><strong>Microsoft</strong></div><b>92</b></div>
        <div className="bars"><div><span>Quality</span><i><b style={{width:"92%"}} /></i><em>92</em></div><div><span>Momentum</span><i><b style={{width:"78%"}} /></i><em>78</em></div></div>
      </div>
    </Chapter>

    <Chapter id="market" index="03" eyebrow="Versus the market" title={<>Test the story against <span className="gradient-text">every market.</span></>} text="Explore how a stock may behave across bull, base, and bear conditions. Probabilities, never promises.">
      <div className="visual-card light-card scenario">
        <div className="scenario-tabs"><button>Bull</button><button className="selected">Base</button><button>Bear</button></div>
        <div className="range-chart"><span>$286</span><div className="range-band"><i /><b /></div><span>$168</span></div>
        <div className="prob-row"><div><small>LIKELY RANGE</small><strong>$204—$258</strong></div><div className="prob-ring"><span>64<small>%</small></span></div></div>
        <input type="range" min="0" max="100" defaultValue="54" aria-label="Market scenario" />
        <div className="range-labels"><span>Risk-off</span><span>Neutral</span><span>Risk-on</span></div>
      </div>
    </Chapter>

    <Chapter id="drivers" index="04" eyebrow="What moves the price" dark title={<>The weight behind <span className="gradient-text">every move.</span></>} text="Fundamentals, revisions, sentiment, and macro pressure balanced into one explainable view.">
      <div className="visual-card dark-card scale-card">
        <div className="driver-grid">
          {["Revenue ↗", "Margins ↗", "Debt ↓", "Revisions ↗"].map((x,i)=><span key={x} className={`driver d${i}`}>{x}</span>)}
        </div>
        <div className="scale"><div className="beam"><span /><span /></div><div className="stand" /></div>
        <div className="surprise"><span><Icon name="spark" /></span><div><small>EARNINGS SURPRISE</small><strong>Positive impact</strong></div><b>+8.2</b></div>
      </div>
    </Chapter>

    <Chapter id="brain" index="05" eyebrow="The AI brain" title={<>Hundreds of inputs. <span className="gradient-text">Only signal remains.</span></>} text="Our models screen noise, test relationships, and surface the few factors with real explanatory power.">
      <div className="visual-card light-card brain-card">
        <div className="inputs">{Array.from({length:18}).map((_,i)=><i key={i} style={{animationDelay:`${i*80}ms`}} />)}</div>
        <div className="funnel"><span>426</span><small>FEATURES SCREENED</small></div>
        <div className="brain-ring"><div><strong>74%</strong><small>CONFIDENCE</small></div></div>
        <div className="key-factors"><span>Earnings revisions</span><span>Relative strength</span><span>Cash flow quality</span></div>
      </div>
    </Chapter>

    <Chapter id="signal" index="06" eyebrow="Your signal" dark title={<>A decision, with the <span className="gradient-text">reasoning attached.</span></>} text="See the likely range, strongest drivers, and a better-positioned alternative when one exists.">
      <div className="visual-card signal-card">
        <div className="signal-head"><div><span className="ticker">AAPL</span><small>YOUR SIGNAL</small></div><span className="updated">Updated now</span></div>
        <div className="signal-main"><span className="hold-badge">HOLD</span><div><strong>68%</strong><small>MODEL CONFIDENCE</small></div></div>
        <div className="range-box"><span>EXPECTED 12M RANGE</span><strong>$204 <i>to</i> $258</strong></div>
        <div className="alternative"><div><small>STRONGER ALTERNATIVE</small><strong>MSFT <span>BUY · 76%</span></strong></div><Button variant="secondary">Compare <Icon name="arrow" /></Button></div>
      </div>
    </Chapter>

    <section className="proof light-section" id="trust"><div className="section-inner">
      <div className="center-copy"><Eyebrow>Proof, not promises</Eyebrow><h2>Built to be measured.<br />Designed to be questioned.</h2><p>Transparent methodology, honest uncertainty, and performance shown with all the caveats.</p></div>
      <div className="proof-grid">
        <div className="proof-chart visual-card light-card"><div className="card-top"><strong>Hypothetical model backtest</strong><span className="tag">HYPOTHETICAL</span></div><Chart /><small>Past or hypothetical performance does not guarantee future results.</small></div>
        <div className="proof-stats"><Stat value="8.4k+" label="Stocks analysed" /><Stat value="426" label="Features screened" /><Stat value="12 yr" label="Test window" /><Stat value="Daily" label="Model updates" /></div>
      </div>
    </div></section>

    <section className="pricing dark-section" id="pricing"><div className="section-inner">
      <div className="center-copy"><Eyebrow dark>Simple pricing</Eyebrow><h2>Clarity should cost less<br />than a bad decision.</h2><p>Start free. Upgrade when deeper analysis becomes part of your process.</p></div>
      <div className="plans">
        {[
          ["Free","$0","For exploring smarter research.",["3 analyses / month","Basic peer comparisons","Weekly updates"]],
          ["Basic","$9","For building your watchlist.",["30 analyses / month","Market scenarios","Daily updates"]],
          ["Pro","$19","For serious independent investors.",["Unlimited analyses","Full AI explainability","Priority model updates"]]
        ].map((p,i)=><div className={`plan ${i===2?"featured":""}`} key={p[0] as string}>{i===2&&<span className="popular">MOST POPULAR</span>}<h3>{p[0]}</h3><div className="plan-price">{p[1]}<small>/ month</small></div><p>{p[2]}</p><ul>{(p[3] as string[]).map(x=><li key={x}><Icon name="check" />{x}</li>)}</ul><Button variant={i===2?"primary":"secondary"} onClick={()=>navigate("dashboard")}>{i===0?"Start free":"Choose plan"} <Icon name="arrow" /></Button></div>)}
      </div>
    </div></section>

    <section className="final-cta dark-section"><div className="cta-orb" /><div className="section-inner center-copy"><Eyebrow dark>Your next move, better informed</Eyebrow><h2>See the signal.<br /><span className="gradient-text">Understand the why.</span></h2><p>Research your first stock free. No card required.</p><Button onClick={()=>navigate("dashboard")}>Analyse a stock <Icon name="arrow" /></Button><small><Icon name="shield" /> Built for insight, not investment advice.</small></div></section>
    <footer><div className="footer-main"><Logo light /><p>AI-powered stock intelligence<br />for thoughtful investors.</p><div><h4>Product</h4><a href="#how">How it works</a><a href="#pricing">Pricing</a><button onClick={()=>navigate("dashboard")}>Log in</button></div><div><h4>Legal</h4><button onClick={()=>navigate("terms")}>Terms & Conditions</button><button onClick={()=>navigate("privacy")}>Privacy Policy</button><a href="#">Risk disclosure</a></div></div><div className="footer-bottom"><span>© 2025 Forestye. All rights reserved.</span><span>Not investment advice. Capital is at risk.</span></div></footer>
  </main>;
}

function Auth() {
  const [tab, setTab] = useState<"login"|"signup">("login");
  const [show, setShow] = useState(false);
  const [step, setStep] = useState<"form"|"otp"|"success">("form");
  const [loading, setLoading] = useState(false);
  const submit = (e: FormEvent) => {e.preventDefault(); setLoading(true); setTimeout(()=>{setLoading(false); setStep("otp");},800)};
  return <main className="auth-page">
    <button className="auth-back" onClick={()=>navigate("home")}><Icon name="arrow" /> Back to home</button>
    <div className="auth-art dark-section"><Logo light /><div className="auth-art-content"><Eyebrow dark>Intelligence, without the noise</Eyebrow><h1>Make the market feel <span className="gradient-text">clearer.</span></h1><div className="mini-chart"><Chart light /></div><blockquote>“The best analysis does not predict the future. It helps you prepare for it.”</blockquote><span className="secure"><Icon name="shield" /> Bank-grade encryption</span></div></div>
    <div className="auth-side"><div className="auth-card glass-light">
      {step==="form" && <><div className="auth-title"><span className="mini-logo"><Logo /></span><h2>{tab==="login"?"Welcome back":"Create your account"}</h2><p>{tab==="login"?"Your next signal is waiting.":"Start making clearer decisions today."}</p></div>
      <div className="auth-tabs"><button className={tab==="login"?"active":""} onClick={()=>setTab("login")}>Log in</button><button className={tab==="signup"?"active":""} onClick={()=>setTab("signup")}>Sign up</button></div>
      <div className="social-row"><button><b>G</b> Google</button><button><b>●</b> Apple</button></div><div className="or"><span />or continue with email<span /></div>
      <form onSubmit={submit}>{tab==="signup"&&<label className="field"><input required placeholder=" " /><span>Full name</span><i><Icon name="check" /></i></label>}<label className="field"><input required type="email" placeholder=" " /><span>Email address</span><i><Icon name="check" /></i></label><label className="field"><input required type={show?"text":"password"} minLength={8} placeholder=" " /><span>Password</span><button type="button" onClick={()=>setShow(!show)} aria-label="Show password"><Icon name="eye" /></button></label>{tab==="signup"&&<div className="strength"><i/><i/><i/><i/><span>Use 8+ characters</span></div>}<div className="form-options"><label><input type="checkbox" /> Remember me</label><a href="#">Forgot password?</a></div><Button type="submit" disabled={loading}>{loading?<><span className="spinner"/>Checking…</>:<>{tab==="login"?"Log in":"Create account"}<Icon name="arrow"/></>}</Button></form></>}
      {step==="otp"&&<div className="otp"><span className="otp-icon"><Icon name="lock" /></span><h2>Check your inbox</h2><p>Enter the six-digit code we sent to your email.</p><div>{[1,2,3,4,5,6].map(x=><input key={x} inputMode="numeric" maxLength={1} aria-label={`Digit ${x}`} />)}</div><Button onClick={()=>setStep("success")}>Verify securely <Icon name="arrow"/></Button><button className="text-btn" onClick={()=>setStep("form")}>Use a different email</button></div>}
      {step==="success"&&<div className="otp"><span className="success-check"><Icon name="check" /></span><h2>You're all set</h2><p>Your secure workspace is ready.</p><Button onClick={()=>navigate("dashboard")}>Explore Forestye <Icon name="arrow"/></Button></div>}
      <div className="legal-note">By continuing, you agree to our <button onClick={()=>navigate("terms")}>Terms</button> and <button onClick={()=>navigate("privacy")}>Privacy Policy</button>.<br/><span>Investing involves risk. Forestye does not provide financial advice.</span></div>
    </div></div>
  </main>;
}

const termSections = [
  ["About these Terms","These Terms form a binding agreement between you and Forestye and govern your use of our website, web application, alerts, reports, APIs, and related content. By creating an account, accepting these Terms, or using the Service, you also agree to our Privacy Policy and the terms of your selected plan. If you use Forestye for an organization, you confirm that you have authority to bind it.","Use Forestye fairly, respect our rights, and make your own investment decisions."],
  ["What Forestye provides","Forestye provides statistical market analysis, stock and peer comparisons, scenario estimates, and model-generated probability signals. Outputs are impersonal: we do not tailor them to your finances, goals, risk tolerance, or holdings. Forestye does not execute trades, hold funds or securities, or act as a broker, dealer, exchange, investment adviser, research analyst, or financial planner.","Forestye is an information and research tool, not a brokerage or adviser."],
  ["No advice and investment risk","Forestye provides general information and education only. Nothing in the Service is investment, legal, tax, or accounting advice, or an offer or solicitation to buy or sell a security. Labels such as Sell, Hold, or Buy Alternative are estimated model probabilities—not instructions or personal recommendations. You alone decide whether to buy, sell, or hold and should consult a licensed professional when appropriate.","Signals are research inputs, not instructions to trade. You can lose money."],
  ["Models, data, and performance","Models can be wrong, and market data can be delayed, incomplete, or inaccurate. Markets may move against any estimate. Backtests and simulations are hypothetical, use hindsight, and may not reflect real costs, liquidity, or execution. Past, simulated, and hypothetical performance does not predict future results. Forestye does not guarantee any return, result, profit, or avoidance of loss.","Probabilities are estimates. No model or backtest guarantees an outcome."],
  ["Eligibility","You must be at least 18 years old, legally able to enter a binding contract, and permitted to use the Service where you live. You may not use Forestye if you are subject to applicable sanctions, located where access is prohibited, or otherwise barred by law. We may restrict regions or users where reasonably necessary to meet legal obligations.","You must be an eligible adult and comply with the laws that apply to you."],
  ["Accounts and security","Provide accurate information and keep it current. Accounts, credentials, API keys, and paid seats may not be shared, sold, rented, or transferred. Keep passwords and keys confidential, use two-factor authentication when available, and notify security@forestye.ai promptly of suspected unauthorized access. You are responsible for activity under your account. We may verify identity or payment details and restrict accounts reasonably suspected of fraud or abuse.","Keep your account secure, use one account per person, and report suspicious access."],
  ["Plans, billing, and cancellation","Plan features, prices, usage limits, and billing periods appear at checkout. Applicable taxes may be added. Paid plans renew automatically until cancelled, and payments are processed by a third-party payment provider; Forestye does not store full card details. You may cancel from account settings, effective at the end of the paid period. Refunds and cooling-off rights apply where required by law. We will provide reasonable notice of material price increases.","Paid plans renew until cancelled. You keep any mandatory consumer cancellation rights."],
  ["Acceptable use","Use Forestye only for lawful personal or internal business purposes and within your plan limits. You must not scrape or harvest data; redistribute or resell signals, reports, charts, or screenshots; provide paid advice using our outputs; reverse engineer or extract our models; use outputs to train or benchmark another AI system; share access; create false accounts; bypass rate limits, paywalls, or geographic controls; disrupt security; introduce malware; manipulate markets; misrepresent outputs; copy the Service; or help others do any of these things.","Do not scrape, resell, reverse engineer, attack, manipulate, or misuse Forestye."],
  ["Automated access and API use","Automated access is permitted only through an official Forestye API on a plan that includes it. API credentials are confidential and tied to your account. You must follow documented rate limits, attribution, caching, security, and data-vendor requirements. We may throttle abnormal traffic, revoke keys, and retain API usage logs to protect the Service. Using rotating identities, devices, or addresses to avoid limits is prohibited.","Use automation only through an authorized API and stay within documented limits."],
  ["Fair use","Plans described as unlimited remain subject to reasonable personal use. We may limit or review activity that materially exceeds normal patterns, threatens availability, or imposes disproportionate costs. Where practical, we will notify you and offer a suitable plan before applying a lasting restriction.","Unlimited means reasonable use, not unrestricted automated extraction."],
  ["Intellectual property","Forestye and its licensors own the Service, including its software, interfaces, models, methods, features, signals, rankings, designs, text, charts, trademarks, and data compilations. While your account remains in good standing, we grant you a limited, revocable, non-exclusive, non-transferable, and non-sublicensable right to use the Service for its intended purpose. Open-source components remain subject to their own licenses.","You may use Forestye; you may not copy, resell, or claim ownership of it."],
  ["Third-party data and services","Market, financial, and news information may come from third-party providers and may be delayed or subject to separate restrictions. Providers give no warranty regarding accuracy, completeness, or availability. You must not extract or redistribute provider data. The Service may link to or depend on third-party services that Forestye does not control, and their own terms and privacy practices apply.","Third-party data may be delayed and carries its own usage restrictions."],
  ["Your content and feedback","You retain ownership of watchlists, notes, settings, and other content you submit. You grant Forestye a limited license to host, process, and display that content solely to operate, secure, and improve the Service. Do not upload unlawful material or another person's personal data without authority. Feedback and suggestions may be used by Forestye without payment or obligation.","Your content stays yours; we process it to provide and improve the Service."],
  ["Monitoring and enforcement","We may log account activity, devices, network information, and API calls to operate and protect Forestye and detect fraud or abuse. If we reasonably suspect a breach, we may investigate, preserve evidence, restrict features, throttle usage, issue a warning, suspend or terminate access, and cooperate with lawful requests. Security issues should be reported responsibly to security@forestye.ai without accessing other users' data or disrupting the Service.","We monitor for abuse and may restrict accounts that put users or Forestye at risk."],
  ["Suspension and termination","You may stop using Forestye and close your account at any time. We may suspend or terminate access if you breach these Terms, fail to pay, create security or legal risk, misuse data, or if required by law. When access ends, your license ends. Provisions concerning risk, intellectual property, liability, disputes, and other terms that logically should survive will remain effective.","Either side may end access; serious misuse can lead to immediate suspension."],
  ["Disclaimers","To the fullest extent permitted by law, Forestye is provided as is and as available. We disclaim implied warranties including merchantability, fitness for a particular purpose, non-infringement, accuracy, completeness, timeliness, and uninterrupted or error-free operation. We do not promise investment results. Nothing in these Terms removes rights or warranties that cannot legally be excluded.","Forestye is provided without promises of uninterrupted service or investment outcomes."],
  ["Limitation of liability","To the fullest extent permitted by law, Forestye is not liable for indirect, incidental, special, consequential, or punitive loss; lost profits, opportunities, data, or goodwill; or trading and investment losses. Forestye's total liability for claims arising in any 12-month period will not exceed the greater of the amount you paid Forestye during that period or USD 100. Nothing limits liability that cannot be limited by law, including liability for fraud or death or personal injury caused by negligence where applicable.","You remain responsible for investment outcomes; mandatory legal protections still apply."],
  ["Indemnity","If you use Forestye on behalf of a business, you will defend and compensate Forestye and its personnel for third-party claims and reasonable costs caused by your unlawful misuse of the Service, violation of these Terms, or infringement of another person's rights. This clause does not apply to consumers where prohibited and does not require compensation for losses caused by Forestye.","Business users are responsible for third-party claims caused by their unlawful misuse."],
  ["Privacy","Our Privacy Policy explains what personal information Forestye collects, why it is used, when it is shared, how long it is retained, and the choices available to you. We use reasonable administrative, organizational, and technical safeguards, but no online system is completely secure.","Read the Privacy Policy to understand how Forestye handles personal information."],
  ["Changes to the Service and Terms","We may update Forestye and these Terms. We will provide reasonable advance notice of material changes by email, in-product notice, or another appropriate method. Continuing to use the Service after the effective date means you accept the revised Terms. If you do not agree, you should cancel and stop using Forestye before they take effect.","We will clearly communicate material changes before they take effect."],
  ["Governing law and disputes","These Terms are governed by the laws applicable where Forestye is established, without overriding mandatory consumer rights in your place of residence. Before filing a formal claim, contact legal@forestye.ai and allow 30 days for a good-faith resolution. Courts with lawful jurisdiction may hear unresolved disputes. Either party may seek urgent relief to protect intellectual property, security, or confidential information.","Contact us first so we can try to resolve a dispute informally."],
  ["General terms and contact","These Terms and the documents they reference form the entire agreement about the Service. If one provision is invalid, the rest remains effective. A delay in enforcing a right is not a waiver. Forestye may assign these Terms as part of a reorganization, financing, or sale; you may not assign them without consent. Neither party is liable for events beyond reasonable control. Contact support@forestye.ai for support, legal@forestye.ai for legal notices, privacy@forestye.ai for privacy matters, or security@forestye.ai for security reports.","These Terms work as one agreement. Contact the appropriate Forestye team with questions."],
];

const privacySections = [
  ["About this Policy","This Privacy Policy explains how Forestye collects, uses, shares, retains, and protects personal information when you use our website, application, APIs, alerts, reports, support channels, and related services. It applies to account holders, visitors, and people who communicate with us. By using Forestye, you acknowledge the practices described here.","This Policy explains what Forestye does with personal information and the choices you have."],
  ["Information you provide","We collect information you choose to provide, including your name, email address, login credentials, account preferences, watchlists, notes, support messages, survey responses, and other communications. If you subscribe, our payment provider receives billing and payment details; Forestye generally receives transaction status, plan, billing country, and limited card metadata rather than your full card number.","We collect account details, content you save, communications, and limited billing records."],
  ["Information collected automatically","When you use Forestye, we may collect device and browser type, operating system, language, approximate location derived from IP address, pages and features used, searches, clicks, session times, referral source, error reports, API activity, and security events. We may use cookies, local storage, pixels, and similar technologies for authentication, preferences, analytics, and fraud prevention.","We collect technical and usage information needed to run, understand, and secure Forestye."],
  ["How we use information","We use personal information to provide and personalize the Service; authenticate users; process subscriptions; save watchlists and preferences; generate requested analyses; deliver alerts; respond to support; maintain availability; detect fraud and misuse; enforce our Terms; comply with law; measure product performance; and improve features, reliability, accessibility, and user experience.","We use information to deliver, secure, support, and improve Forestye."],
  ["AI and model processing","Prompts, selected stocks, analysis requests, feedback, and related interaction data may be processed by Forestye systems and contracted AI or infrastructure providers to generate requested results, prevent abuse, evaluate quality, and improve reliability. We do not use private account content to train a public model without consent. Do not submit highly sensitive personal information that is not needed for stock analysis.","Your analysis requests are processed to produce results and improve quality—not to build advertising profiles."],
  ["Legal bases","Where data-protection law requires a legal basis, Forestye processes information to perform our contract with you, pursue legitimate interests such as security and product improvement, comply with legal obligations, and obtain consent where required—for example, for certain cookies or marketing. You may withdraw consent at any time without affecting earlier lawful processing.","We process data only when there is a recognized legal reason to do so."],
  ["How information is shared","We may share information with service providers that support hosting, cloud infrastructure, authentication, payments, analytics, communications, customer support, security, and AI processing. They may use information only to provide contracted services. We may also disclose information to comply with law, protect users and Forestye, investigate fraud, or complete a merger, financing, acquisition, or sale subject to appropriate protections.","We use vetted providers to operate Forestye. We do not sell personal information."],
  ["Cookies and analytics","Essential technologies keep you signed in, remember settings, route traffic, and protect accounts. Analytics technologies help us understand aggregate product usage and diagnose errors. Where required, optional cookies remain off until you consent. You can control cookies through available consent controls and browser settings, although blocking essential storage may prevent parts of Forestye from working.","Essential cookies run the Service; optional analytics are controllable where required."],
  ["Retention","We keep personal information only as long as reasonably needed for the purposes described here. Account data is generally retained while your account is active and for a limited period after closure to support recovery, resolve disputes, prevent fraud, and meet legal obligations. Security logs, transaction records, and backups may remain longer under restricted access before scheduled deletion or anonymization.","We retain data only as long as needed for service, security, and legal purposes."],
  ["Security","Forestye uses administrative, technical, and organizational safeguards designed for the nature of the information, including encryption in transit, access controls, credential protections, monitoring, backups, and restricted staff access. No system is completely secure. Protect your password, enable two-factor authentication when available, and report suspected compromise to security@forestye.ai.","We use layered safeguards, but you should also protect your account credentials."],
  ["International transfers","Forestye and its providers may process information in countries other than where you live. Where required, we use recognized transfer mechanisms and contractual protections designed to provide an appropriate level of protection. Local authorities in those locations may have lawful access rights.","Data may be processed internationally with appropriate legal safeguards where required."],
  ["Your rights and choices","Depending on your location, you may request access, correction, deletion, restriction, objection, or portability of personal information, withdraw consent, or appeal a denied request. You may opt out of non-essential marketing through the message or account settings. Submit privacy requests to privacy@forestye.ai. We may verify your identity and may retain information where law permits or requires.","You can ask to access, correct, export, or delete your information where applicable."],
  ["Children","Forestye is not intended for anyone under 18. We do not knowingly collect personal information from children. If you believe a child has provided information, contact privacy@forestye.ai so we can investigate and delete it where appropriate.","Forestye is for adults and does not knowingly collect children's information."],
  ["Changes and contact","We may update this Policy as Forestye, technology, or law changes. We will post the revised version and provide additional notice for material changes where appropriate. Questions and requests may be sent to privacy@forestye.ai; security issues should be sent to security@forestye.ai; general support is available at support@forestye.ai.","We will communicate material privacy changes and welcome questions by email."],
];

function LegalPage({ kind }: { kind: "terms" | "privacy" }) {
  const [query,setQuery]=useState("");
  const [accepted,setAccepted]=useState(false);
  const sections = kind === "terms" ? termSections : privacySections;
  const filtered=useMemo(()=>sections.filter(x=>x.join(" ").toLowerCase().includes(query.toLowerCase())),[query,sections]);
  const isTerms = kind === "terms";
  return <main className="terms-page">
    <div className="terms-progress" />
    <header className="terms-nav"><Logo light /><div><button onClick={()=>navigate("home")}>Back to Forestye</button><Button onClick={()=>navigate("dashboard")}>Open app <Icon name="arrow"/></Button></div></header>
    <div className="orb o1"/><div className="orb o2"/>
    <div className="terms-hero"><Eyebrow dark>Legal, made legible</Eyebrow><h1>{isTerms?"Terms & Conditions":"Privacy Policy"}</h1><p>{isTerms?"The agreement between you and Forestye—written to be read, not hidden.":"How Forestye collects, uses, protects, and respects your information."}</p><div className="meta"><span>Effective immediately</span><span>Version 1.0</span><button onClick={()=>window.print()}><Icon name="download"/> Print / Save PDF</button></div></div>
    <div className="terms-layout">
      <aside><div className="search"><Icon name="search"/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder={`Search within ${isTerms?"terms":"policy"}`}/></div><h4>ON THIS PAGE</h4>{sections.map((x,i)=><a key={x[0]} href={`#legal-${i}`}><span>{String(i+1).padStart(2,"0")}</span>{x[0]}</a>)}<div className="help-box"><Icon name="shield"/><strong>Questions?</strong><p>We believe legal should feel human.</p><a href="mailto:legal@forestye.ai">legal@forestye.ai</a></div></aside>
      <article>{filtered.map((x)=><section className="term-card" id={`legal-${sections.indexOf(x)}`} key={x[0]}><div className="term-heading"><span>{String(sections.indexOf(x)+1).padStart(2,"0")}</span><h2>{x[0]}</h2>{(isTerms?[2,3,7,16]:[4,6,9]).includes(sections.indexOf(x))&&<b>IMPORTANT</b>}</div><p>{x[1]}</p><div className="in-short"><strong>In short</strong><span>{x[2]}</span></div></section>)}</article>
    </div>
    <div className="accept-bar"><label><input type="checkbox" checked={accepted} onChange={e=>setAccepted(e.target.checked)}/><span>I have read and agree to the {isTerms?"Terms & Conditions":"Privacy Policy"}</span></label><Button disabled={!accepted} onClick={()=>navigate("dashboard")}>Accept & continue <Icon name="arrow"/></Button></div>
  </main>;
}

export default function App() {
  const getRoute = ():Route => location.pathname.startsWith("/app/ml-lab")?"ml-lab":location.pathname.startsWith("/app/compare")?"compare":location.pathname.startsWith("/app/analyse")?"analyse":location.pathname.startsWith("/app/data")?"data":location.pathname==="/"||location.pathname==="/app"||location.pathname==="/app/"?"dashboard":location.pathname.startsWith("/login")?"login":location.pathname.startsWith("/terms")?"terms":location.pathname.startsWith("/privacy")?"privacy":location.pathname.startsWith("/welcome")?"home":"dashboard";
  const [route,setRoute]=useState<Route>(getRoute());
  useEffect(()=>{const fn=()=>setRoute(getRoute());addEventListener("popstate",fn);return()=>removeEventListener("popstate",fn)},[]);
  useEffect(()=>{document.title=route==="terms"?"Terms & Conditions — Forestye":route==="privacy"?"Privacy Policy — Forestye":"Forestye — AI Stock Intelligence"},[route]);
  useEffect(() => {
    const trackButtonPointer = (event: PointerEvent) => {
      const button = (event.target as Element | null)?.closest<HTMLButtonElement>("button");
      if (!button) return;
      const bounds = button.getBoundingClientRect();
      button.style.setProperty("--mx", ((event.clientX - bounds.left) / bounds.width).toFixed(3));
      button.style.setProperty("--my", ((event.clientY - bounds.top) / bounds.height).toFixed(3));
    };
    const resetButtonPointer = (event: PointerEvent) => {
      const button = (event.target as Element | null)?.closest<HTMLButtonElement>("button");
      if (button?.contains(event.relatedTarget as Node | null)) return;
      button?.style.setProperty("--mx", ".5");
      button?.style.setProperty("--my", ".5");
    };
    document.addEventListener("pointermove", trackButtonPointer);
    document.addEventListener("pointerout", resetButtonPointer);
    return () => {
      document.removeEventListener("pointermove", trackButtonPointer);
      document.removeEventListener("pointerout", resetButtonPointer);
    };
  }, []);
  return <>
    <svg className="liquid-filter" width="0" height="0" aria-hidden="true" focusable="false">
      <defs>
        <filter id="button-goo" x="-20%" y="-50%" width="140%" height="200%" colorInterpolationFilters="sRGB">
          <feGaussianBlur in="SourceGraphic" stdDeviation="7" result="blur" />
          <feColorMatrix in="blur" mode="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 20 -9" />
        </filter>
      </defs>
    </svg>
    {route==="login"?<Auth/>:route==="terms"?<LegalPage kind="terms"/>:route==="privacy"?<LegalPage kind="privacy"/>:route==="dashboard"||route==="analyse"||route==="compare"||route==="data"||route==="ml-lab"?<ProductWorkspace view={route} onNavigate={navigate}/>:<Landing/>}
  </>;
}
