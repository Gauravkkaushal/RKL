import { after } from "next/server";
import nodemailer from "nodemailer";

export const mailConfigured = () => Boolean(process.env.SMTP_URL);

/** Queues delivery after the response. Mail contents can include single-use credentials. */
export function sendMail(to: string, subject: string, text: string) {
  const url = process.env.SMTP_URL;
  if (!url) return;
  after(async () => {
    try {
      await nodemailer.createTransport(url).sendMail({ from: process.env.MAIL_FROM, to, subject, text });
    } catch {
      console.error("Email delivery failed. Check SMTP configuration.");
    }
  });
}

export const appUrl = (path: string) => new URL(path, process.env.APP_URL ?? "http://localhost:3000").toString();
