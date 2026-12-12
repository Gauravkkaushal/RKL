"use client";
import { useRouter } from "next/navigation";
import { Field, Form, Submit } from "@/components/form";
import { useToast } from "@/components/toast";
import { orgUpdateSchema } from "@/lib/schemas";

type Values = Record<"name" | "industry" | "phone" | "website" | "address", string | null>;

export function SettingsForm({ values }: { values: Values }) {
  const router = useRouter();
  const toast = useToast();
  const value = (key: keyof Values) => ({ name: key, defaultValue: values[key] ?? "" });
  return (
    <Form
      schema={orgUpdateSchema}
      method="PATCH"
      path="/api/organization"
      onDone={() => {
        toast("Profile saved");
        router.refresh();
      }}
    >
      <Field {...value("name")} label="Organization name" />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field {...value("industry")} label="Industry" />
        <Field {...value("phone")} label="Phone" type="tel" />
      </div>
      <Field {...value("website")} label="Website" type="url" placeholder="https://" />
      <Field {...value("address")} label="Address" />
      <Submit>Save changes</Submit>
    </Form>
  );
}
