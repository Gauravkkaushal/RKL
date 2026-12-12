import { redirect } from "next/navigation";
import { homePath } from "@/server/session";

export default async function Home() {
  redirect((await homePath()) ?? "/login");
}
