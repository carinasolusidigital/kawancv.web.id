import { act, fireEvent, render, screen } from "@testing-library/react";
import DomainSettings from "./DomainSettings";
import * as content from "../../lib/content";

vi.mock("../../lib/supabase", () => ({ supabase: null }));
vi.mock("../../lib/content", () => {
  const state = { site: { id: "s1", slug: "andi", plan: "pro", pro_until: null, custom_domain: null } };
  return {
    state,
    currentSite: () => state.site,
    siteFeatures: () => ({ domain: true }),
    domainRequest: vi.fn(async () => ({ domain: null })),
  };
});

test("typed domains: a preview of what gets saved, and a clear line for non-.my.id ones", () => {
  render(<DomainSettings notify={() => {}} onChange={() => {}} go={() => {}} />);
  expect(screen.getByText("Tampil publik")).toBeInTheDocument();
  const field = screen.getByLabelText("Domain .my.id");
  fireEvent.change(field, { target: { value: "https://www.Andi.my.id/" } });
  expect(screen.getByText("andi.my.id", { selector: "b" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Hubungkan/ })).toBeEnabled();
  fireEvent.change(field, { target: { value: "andi.com" } });
  expect(screen.getByText("andi.com bukan domain .my.id. Hanya domain .my.id yang bisa dihubungkan.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Hubungkan/ })).toBeDisabled();
});

test("a pending domain: the server's error shows, and DNS is checked again every minute", async () => {
  vi.useFakeTimers();
  content.state.site = { ...content.state.site, custom_domain: "andi.my.id" };
  content.domainRequest.mockResolvedValue({ domain: "andi.my.id", ready: false, configured: false, records: [{ type: "TXT", name: "_vercel", value: "x" }] });
  render(<DomainSettings notify={() => {}} onChange={() => {}} go={() => {}} />);
  await act(async () => {});
  expect(screen.getByText("Menunggu DNS")).toBeInTheDocument();
  expect(content.domainRequest).toHaveBeenCalledTimes(1);
  await act(async () => vi.advanceTimersByTime(60000));
  expect(content.domainRequest).toHaveBeenCalledTimes(2);

  content.domainRequest.mockResolvedValue({ domain: "andi.my.id", ready: false, records: [], error: "Domain tidak ditemukan di proyek. Hubungkan ulang." });
  fireEvent.click(screen.getByRole("button", { name: /Periksa lagi/ }));
  await act(async () => {});
  expect(screen.getByText(/Domain tidak ditemukan di proyek/)).toBeInTheDocument();
  await act(async () => vi.advanceTimersByTime(120000));
  expect(content.domainRequest).toHaveBeenCalledTimes(3); // no polling once the server reports an error
  vi.useRealTimers();
});
