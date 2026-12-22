import { useState } from "react";
import { ArrowDownLeft, ArrowUpRight, CalendarDays, Eye, EyeOff, TrendingUp } from "lucide-react";
import { BRAND_MARK_SRC } from "../app/constants.js";

export function Waves() {
  return (
    <svg className="lp-waves" viewBox="0 0 1440 540" preserveAspectRatio="none" fill="none" aria-hidden="true">
      {Array.from({ length: 31 }, (_, i) => (
        <path
          key={i}
          d={`M-10 ${380 + i * 5} C340 ${240 + i * 4} 560 ${730 - i * 12} 912 ${398 + i * 3} S1270 ${202 + i * 4} 1450 ${8 + i * 8}`}
        />
      ))}
    </svg>
  );
}

function BalanceChart() {
  const history = "M0 128 C16 128 19 116 32 119 S48 128 62 118 S80 92 96 96 S112 112 130 100 S146 78 164 80 S186 94 202 85 S221 52 240 58 S263 80 286 51";
  const forecast = "M286 51 C309 20 318 35 333 45 S355 56 371 38 S394 14 414 24 S440 38 470 6";
  return (
    <div className="lp-chart" aria-hidden="true">
      <svg viewBox="0 0 470 150" preserveAspectRatio="none" fill="none">
        <defs>
          <linearGradient id="lp-area" x2="0" y2="1">
            <stop stopColor="#45efac" stopOpacity=".36" />
            <stop offset="1" stopColor="#45efac" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[12, 57, 102, 147].map(y => (
          <path key={y} d={`M0 ${y}H470`} stroke="#c5ffe7" strokeOpacity=".13" strokeDasharray="4 5" />
        ))}
        <path d={`${history} V150 H0 Z`} fill="url(#lp-area)" />
        <path d={`${forecast} V150 H286 Z`} fill="url(#lp-area)" opacity=".4" />
        <path d={history} stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        <path d={forecast} stroke="currentColor" strokeWidth="2.6" strokeDasharray="6 7" strokeLinecap="round" />
        <path d="M286 51 V150" stroke="currentColor" strokeOpacity=".75" strokeDasharray="4 4" />
      </svg>
      <i className="lp-chart-point"><span>Hoje</span></i>
      <div className="lp-axis">
        {["01", "05", "10", "15", "20", "25", "30"].map(day => <span key={day}>{day}</span>)}
      </div>
    </div>
  );
}

export default function LandingPreview() {
  const [hidden, setHidden] = useState(false);
  const amount = value => hidden ? "R$ •••••" : value;
  return (
    <figure className="lp-preview" aria-label="Exemplo de saldo e projeção do mês">
      <div className="lp-bank-card" aria-hidden="true">
        <img src={BRAND_MARK_SRC} alt="" />
        <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round">
          <path d="M6 12 Q9 16 6 20 M11 9 Q16 16 11 23 M16 6 Q23 16 16 26 M21 3 Q30 16 21 29" />
        </svg>
      </div>
      <div className="lp-dashboard">
        <div className="lp-dashboard-head">
          <div>
            <p>Saldo atual
              <button type="button" aria-label={hidden ? "Mostrar valores" : "Ocultar valores"} onClick={() => setHidden(!hidden)}>
                {hidden ? <EyeOff /> : <Eye />}
              </button>
            </p>
            <strong>{amount("R$ 8.450,00")}</strong>
          </div>
          <span><CalendarDays /> Setembro 2026</span>
        </div>
        <BalanceChart />
        <div className="lp-totals">
          <div>
            <ArrowDownLeft />
            <p>Entradas<strong>{amount("R$ 6.200,00")}</strong></p>
          </div>
          <div>
            <ArrowUpRight />
            <p>Saídas<strong>{amount("R$ 2.350,00")}</strong></p>
          </div>
        </div>
      </div>
      <div className="lp-forecast">
        <div>
          <p><TrendingUp /> Fechamento previsto</p>
          <strong>{amount("R$ 10.250,00")}</strong>
        </div>
        <div className="lp-bars" aria-hidden="true">
          {[30, 45, 36, 62, 55, 78, 100].map(height => <i key={height} style={{ height: `${height}%` }} />)}
        </div>
      </div>
    </figure>
  );
}
