import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, Info, Loader2, X } from "lucide-react";

import DateField from "../components/DateField.jsx";
import { useI18n } from "../i18n/index.ts";
import { daysUntil, formatDateWithWeekday, getDaysUntil } from "../utils/format.js";

export default function InvoiceDueDateModal({ invoice, onSave, onClose }) {
  const { language } = useI18n();
  const copy = (pt, en) => language === "en-US" ? en : pt;
  const currentDue = String(invoice.due_date).slice(0, 10);
  const currentPayment = String(invoice.payment_date || invoice.due_date).slice(0, 10);
  const [dueDate, setDueDate] = useState(currentDue);
  const [paymentDate, setPaymentDate] = useState(currentPayment);
  const [saving, setSaving] = useState(false);
  const dueChanged = Boolean(dueDate) && dueDate !== currentDue;
  const paymentChanged = Boolean(paymentDate) && paymentDate !== currentPayment;
  const changed = Boolean(dueDate && paymentDate) && (dueChanged || paymentChanged);
  const overdue = Boolean(dueDate) && getDaysUntil(dueDate) < 0;

  useEffect(() => {
    const closeOnEscape = (event) => {
      if (document.querySelector(".date-popover")) return;
      if (event.key === "Escape" && !saving) onClose();
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [onClose, saving]);

  const submit = async (event) => {
    event.preventDefault();
    if (!changed || saving) return;
    setSaving(true);
    try {
      await onSave({
        ...(dueChanged ? { due_date: dueDate } : {}),
        ...(paymentChanged ? { planned_payment_date: paymentDate } : {}),
      });
    } catch {
      // A página exibe o erro e mantém a data escolhida para uma nova tentativa.
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div className="modal-layer transaction-modal-layer invoice-due-date-modal-layer">
      <button className="modal-backdrop" type="button" onClick={saving ? undefined : onClose} aria-label={copy("Fechar", "Close")} />
      <form className="modal-card transaction-modal invoice-due-date-modal" onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="invoice-due-date-modal-title">
        <header className="transaction-entry-titlebar invoice-entry-titlebar compact">
          <span className="transaction-entry-icon"><CalendarDays size={21} /></span>
          <div className="transaction-entry-heading">
            <p>{copy(`FATURA · ${invoice.name}`, `INVOICE · ${invoice.name}`)}</p>
            <h2 id="invoice-due-date-modal-title">{copy("Editar datas da fatura", "Edit invoice dates")}</h2>
          </div>
          <button className="icon-btn" type="button" onClick={onClose} disabled={saving} aria-label={copy("Fechar", "Close")}>
            <X size={18} />
          </button>
        </header>

        <div className="transaction-modal-body invoice-due-date-body">
          <div className="invoice-due-date-field">
            <span className="invoice-due-date-label">
              <span>{copy("Data de vencimento", "Due date")}</span>
              <span className="invoice-date-help">
                <button type="button" aria-label={copy("Sobre a data de vencimento", "About the due date")} aria-describedby="invoice-due-date-help">
                  <Info size={14} />
                </button>
                <span id="invoice-due-date-help" role="tooltip">{copy("Vale somente para esta fatura; as próximas continuam seguindo a configuração do cartão.", "Applies only to this invoice; future invoices keep following the card settings.")}</span>
              </span>
            </span>
            <DateField ariaLabel={copy("Data de vencimento", "Due date")} value={dueDate} onChange={setDueDate} ariaInvalid={!dueDate} />
          </div>

          <div className="invoice-due-date-field">
            <span className="invoice-due-date-label">
              <span>{copy("Data prevista para pagamento", "Forecast payment date")}</span>
              <span className="invoice-date-help">
                <button type="button" aria-label={copy("Sobre a data prevista para pagamento", "About the forecast payment date")} aria-describedby="invoice-payment-date-help">
                  <Info size={14} />
                </button>
                <span id="invoice-payment-date-help" role="tooltip">{copy("É a data em que o pagamento entra no controle mensal.", "This is when the payment appears in monthly control.")}</span>
              </span>
            </span>
            <DateField ariaLabel={copy("Data prevista para pagamento", "Forecast payment date")} value={paymentDate} onChange={setPaymentDate} ariaInvalid={!paymentDate} />
          </div>

          <div className={`invoice-due-date-preview ${overdue ? "overdue" : ""}`}>
            <CalendarDays size={16} />
            <span>
              <small>{dueChanged ? copy("Novo vencimento", "New due date") : copy("Vencimento atual", "Current due date")}</small>
              <strong>{dueDate ? formatDateWithWeekday(dueDate) : "--"}</strong>
            </span>
            {dueDate && <em>{daysUntil(dueDate)}</em>}
          </div>
        </div>

        <footer className="transaction-modal-actions">
          <button className="btn btn-ghost" type="button" onClick={onClose} disabled={saving}>{copy("Cancelar", "Cancel")}</button>
          <button className="btn btn-primary transaction-save" type="submit" disabled={!changed || saving}>
            {saving
              ? <><Loader2 className="spin" size={16} /> {copy("Salvando...", "Saving...")}</>
              : copy("Salvar alterações", "Save changes")}
          </button>
        </footer>
      </form>
    </div>,
    document.body,
  );
}
