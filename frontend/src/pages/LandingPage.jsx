import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight, ArrowUpRight, CalendarDays, ChartNoAxesCombined, ChartPie, Check,
  ChevronLeft, ChevronRight, CirclePlay, CreditCard, Download, Expand, HandCoins,
  Languages, LayoutDashboard, Menu, Moon, Plus, Repeat, ShieldCheck, Wallet, X, ZoomIn, ZoomOut
} from "lucide-react";
import { BRAND_MARK_SRC } from "../app/constants.js";
import LandingPreview, { Waves } from "./LandingPreview.jsx";
import "@fontsource-variable/plus-jakarta-sans";
import "./landing.css";

const NAV_LINKS = [
  { href: "#funcoes", label: "Recursos" },
  { href: "#comecar", label: "Como funciona" },
  { href: "#simulador", label: "Simulador" },
  { href: "#perguntas", label: "Dúvidas" }
];

const FEATURES = [
  {
    icon: LayoutDashboard,
    title: "Saldo e projeção",
    text: "Compare o saldo de hoje com a previsão de fechamento e veja o histórico dos últimos meses."
  },
  {
    icon: CalendarDays,
    title: "Controle mensal",
    text: "Organize ganhos e gastos por mês e programe lançamentos que se repetem, como salário e aluguel."
  },
  {
    icon: CreditCard,
    title: "Faturas e parcelas",
    text: "Confira os vencimentos de cada cartão, acompanhe as parcelas e marque as faturas pagas."
  },
  {
    icon: Wallet,
    title: "Carteiras",
    text: "Separe o dinheiro da conta, da reserva e dos investimentos para saber quanto tem em cada lugar."
  },
  {
    icon: ChartPie,
    title: "Orçamento por categoria",
    text: "Defina limites para cada categoria e acompanhe quanto ainda pode gastar sem comprometer a reserva."
  },
  {
    icon: HandCoins,
    title: "Valores a receber",
    text: "Registre o que devem a você, associe o valor ao gasto original e acompanhe pagamentos parciais."
  }
];

const STEPS = [
  {
    title: "Comece com o saldo de hoje",
    text: "Informe quanto você tem ou divida o saldo entre carteiras. O painel mostra o ponto de partida e a previsão para o fim do mês.",
    src: "/landing/print-painel.png",
    width: 1919, height: 1033,
    alt: "Painel do Kashy365 com saldo atual, ganhos, gastos e projeção de fechamento"
  },
  {
    title: "Registre as entradas e saídas",
    text: "Adicione receitas e despesas na tabela do mês. Cadastre uma recorrência para que os próximos meses já incluam os valores previstos.",
    src: "/landing/print-meses.png",
    width: 1919, height: 1036,
    alt: "Controle mensal do Kashy365 com a tabela de lançamentos e o saldo do mês"
  },
  {
    title: "Acompanhe suas faturas",
    text: "Veja os itens e o vencimento de cada cartão. Ao parcelar uma compra, confira quanto ela vai ocupar nas próximas faturas.",
    src: "/landing/print-faturas.png",
    width: 1437, height: 1037,
    alt: "Faturas do Kashy365 com totais, vencimento e a ação de marcar como paga"
  }
];

const SIMULATOR = {
  title: "Essa compra cabe no seu mês?",
  text: "Teste uma compra à vista ou parcelada e compare o saldo previsto com e sem esse gasto. Seus lançamentos só mudam se você confirmar.",
  src: "/landing/print-simulador.png",
  width: 1919, height: 1033,
  alt: "Simulador do Kashy365 com itens simulados, saldo projetado e comparação com o cenário real"
};

const SCREENS = [...STEPS, SIMULATOR];

const EXTRAS = [
  { icon: Repeat, title: "Lançamentos em lote" },
  { icon: Download, title: "Exportação em CSV" },
  { icon: Moon, title: "Tema claro e escuro" },
  { icon: Languages, title: "Português e inglês" }
];

const FAQ = [
  {
    q: "O que é o Kashy365?",
    a: "É um aplicativo de controle financeiro pessoal que funciona no navegador. Você organiza o saldo, as faturas e o orçamento e pode simular uma compra antes de registrá-la."
  },
  {
    q: "Preciso conectar a conta do banco?",
    a: "Não. Você informa o saldo e os lançamentos. O Kashy365 calcula a projeção com base nas recorrências, faturas, parcelas e valores a receber que você registra."
  },
  {
    q: "O simulador altera meus lançamentos?",
    a: "Não. A simulação fica separada dos dados reais. Receitas e gastos só entram no sistema quando você escolhe inserir os itens confirmados."
  },
  {
    q: "Dá para controlar cartão e parcelas?",
    a: "Sim. As faturas têm vencimento, itens e status. Um parcelamento distribui a compra pelos meses e pode ficar ligado à fatura correspondente."
  },
  {
    q: "Como funcionam carteiras e recebíveis?",
    a: "As carteiras separam conta, dinheiro, reserva e outros saldos. Os recebíveis registram o que uma pessoa vai pagar, aceitam pagamento parcial e podem ser associados ao gasto que os originou."
  },
  {
    q: "Meus dados ficam protegidos?",
    a: "O Kashy365 armazena apenas o hash da senha, usa um token para identificar a sessão e limita as tentativas de login por endereço IP."
  }
];

function upsertLink(rel, href) {
  let el = document.head.querySelector(`link[rel="${rel}"]`);
  if (!el) {
    el = document.createElement("link");
    el.rel = rel;
    document.head.appendChild(el);
  }
  el.href = href;
  return el;
}

function useLandingSeo() {
  useEffect(() => {
    const title = "Kashy365 — controle financeiro pessoal com projeção, faturas e simulador";
    document.title = title;
    document.body.classList.add("lp-open");
    const origin = window.location.origin;
    const landingUrl = `${origin}/conheca`;
    const canonical = upsertLink("canonical", landingUrl);
    const image = `${origin}/landing/print-painel.png`;
    document.querySelector('meta[property="og:image"]')?.setAttribute("content", image);
    document.querySelector('meta[name="twitter:image"]')?.setAttribute("content", image);
    let url = document.head.querySelector('meta[property="og:url"]');
    if (!url) {
      url = document.createElement("meta");
      url.setAttribute("property", "og:url");
      document.head.appendChild(url);
    }
    url.setAttribute("content", landingUrl);

    const script = document.createElement("script");
    script.type = "application/ld+json";
    script.id = "lp-faq-jsonld";
    script.textContent = JSON.stringify({
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: FAQ.map((item) => ({
        "@type": "Question",
        name: item.q,
        acceptedAnswer: { "@type": "Answer", text: item.a }
      }))
    });
    document.head.appendChild(script);

    return () => {
      document.body.classList.remove("lp-open");
      canonical.remove();
      url.remove();
      script.remove();
    };
  }, []);
}

function Brand() {
  return (
    <a className="lp-brand" href="#inicio" aria-label="Kashy365">
      <img src={BRAND_MARK_SRC} alt="" width="34" height="34" />
      <span>Kashy<b>365</b></span>
    </a>
  );
}

function NavLinks() {
  return NAV_LINKS.map(({ href, label }) => <a key={href} href={href}>{label}</a>);
}

function Header() {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        menuButton.current.focus();
      }
    };
    const onOutsideClick = (event) => {
      if (!event.target.closest(".lp-nav")) setMenuOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onOutsideClick);
    document.addEventListener("focusin", onOutsideClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onOutsideClick);
      document.removeEventListener("focusin", onOutsideClick);
    };
  }, [menuOpen]);

  return (
    <header className="lp-nav" onClick={event => {
      if (event.target.closest("a")) setMenuOpen(false);
    }}>
      <div className="lp-wrap lp-nav-inner">
        <Brand />
        <nav className="lp-nav-links" aria-label="Seções"><NavLinks /></nav>
        <div className="lp-nav-auth">
          <Link className="lp-login" to="/login">Entrar</Link>
          <Link className="lp-btn lp-primary" to="/register">Criar conta <ArrowUpRight size={17} /></Link>
          <button
            ref={menuButton}
            type="button"
            className="lp-menu-btn"
            aria-label={menuOpen ? "Fechar menu" : "Abrir menu"}
            aria-controls="lp-menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(!menuOpen)}
          >
            {menuOpen ? <X /> : <Menu />}
          </button>
        </div>
        <nav className="lp-menu" id="lp-menu" aria-label="Menu móvel" hidden={!menuOpen}>
          <NavLinks />
          <Link to="/login">Entrar</Link>
        </nav>
      </div>
    </header>
  );
}

function RegisterLink() {
  return <Link className="lp-btn lp-primary" to="/register">Criar conta <ArrowRight size={20} /></Link>;
}

function Hero({ onDemo }) {
  return (
    <section className="lp-hero">
      <Waves />
      <div className="lp-wrap lp-hero-grid">
        <div className="lp-copy">
          <p className="lp-kicker"><ChartNoAxesCombined size={18} aria-hidden="true" /> Controle financeiro pessoal</p>
          <h1>Veja hoje<br /> como seu mês<br /> <em>vai fechar.</em></h1>
          <p className="lp-lead">
            Acompanhe seu saldo, organize faturas e simule compras para saber quanto vai sobrar no fim do mês.
          </p>
          <div className="lp-actions">
            <RegisterLink />
            <button type="button" className="lp-btn lp-secondary" onClick={onDemo} aria-haspopup="dialog">
              <CirclePlay size={20} /> Ver demonstração
            </button>
          </div>
          <p className="lp-note"><ShieldCheck size={17} /> Sem precisar conectar sua conta bancária</p>
        </div>
        <LandingPreview />
      </div>
    </section>
  );
}

function Features() {
  return (
    <section className="lp-section lp-paper" id="funcoes">
      <div className="lp-wrap">
        <div className="lp-head">
          <p className="lp-kicker">Recursos</p>
          <h2>Suas finanças em um só lugar.</h2>
        </div>
        <div className="lp-features">
          {FEATURES.map(({ icon: Icon, title, text }) => (
            <article key={title}>
              <Icon size={24} aria-hidden="true" />
              <h3>{title}</h3>
              <p>{text}</p>
            </article>
          ))}
        </div>
        <ul className="lp-extras" id="mais">
          {EXTRAS.map(({ icon: Icon, title }) => <li key={title}><Icon size={19} aria-hidden="true" />{title}</li>)}
        </ul>
      </div>
    </section>
  );
}

function Screenshot({ screen, onExpand }) {
  return (
    <button type="button" className="lp-shot" onClick={onExpand} aria-label={`Ampliar tela. ${screen.alt}`} aria-haspopup="dialog">
      <img src={screen.src} alt={screen.alt} loading="lazy" width={screen.width} height={screen.height} />
      <span><Expand size={18} /></span>
    </button>
  );
}

function Walkthrough({ openDemo }) {
  const [step, setStep] = useState(0);

  return (
    <>
      <section className="lp-section lp-walkthrough" id="comecar">
        <div className="lp-wrap lp-split" id="telas">
          <div>
            <p className="lp-kicker">Como funciona</p>
            <h2>Seu mês em três passos.</h2>
            <div className="lp-steps">
              {STEPS.map(({ title, text }, index) => (
                <div className="lp-step" key={title}>
                  <h3>
                    <button type="button" onClick={() => setStep(index)} aria-expanded={step === index} aria-controls={`lp-step-${index}`}>
                      <span>0{index + 1}</span>{title}<ChevronRight size={18} />
                    </button>
                  </h3>
                  <p id={`lp-step-${index}`} hidden={step !== index}>{text}</p>
                </div>
              ))}
            </div>
          </div>
          <Screenshot screen={STEPS[step]} onExpand={() => openDemo(step)} />
        </div>
      </section>

      <section className="lp-section lp-paper lp-simulator" id="simulador">
        <div className="lp-wrap lp-split">
          <div>
            <p className="lp-kicker">Simulador de compras</p>
            <h2>{SIMULATOR.title}</h2>
            <p>{SIMULATOR.text}</p>
            <ul>
              <li><Check size={18} /> Salve cenários para comparar depois</li>
              <li><Check size={18} /> Simule receitas e despesas futuras</li>
            </ul>
            <button type="button" className="lp-text-btn" onClick={() => openDemo(STEPS.length)} aria-haspopup="dialog">
              Ver o simulador <ArrowRight size={18} />
            </button>
          </div>
          <Screenshot screen={SIMULATOR} onExpand={() => openDemo(STEPS.length)} />
        </div>
      </section>
    </>
  );
}

function Demo({ initialIndex, onClose }) {
  const dialog = useRef(null);
  const viewport = useRef(null);
  const [index, setIndex] = useState(initialIndex);
  const [zoomed, setZoomed] = useState(false);
  const screen = SCREENS[index];

  useEffect(() => {
    dialog.current.showModal();
  }, []);

  useLayoutEffect(() => {
    // Ao ampliar, deixe o conteúdo da tela à vista após a barra lateral.
    const panel = viewport.current;
    panel.scrollLeft = zoomed ? panel.scrollWidth * 0.19 : 0;
    panel.scrollTop = 0;
  }, [zoomed]);

  const move = direction => {
    setZoomed(false);
    setIndex((index + direction + SCREENS.length) % SCREENS.length);
  };

  return (
    <dialog
      className="lp-demo"
      aria-label="Demonstração do Kashy365"
      ref={dialog}
      onClose={onClose}
      onClick={event => {
        if (event.target === event.currentTarget) dialog.current.close();
      }}
      onKeyDown={event => {
        if (event.target === viewport.current) return;
        if (event.key === "ArrowLeft") move(-1);
        if (event.key === "ArrowRight") move(1);
      }}
    >
      <div className="lp-demo-inner">
        <div className="lp-demo-header">
          <h3 aria-live="polite">{screen.title}</h3>
          <button type="button" onClick={() => setZoomed(!zoomed)} aria-label={zoomed ? "Reduzir imagem" : "Ampliar imagem"}>
            {zoomed ? <ZoomOut /> : <ZoomIn />}
          </button>
          <button type="button" onClick={() => dialog.current.close()} aria-label="Fechar demonstração"><X /></button>
        </div>
        <div className={`lp-demo-image${zoomed ? " is-zoomed" : ""}`} ref={viewport} tabIndex={zoomed ? 0 : undefined}>
          <img src={screen.src} alt={screen.alt} width={screen.width} height={screen.height} />
        </div>
        <div className="lp-demo-footer">
          <p>{screen.text}</p>
          <div>
            <button type="button" onClick={() => move(-1)} aria-label="Tela anterior"><ChevronLeft /></button>
            <span>{index + 1} / {SCREENS.length}</span>
            <button type="button" onClick={() => move(1)} aria-label="Próxima tela"><ChevronRight /></button>
          </div>
        </div>
      </div>
    </dialog>
  );
}

function Questions() {
  return (
    <section className="lp-section lp-paper lp-questions" id="perguntas">
      <div className="lp-wrap lp-split">
        <div>
          <p className="lp-kicker">Dúvidas</p>
          <h2>Perguntas frequentes</h2>
        </div>
        <div className="lp-faq">
          {FAQ.map(({ q, a }) => (
            <details key={q}>
              <summary>{q}<Plus size={20} /></summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

export default function LandingPage() {
  useLandingSeo();
  const [demoIndex, setDemoIndex] = useState(null);

  return (
    <div className="lp" id="inicio">
      <Header />
      <main>
        <Hero onDemo={() => setDemoIndex(0)} />
        <Features />
        <Walkthrough openDemo={setDemoIndex} />
        <Questions />
        <section className="lp-section lp-cta">
          <Waves />
          <div className="lp-wrap">
            <h2>Comece pelo saldo <em>de hoje.</em></h2>
            <div className="lp-actions">
              <RegisterLink />
              <Link className="lp-btn lp-secondary" to="/login">Já tenho conta</Link>
            </div>
          </div>
        </section>
      </main>
      <footer className="lp-footer">
        <div className="lp-wrap">
          <Brand />
          <nav aria-label="Rodapé">
            <NavLinks />
            <Link to="/login">Entrar</Link>
            <Link to="/register">Criar conta</Link>
          </nav>
        </div>
      </footer>
      {demoIndex !== null && <Demo initialIndex={demoIndex} onClose={() => setDemoIndex(null)} />}
    </div>
  );
}
