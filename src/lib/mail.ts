import { createConnection } from "node:net";
import { connect as tlsConnect, type TLSSocket } from "node:tls";
import type { Socket } from "node:net";
import { prisma } from "@/lib/prisma";

export type MailMessage = {
  to: string;
  subject: string;
  text: string;
  /** Доп. поля для outbox/предпросмотра (ссылка set-password и т.п.) */
  previewUrl?: string;
  meta?: Record<string, unknown>;
};

export type MailResult = {
  mode: "smtp" | "outbox";
  auditId: string;
  previewUrl?: string;
};

type SmtpConfig = {
  host: string;
  port: number;
  user: string;
  pass: string;
  from: string;
  /** true = implicit TLS (Beget 465); false = plain + STARTTLS (Beget 587) */
  secure: boolean;
};

/**
 * SMTP из env. Beget: SMTP_HOST=smtp.beget.com, SMTP_PORT=465 (SSL) или 587 (STARTTLS),
 * SMTP_USER=полный email ящика, SMTP_PASS=пароль, SMTP_FROM=тот же или имя <email>.
 * Секреты только из окружения — не хардкодим.
 */
export function readSmtpConfig(): SmtpConfig | null {
  const host = (process.env.SMTP_HOST ?? "").trim();
  if (!host) return null;
  const portRaw = (process.env.SMTP_PORT ?? "").trim();
  const port = portRaw ? Number(portRaw) : 465;
  if (!Number.isFinite(port) || port < 1) return null;
  const user = (process.env.SMTP_USER ?? "").trim();
  const pass = process.env.SMTP_PASS ?? process.env.SMTP_PASSWORD ?? "";
  const from = (process.env.SMTP_FROM ?? user).trim();
  if (!from) return null;
  const secureEnv = (process.env.SMTP_SECURE ?? "").trim().toLowerCase();
  const secure =
    secureEnv === "1" ||
    secureEnv === "true" ||
    secureEnv === "ssl" ||
    (!secureEnv && port === 465);
  return { host, port, user, pass, from, secure };
}

function smtpRead(socket: Socket | TLSSocket, timeoutMs = 20000): Promise<string> {
  return new Promise((resolve, reject) => {
    let buf = "";
    const onData = (chunk: Buffer) => {
      buf += chunk.toString("utf8");
      // SMTP multi-line: last line is `NNN ` (space) not `NNN-`
      const parts = buf.split(/\r?\n/).filter((l) => l.length > 0);
      if (parts.length === 0) return;
      const last = parts[parts.length - 1];
      if (/^\d{3} /.test(last)) {
        cleanup();
        resolve(buf);
      }
    };
    const onErr = (e: Error) => {
      cleanup();
      reject(e);
    };
    const t = setTimeout(() => {
      cleanup();
      reject(new Error("SMTP timeout"));
    }, timeoutMs);
    const cleanup = () => {
      clearTimeout(t);
      socket.off("data", onData);
      socket.off("error", onErr);
    };
    socket.on("data", onData);
    socket.on("error", onErr);
  });
}

function expectCode(resp: string, code: string) {
  const first = resp.trim().split(/\r?\n/)[0] ?? "";
  if (!first.startsWith(code)) {
    throw new Error(`SMTP unexpected (${code}): ${first.slice(0, 180)}`);
  }
}

async function smtpCommand(
  socket: Socket | TLSSocket,
  cmd: string,
  expect: string,
): Promise<string> {
  socket.write(cmd.endsWith("\r\n") ? cmd : `${cmd}\r\n`);
  const resp = await smtpRead(socket);
  expectCode(resp, expect);
  return resp;
}

async function sendViaSmtp(cfg: SmtpConfig, msg: MailMessage): Promise<void> {
  const socket: Socket | TLSSocket = await new Promise((resolve, reject) => {
    if (cfg.secure) {
      const s = tlsConnect(
        { host: cfg.host, port: cfg.port, servername: cfg.host },
        () => resolve(s),
      );
      s.once("error", reject);
    } else {
      const s = createConnection({ host: cfg.host, port: cfg.port }, () =>
        resolve(s),
      );
      s.once("error", reject);
    }
  });

  try {
    expectCode(await smtpRead(socket), "220");
    await smtpCommand(socket, `EHLO washcore.local`, "250");

    let active: Socket | TLSSocket = socket;
    if (!cfg.secure) {
      await smtpCommand(socket, "STARTTLS", "220");
      active = await new Promise<TLSSocket>((resolve, reject) => {
        const s = tlsConnect(
          { socket: socket as Socket, servername: cfg.host },
          () => resolve(s),
        );
        s.once("error", reject);
      });
      await smtpCommand(active, `EHLO washcore.local`, "250");
    }

    if (cfg.user) {
      await smtpCommand(active, "AUTH LOGIN", "334");
      await smtpCommand(
        active,
        Buffer.from(cfg.user, "utf8").toString("base64"),
        "334",
      );
      await smtpCommand(
        active,
        Buffer.from(cfg.pass, "utf8").toString("base64"),
        "235",
      );
    }

    const fromAddr = cfg.from.includes("<")
      ? (cfg.from.match(/<([^>]+)>/)?.[1] ?? cfg.from)
      : cfg.from;
    await smtpCommand(active, `MAIL FROM:<${fromAddr}>`, "250");
    await smtpCommand(active, `RCPT TO:<${msg.to}>`, "250");
    await smtpCommand(active, "DATA", "354");

    const subjectB64 = Buffer.from(msg.subject, "utf8").toString("base64");
    const body = msg.text.replace(/\r?\n/g, "\r\n").replace(/^\./gm, "..");
    const payload =
      `From: ${cfg.from}\r\n` +
      `To: ${msg.to}\r\n` +
      `Subject: =?UTF-8?B?${subjectB64}?=\r\n` +
      `MIME-Version: 1.0\r\n` +
      `Content-Type: text/plain; charset=utf-8\r\n` +
      `Content-Transfer-Encoding: 8bit\r\n` +
      `\r\n` +
      `${body}\r\n.\r\n`;
    active.write(payload);
    expectCode(await smtpRead(active), "250");
    active.write("QUIT\r\n");
  } finally {
    try {
      socket.destroy();
    } catch {
      /* ignore */
    }
  }
}

/**
 * Invite / forgot-password: SMTP_* (Beget) если заданы, иначе AuditLog outbox + preview.
 */
export async function sendMail(
  msg: MailMessage,
  opts?: { action?: string; entityType?: string; entityId?: string },
): Promise<MailResult> {
  const smtp = readSmtpConfig();
  let mode: "smtp" | "outbox" = "outbox";
  let sendError: string | null = null;

  if (smtp) {
    try {
      await sendViaSmtp(smtp, msg);
      mode = "smtp";
    } catch (e) {
      sendError = e instanceof Error ? e.message : "smtp_failed";
      console.error("sendMail smtp", e);
      mode = "outbox";
    }
  }

  const baseAction = opts?.action ?? "email.queued";
  const action =
    mode === "smtp"
      ? baseAction.replace(/\.queued$/, ".sent").replace(/\.outbox$/, ".sent")
      : baseAction.endsWith(".sent")
        ? baseAction.replace(/\.sent$/, ".queued")
        : baseAction;

  const metaJson = JSON.stringify({
    to: msg.to,
    subject: msg.subject,
    text: msg.text,
    previewUrl: msg.previewUrl ?? null,
    mode,
    sendError,
    smtpHost: smtp?.host ?? null,
    ...(msg.meta ?? {}),
  }).slice(0, 2000);

  // Пишем в security AuditLog (targetType/targetId/metaJson), не в старый entityType/meta.
  const row = await prisma.auditLog.create({
    data: {
      action,
      targetType: opts?.entityType ?? "email",
      targetId: opts?.entityId ?? msg.to,
      metaJson,
    },
  });

  return {
    mode,
    auditId: row.id,
    previewUrl: msg.previewUrl,
  };
}

export function parseAuditMailMeta(meta: string | null): {
  to?: string;
  subject?: string;
  text?: string;
  previewUrl?: string | null;
  mode?: string;
  sendError?: string | null;
} {
  if (!meta) return {};
  try {
    return JSON.parse(meta) as {
      to?: string;
      subject?: string;
      text?: string;
      previewUrl?: string | null;
      mode?: string;
      sendError?: string | null;
    };
  } catch {
    return {};
  }
}

export function buildOwnerInviteEmail(opts: {
  ownerName: string;
  ownerEmail: string;
  washName: string;
  cabinetUrl: string;
  setPasswordUrl: string;
}): { subject: string; text: string } {
  const subject = "Личный кабинет WashCore";
  const text = [
    `${opts.ownerName}, здравствуйте!`,
    "",
    "Для вас создан личный кабинет в сервисе WashCore.",
    "",
    `Мойка: ${opts.washName}`,
    `Кабинет: ${opts.cabinetUrl}`,
    `Логин: ${opts.ownerEmail}`,
    "",
    "Пароль задаётся при первом входе по ссылке (действует ограниченное время, одноразовая):",
    opts.setPasswordUrl,
    "",
    "Если вы не ожидали это письмо — просто проигнорируйте его.",
    "",
    "— WashCore",
  ].join("\n");
  return { subject, text };
}

export function buildPasswordResetEmail(opts: {
  name: string;
  setPasswordUrl: string;
}): { subject: string; text: string } {
  const subject = "Сброс пароля WashCore";
  const text = [
    `${opts.name}, здравствуйте!`,
    "",
    "Запрос на сброс пароля в сервисе WashCore.",
    "Перейдите по ссылке и задайте новый пароль (ссылка одноразовая, действует около часа):",
    opts.setPasswordUrl,
    "",
    "Если вы не запрашивали сброс — проигнорируйте письмо. Пароль не изменится.",
    "",
    "— WashCore",
  ].join("\n");
  return { subject, text };
}

export function buildDemoRequestNotifyEmail(opts: {
  name: string;
  phone: string;
  email: string;
  createdAt: Date;
}): { subject: string; text: string } {
  const when = new Intl.DateTimeFormat("ru-RU", {
    timeZone: "Asia/Yekaterinburg",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(opts.createdAt);
  const subject = "Заявка на демо WashCore";
  const text = [
    "Новая заявка на демо с портала.",
    "",
    `Имя: ${opts.name}`,
    `Телефон: ${opts.phone}`,
    `Email: ${opts.email}`,
    `Время: ${when} (Екатеринбург)`,
    "",
    "— WashCore",
  ].join("\n");
  return { subject, text };
}
