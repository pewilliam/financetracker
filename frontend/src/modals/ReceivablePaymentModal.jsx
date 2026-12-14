import { Clock3, Percent, Wallet, X } from "lucide-react";
import DateField from "../components/DateField.jsx";
import CategorySelect from "../components/CategorySelect.jsx";
import { useI18n } from "../i18n/index.ts";
import { formatMoney, formatTypedMoneyAsCurrency, formatTypedMoneyForEditing, parseTypedMoneyInput } from "../utils/format.js";

export default function ReceivablePaymentModal({ data, setData, categories = [], onCreateCategory, onSubmit, onClose }) {
  const { t, language } = useI18n();
  const updateData = (patch) => setData({ ...data, ...patch });
  const isFullPayment = data.mode === "paid";
  const remainingCents = Math.round(Number(data.receivable.remaining_amount || 0) * 100);
  const paidCents = Math.round(parseTypedMoneyInput(data.amount, language) * 100);
  const differenceCents = remainingCents - paidCents;
  const canSubmit = paidCents > 0 && differenceCents >= 0 && Boolean(data.paid_at);
  const hasDifference = paidCents > 0 && differenceCents > 0;
  const settleWithDiscount = hasDifference && Boolean(data.settle_with_discount);
  const money = (cents) => formatMoney(cents / 100, language);
  const difference = money(differenceCents);
  const amountPresets = [
    { key: "paymentFullAmount", cents: remainingCents },
    { key: "paymentRoundDown", cents: Math.floor(remainingCents / 1000) * 1000 },
    { key: "paymentHalfAmount", cents: Math.ceil(remainingCents / 2) },
  ];
  const settlementOptions = [
    { key: "pending", title: "paymentKeepPending", description: "paymentKeepPendingDescription", icon: Clock3, discount: false },
    { key: "discount", title: "paymentGiveDiscount", description: "paymentGiveDiscountDescription", icon: Percent, discount: true },
  ];
  const normalizeAmount = () => {
    if (!data.amount) return;
    updateData({ amount: formatTypedMoneyAsCurrency(data.amount, language) });
  };
  const submit = (event) => {
    event.preventDefault();
    if (!canSubmit) return;
    onSubmit({ ...data, settle_with_discount: settleWithDiscount });
  };

  return (
    <div className="modal-layer receivable-action-layer">
      <button className="modal-backdrop" type="button" onClick={onClose} tabIndex={-1} aria-hidden="true" />
      <form className="modal-card invoice-modal receivable-payment-modal" onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="receivable-payment-title">
        <header className="transaction-entry-titlebar compact">
          <span className="transaction-entry-icon"><Wallet size={21} /></span>
          <div className="transaction-entry-heading">
            <p>{data.receivable.person_name}</p>
            <h2 id="receivable-payment-title">{t(isFullPayment ? "receivables.markPaid" : "receivables.partialPayment")}</h2>
          </div>
          <button className="icon-btn" type="button" onClick={onClose} aria-label={language === "en-US" ? "Close modal" : "Fechar modal"}>
            <X size={18} />
          </button>
        </header>
        <div className="invoice-modal-body">
          <div className="receivable-payment-context">
            <span>{t("receivables.remaining")}</span>
            <strong>{money(remainingCents)}</strong>
          </div>
          <div className="receivable-payment-amount">
            <label>
              <span>{t("receivables.amountPaid")}</span>
              <input inputMode="decimal" placeholder={money(0)} value={data.amount} onChange={(event) => updateData({ amount: formatTypedMoneyForEditing(event.target.value, language) })} onBlur={normalizeAmount} required />
            </label>
            <div className="receivable-payment-presets">
              {amountPresets.filter(({ cents }, index) => cents > 0 && amountPresets.findIndex((preset) => preset.cents === cents) === index).map(({ key, cents }) => (
                <button key={key} type="button" onClick={() => updateData({ amount: money(cents) })}>
                  {t(`receivables.${key}`)} <span aria-hidden="true">·</span> {money(cents)}
                </button>
              ))}
            </div>
          </div>
          {hasDifference && (
            <fieldset className="receivable-settlement-options">
              <legend>{t("receivables.paymentDifference")} <strong>{difference}</strong></legend>
              <div className="receivable-settlement-choices">
                {settlementOptions.map(({ key, title, description, icon: Icon, discount }) => (
                  <label key={key} className="receivable-settlement-option">
                    <Icon size={16} aria-hidden="true" />
                    <strong id={`receivable-settlement-${key}`}>{t(`receivables.${title}`)}</strong>
                    <input type="radio" name="settlement" checked={settleWithDiscount === discount}
                      onChange={() => updateData({ settle_with_discount: discount })}
                      aria-labelledby={`receivable-settlement-${key}`} aria-describedby={`receivable-settlement-${key}-description`} />
                    <span id={`receivable-settlement-${key}-description`}>{t(`receivables.${description}`, { amount: difference })}</span>
                  </label>
                ))}
              </div>
              <div className="receivable-settlement-summary">
                <span>{t("receivables.paymentReceivedNow")} <strong>{money(paidCents)}</strong></span>
                <span>{t(settleWithDiscount ? "receivables.paymentDiscountApplied" : "receivables.paymentRemainsPending")} <strong>{difference}</strong></span>
              </div>
            </fieldset>
          )}
          <div className="field-label"><span>{t("receivables.paidAt")}</span><DateField value={data.paid_at} ariaLabel={t("receivables.paidAt")} onChange={(value) => updateData({ paid_at: value })} /></div>
          <div className="invoice-field"><span>{t("receivables.paymentCategories")}</span><CategorySelect categories={categories} values={data.category_ids || []} onChange={(value) => updateData({ category_ids: value })} onCreate={onCreateCategory} /></div>
        </div>
        <div className="modal-actions">
          <button className="btn btn-ghost" type="button" onClick={onClose}>{t("actions.cancel")}</button>
          <button className="btn btn-primary" disabled={!canSubmit}>{t(isFullPayment ? "receivables.confirmPayment" : "receivables.registerPayment")}</button>
        </div>
      </form>
    </div>
  );
}


