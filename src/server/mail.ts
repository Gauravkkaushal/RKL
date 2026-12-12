import { after } from "next/server";
import nodemailer from "nodemailer";

/** Sends after the response, so timing never reveals whether an address has an account. */
export function sendMail(to: string, subject: string, text: string) {
  const url = process.env.SMTP_URL;
  if (!url) return console.info(`[mail not configured] to=${to} subject=${subject}\n${text}`);
  after(() =>
    nodemailer
      .createTransport(url)
      .sendMail({ from: process.env.MAIL_FROM, to, subject, text })
      .catch((err) => console.error("Email failed:", err)),
  );
}

export const appUrl = (path: string) => new URL(path, process.env.APP_URL ?? "http://localhost:3000").toString();
