import { handleReminders, reminderEmail } from "./reminders";

const env = { supabaseUrl: "https://sb.test", serviceKey: "service", cronSecret: "cron", resendKey: "re", notifyFrom: "KawanCV <n@kawancv.web.id>", rootDomain: "kawancv.web.id" };
const due = [
  { key: "site:s1:1d:2027-01-02", email: "andi@x.id", kind: "1d", ends_at: "2027-01-02T00:00:00Z", subject: "andi", trial: true },
  { key: "agency:u2:7d:2027-01-08", email: "eka@x.id", kind: "7d", ends_at: "2027-01-08T00:00:00Z", subject: "Institusi", trial: false },
];

function world({ resendOk = () => true } = {}) {
  const state = { emails: [], recorded: [] };
  const res = (status, json) => ({ ok: status < 300, status, json: async () => json });
  const f = async (url, init = {}) => {
    const u = new URL(url);
    if (u.pathname === "/rest/v1/rpc/cvcms_due_reminders") return res(200, due);
    if (u.host === "api.resend.com") {
      const b = JSON.parse(init.body);
      state.emails.push(b);
      return res(resendOk(b) ? 200 : 500, {});
    }
    if (u.pathname === "/rest/v1/reminders_sent") return state.recorded.push(JSON.parse(init.body).key), res(201, null);
    throw new Error(url);
  };
  return { state, f };
}

test("sends each due reminder and records it; needs the cron secret", async () => {
  const w = world();
  expect((await handleReminders({ secret: "wrong" }, env, w.f)).status).toBe(401);
  expect((await handleReminders({ secret: "cron" }, env, w.f)).json).toEqual({ sent: 2, failed: 0 });
  expect(w.state.emails[0]).toMatchObject({ to: ["andi@x.id"], subject: "Masa coba Pro untuk kawancv.web.id/andi berakhir besok" });
  expect(w.state.emails[1].subject).toBe("Paket Institusi untuk akun Anda berakhir dalam 7 hari");
  expect(w.state.recorded).toEqual(due.map((d) => d.key));
});

test("a failed email is not recorded, so tomorrow's run retries it", async () => {
  const w = world({ resendOk: (b) => b.to[0] !== "andi@x.id" });
  expect((await handleReminders({ secret: "cron" }, env, w.f)).json).toEqual({ sent: 1, failed: 1 });
  expect(w.state.recorded).toEqual(["agency:u2:7d:2027-01-08"]);
});

test("trial ending: the email says the site goes offline, content kept", () => {
  const m = reminderEmail({ key: "trial:s3:7d:2027-01-08", kind: "7d", ends_at: "2027-01-08T00:00:00Z", subject: "citra", trial: true }, "kawancv.web.id");
  expect(m.subject).toBe("Masa coba gratis untuk kawancv.web.id/citra berakhir dalam 7 hari");
  expect(m.text).toContain("tidak bisa dibuka publik");
});

test("email text names the date and what happens after", () => {
  const m = reminderEmail({ ...due[0], trial: false }, "kawancv.web.id");
  expect(m.subject).toBe("Pro untuk kawancv.web.id/andi berakhir besok");
  expect(m.text).toContain("2 Januari 2027");
  expect(m.text).toContain("tidak dihapus");
  expect(m.text).toContain("tidak bisa dibuka publik");
});

test("pro ending asks to renew; the v23 change notice names the new end and the reminders to come", () => {
  expect(reminderEmail({ ...due[0], trial: false }, "kawancv.web.id").text).toContain("Perpanjang di https://app.kawancv.web.id/users");
  const m = reminderEmail({ key: "change:s1", kind: "change", ends_at: "2027-01-23T00:00:00Z", subject: "andi", trial: false }, "kawancv.web.id");
  expect(m.subject).toBe("Perubahan paket Pro untuk kawancv.web.id/andi");
  expect(m.text).toContain("aktif sampai 23 Januari 2027");
  expect(m.text).toContain("tidak dihapus");
  expect(m.text).toContain("Tidak ada tagihan otomatis");
});
