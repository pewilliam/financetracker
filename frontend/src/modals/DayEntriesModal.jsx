import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, Plus, X } from "lucide-react";
import useModalLifecycle from "../hooks/useModalLifecycle.js";
import { useI18n } from "../i18n/index.ts";
import { formatMoney } from "../utils/format.js";
import CalendarEntry from "../components/months/CalendarEntry.jsx";
import { dailyTotals, entriesForDay } from "../components/months/calendarEntries.js";

export default function DayEntriesModal({ day, invoices = [], onClose, onOpen, onAdd }) {
  const { language } = useI18n();
  const english = language === "en-US";
  const titleId = useId();
  const panelRef = useRef(null);
  const closeRef = useRef(null);
  useModalLifecycle({ onClose, initialFocusRef: closeRef });
  useEffect(() => {
    const trigger = document.activeElement;
    return () => { if (trigger?.isConnected) trigger.focus({ preventScroll: true }); };
  }, []);
  const entries = entriesForDay(day, invoices);
  const totals = dailyTotals(day);
  const date = new Date(`${day.date.slice(0, 10)}T12:00:00`);
  const fullDate = new Intl.DateTimeFormat(language, { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(date);
  const trapFocus = event => {
    if (event.key !== "Tab") return;
    const controls = Array.from(panelRef.current.querySelectorAll('button:not(:disabled), [tabindex="0"]'));
    const first = controls[0], last = controls[controls.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
    if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
  };
  return createPortal(<div className="modal-layer month-day-modal-layer">
    <button className="modal-backdrop" type="button" tabIndex={-1} onClick={onClose} aria-label={english ? "Close day entries" : "Fechar lançamentos do dia"} />
    <section ref={panelRef} className="modal-card month-day-modal" role="dialog" aria-modal="true" aria-labelledby={titleId} onKeyDown={trapFocus}>
      <header className="entry-details-header month-day-modal-header">
        <div className="entry-details-icon"><CalendarDays size={21} /></div>
        <div className="entry-details-heading">
          <p className="eyebrow">{fullDate}</p>
          <h2 id={titleId}>{english ? "Day entries" : "Lançamentos do dia"}</h2>
          <span className="month-day-entry-count">{entries.length} {english ? (entries.length === 1 ? "entry" : "entries") : (entries.length === 1 ? "lançamento" : "lançamentos")}</span>
        </div>
        <button ref={closeRef} className="icon-btn" type="button" onClick={onClose} aria-label={english ? "Close" : "Fechar"}><X size={18} /></button>
      </header>
      <div className="month-day-modal-body">
        <div className="month-day-balance-summary">
          <div><small>{english ? "Day balance" : "Saldo do dia"}</small><strong className={Number(day.balance) < 0 ? "expense" : "neutral"}>{formatMoney(day.balance, language)}</strong></div>
          <div><small>{english ? "Day change" : "Variação do dia"}</small><strong className={day.variation < 0 ? "expense" : day.variation > 0 ? "income" : "neutral"}>{day.variation > 0 ? "+ " : day.variation < 0 ? "− " : ""}{formatMoney(Math.abs(day.variation || 0), language)}</strong></div>
        </div>
        <div className="month-day-summary">
          <div><small>{english ? "Income" : "Ganhos"}</small><strong className="money-income">{formatMoney(totals.income, language)}</strong></div>
          <div><small>{english ? "Expenses" : "Gastos"}</small><strong className="expense">{formatMoney(totals.expense, language)}</strong></div>
          <div><small>{english ? "Expected" : "Previstos"}</small><strong className="money-planned">{formatMoney(totals.planned, language)}</strong></div>
        </div>
        <div className="month-day-entries">
          {entries.map(entry => <CalendarEntry key={entry.key} entry={entry} detailed onOpen={onOpen} />)}
          {!entries.length && <p className="month-day-entries-empty">{english ? "No entries on this day." : "Nenhum lançamento neste dia."}</p>}
        </div>
      </div>
      <footer className="modal-actions month-day-modal-footer"><button className="btn btn-ghost" type="button" onClick={onClose}>{english ? "Close" : "Fechar"}</button>
        <button className="btn btn-primary" type="button" onClick={() => onAdd(day.date)}><Plus size={16} />{english ? "Add entry" : "Adicionar lançamento"}</button></footer>
    </section>
  </div>, document.body);
}
