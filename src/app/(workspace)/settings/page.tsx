import { PageHeader } from "@/components/ui";
import { orgPage } from "@/server/session";
import { SettingsForm } from "./settings-form";

export default async function Settings() {
  const { organization } = await orgPage("org:update");
  const { name, industry, phone, website, address } = organization;
  return (
    <>
      <PageHeader title="Settings" description="Your organization's profile" />
      <div className="card max-w-2xl p-6">
        <SettingsForm values={{ name, industry, phone, website, address }} />
      </div>
    </>
  );
}
