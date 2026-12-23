import "@testing-library/jest-dom/vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import LandingPage from "./LandingPage.jsx";

function showLanding() {
  const user = userEvent.setup();
  render(<MemoryRouter initialEntries={["/conheca"]}><LandingPage /></MemoryRouter>);
  return user;
}

it("opens the mobile menu from its icon and returns focus on Escape", async () => {
  const user = showLanding();
  const toggle = screen.getByRole("button", { name: "Abrir menu" });
  await user.click(toggle.querySelector("svg"));
  const menu = screen.getByRole("navigation", { name: "Menu móvel" });
  const login = within(menu).getByRole("link", { name: "Entrar" });
  expect(login).toHaveAttribute("href", "/login");
  login.focus();
  await user.keyboard("{Escape}");
  expect(menu).not.toBeVisible();
  expect(toggle).toHaveFocus();
});

it("hides and restores all example amounts together", async () => {
  const user = showLanding();
  const preview = within(screen.getByRole("figure", { name: /Exemplo de saldo/ }));
  const amounts = () => preview.queryAllByText(/^R\$ [0-9]/);
  expect(amounts()).toHaveLength(4);
  await user.click(preview.getByRole("button", { name: "Ocultar valores" }));
  expect(amounts()).toHaveLength(0);
  await user.click(preview.getByRole("button", { name: "Mostrar valores" }));
  expect(amounts()).toHaveLength(4);
});

it("matches the walkthrough screenshot to the selected step", async () => {
  const user = showLanding();
  const invoices = screen.getByRole("button", { name: /Acompanhe suas faturas/ });
  await user.click(invoices);
  expect(invoices).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByRole("img", { name: /Faturas do Kashy365/ })).toHaveAttribute("src", "/landing/print-faturas.png");
  expect(screen.queryByRole("img", { name: /Painel do Kashy365/ })).not.toBeInTheDocument();
});
