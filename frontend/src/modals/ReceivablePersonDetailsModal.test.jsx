import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { I18nProvider, LANGUAGE_STORAGE_KEY } from "../i18n/index.ts";
import ReceivablePersonDetailsModal from "./ReceivablePersonDetailsModal.jsx";

it("shows the cash received separately from the original receivable total", () => {
  window.localStorage.setItem(LANGUAGE_STORAGE_KEY, "pt-BR");
  const group = {
    key: "receivable-1",
    description: "Compra",
    total_amount: 100,
    received_amount: 99,
    discount_amount: 1,
    remaining_amount: 0,
    due_date: "2026-12-14",
    status: "paid",
  };

  render(<I18nProvider><ReceivablePersonDetailsModal person={{ name: "Ana" }} groups={[group]} scope="paid" /></I18nProvider>);

  expect(screen.getByText("Total recebido").parentElement).toHaveTextContent(/R\$\s*99,00/);
  expect(screen.getByRole("button", { name: /Compra/ })).toHaveTextContent(/R\$\s*100,00/);
});
