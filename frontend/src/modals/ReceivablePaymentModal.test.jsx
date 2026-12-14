import "@testing-library/jest-dom/vitest";
import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { I18nProvider, LANGUAGE_STORAGE_KEY } from "../i18n/index.ts";
import ReceivablePaymentModal from "./ReceivablePaymentModal.jsx";

function Subject({ onSubmit }) {
  const [data, setData] = useState({
    mode: "paid",
    receivable: { person_name: "Ana", remaining_amount: "100.00" },
    amount: "R$ 100,00",
    paid_at: "2026-01-01",
    category_ids: [],
  });
  return <ReceivablePaymentModal data={data} setData={setData} onSubmit={onSubmit} onClose={() => {}} />;
}

it("allows editing the received amount and prevents values above the remaining balance", async () => {
  window.localStorage.setItem(LANGUAGE_STORAGE_KEY, "pt-BR");
  window.matchMedia = vi.fn().mockReturnValue({ matches: false });
  const onSubmit = vi.fn();
  const user = userEvent.setup();
  const { container } = render(<I18nProvider><Subject onSubmit={onSubmit} /></I18nProvider>);
  const amount = container.querySelector('input[inputmode="decimal"]');
  const submit = screen.getByRole("button", { name: "Confirmar pagamento" });

  await user.clear(amount);
  expect(submit).toBeDisabled();
  await user.type(amount, "150");
  expect(submit).toBeDisabled();
  await user.clear(amount);
  await user.type(amount, "40,50");
  expect(screen.getByLabelText("Manter diferença pendente")).toBeChecked();
  await user.click(screen.getByLabelText("Quitar a diferença como desconto"));
  await user.click(submit);
  expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ amount: "R$ 40,50", settle_with_discount: true }));
});
