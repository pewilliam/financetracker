import "@testing-library/jest-dom/vitest";
import { useState } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, MemoryRouter, useLocation } from "react-router-dom";
import App from "./App.jsx";

const { useAuth } = vi.hoisted(() => ({ useAuth: vi.fn() }));
vi.mock("./hooks/useAuth.jsx", () => ({ useAuth }));

vi.mock("./i18n/index.ts", () => ({
  useI18n: () => ({ t: (key) => key }),
}));

vi.mock("./pages/AuthPage.jsx", () => ({ default: ({ mode }) => <div>{mode}</div> }));
vi.mock("./pages/LandingPage.jsx", () => ({ default: () => <div>Landing</div> }));
vi.mock("./components/layout/AppShell.jsx", () => ({
  default: function PersistentShell() {
    const location = useLocation();
    const [marker, setMarker] = useState(0);
    return (
      <div>
        <span data-testid="route">{location.pathname}</span>
        <span data-testid="marker">{marker}</span>
        <button type="button" onClick={() => setMarker(1)}>Marcar shell</button>
        <Link to="/">Início</Link>
        <Link to="/faturas">Faturas</Link>
      </div>
    );
  },
}));

describe("application routing", () => {
  afterEach(cleanup);

  it.each(["/", "/faturas"])("sends a visitor from %s to login", (route) => {
    useAuth.mockReturnValue({ loading: false, authenticated: false });
    render(<MemoryRouter initialEntries={[route]}><App /></MemoryRouter>);

    expect(screen.getByText("login")).toBeInTheDocument();
  });

  it.each([false, true])("opens the public landing with authenticated=%s", (authenticated) => {
    useAuth.mockReturnValue({ loading: false, authenticated });
    render(<MemoryRouter initialEntries={["/conheca"]}><App /></MemoryRouter>);

    expect(screen.getByText("Landing")).toBeInTheDocument();
  });

  it.each(["/faturas", "/produtos-desejados/42"])("keeps the authenticated shell mounted when entering and leaving the dashboard from %s", async (route) => {
    useAuth.mockReturnValue({ loading: false, authenticated: true });
    const user = userEvent.setup();
    render(<MemoryRouter initialEntries={[route]}><App /></MemoryRouter>);

    await user.click(screen.getByRole("button", { name: "Marcar shell" }));
    await user.click(screen.getByRole("link", { name: "Início" }));
    expect(screen.getByTestId("route")).toHaveTextContent("/");
    expect(screen.getByTestId("marker")).toHaveTextContent("1");

    await user.click(screen.getByRole("link", { name: "Faturas" }));
    expect(screen.getByTestId("route")).toHaveTextContent("/faturas");
    expect(screen.getByTestId("marker")).toHaveTextContent("1");
  });
});
