import "@testing-library/jest-dom/vitest";
import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { I18nProvider, LANGUAGE_STORAGE_KEY } from "../i18n/index.ts";
import ReceivablePaymentModal from "./ReceivablePaymentModal.jsx";

function Subject({ onSubmit }) {
  const [data, setData] = useState({
    mode: "paid",
    receivable: { person_name: "Ana", remaining_amount: "282.33" },
    amount: "R$ 282,33",
    paid_at: "2026-01-01",
    category_ids: [],
  });
  return <ReceivablePaymentModal data={data} setData={setData} onSubmit={onSubmit} onClose={() => {}} />;
}

beforeEach(() => {
  window.localStorage.setItem(LANGUAGE_STORAGE_KEY, "pt-BR");
  window.matchMedia = vi.fn().mockReturnValue({ matches: false });
});

it("allows editing the received amount and prevents values above the remaining balance", async () => {
  const onSubmit = vi.fn();
  const user = userEvent.setup();
  render(<I18nProvider><Subject onSubmit={onSubmit} /></I18nProvider>);
  const amount = screen.getByRole("textbox", { name: "Valor pago" });
  const submit = screen.getByRole("button", { name: "Confirmar pagamento" });

  await user.clear(amount);
  expect(submit).toBeDisabled();
  await user.type(amount, "300");
  expect(submit).toBeDisabled();
  await user.clear(amount);
  await user.type(amount, "40,50");
  const pending = screen.getByRole("radio", { name: "Manter pendente" });
  const discount = screen.getByRole("radio", { name: "Dar desconto" });
  expect(pending).toBeChecked();
  expect(screen.getByText(/Segue pendente/)).toHaveTextContent("R$ 241,83");
  pending.focus();
  await user.keyboard("{ArrowRight}");
  expect(discount).toBeChecked();
  expect(screen.getByText(/Desconto aplicado/)).toHaveTextContent("R$ 241,83");
  await user.click(submit);
  expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ amount: "R$ 40,50", settle_with_discount: true }));
});

it("fills rounded and half amounts and clears the discount from a full payment", async () => {
  const onSubmit = vi.fn();
  const user = userEvent.setup();
  render(<I18nProvider><Subject onSubmit={onSubmit} /></I18nProvider>);

  await user.click(screen.getByRole("button", { name: /Arredondar.*280,00/ }));
  expect(screen.getByText(/Segue pendente/)).toHaveTextContent("R$ 2,33");
  await user.click(screen.getByRole("button", { name: /Metade.*141,17/ }));
  expect(screen.getByText(/Segue pendente/)).toHaveTextContent("R$ 141,16");
  await user.click(screen.getByRole("radio", { name: "Dar desconto" }));
  await user.click(screen.getByRole("button", { name: /Valor total.*282,33/ }));
  expect(screen.queryByRole("radio", { name: "Dar desconto" })).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Confirmar pagamento" }));
  expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ amount: "R$ 282,33", settle_with_discount: false }));
});
