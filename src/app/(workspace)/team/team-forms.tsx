"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Dialog } from "@/components/dialog";
import { Field, Form, SelectField, Submit } from "@/components/form";
import { Icon } from "@/components/icons";
import { useToast } from "@/components/toast";
import type { Role } from "@/generated/prisma/enums";
import { ROLE_LABELS } from "@/lib/permissions";
import { inviteSchema, memberUpdateSchema } from "@/lib/schemas";

const roleOptions = (["MANAGER", "MEMBER"] as const).map((role) => (
  <option key={role} value={role}>
    {ROLE_LABELS[role]}
  </option>
));

export function InviteMember({ disabled }: { disabled?: boolean }) {
  return (
    <Dialog
      label={
        <>
          <Icon name="plus" />
          Invite member
        </>
      }
      title="Invite a team member"
      disabled={disabled}
    >
      {() => <InviteForm />}
    </Dialog>
  );
}

function InviteForm() {
  const router = useRouter();
  const toast = useToast();
  const [link, setLink] = useState("");
  if (link)
    return (
      <div className="space-y-4">
        <p className="text-ink-2">
          Send them this link. It works once and is shown only now. If email is set up, they were sent it too.
        </p>
        <input
          className="input num"
          readOnly
          aria-label="Invite link"
          value={link}
          onFocus={(e) => e.target.select()}
        />
        <button
          type="button"
          className="btn btn-primary"
          onClick={() =>
            navigator.clipboard.writeText(link).then(
              () => toast("Link copied"),
              () => toast("Select the link and copy it", true),
            )
          }
        >
          Copy link
        </button>
      </div>
    );
  return (
    <Form
      schema={inviteSchema}
      path="/api/team/invitations"
      onDone={(r: { inviteUrl: string }) => {
        setLink(r.inviteUrl);
        router.refresh();
      }}
    >
      <Field name="name" label="Name" />
      <Field name="email" label="Email" type="email" />
      <SelectField name="role" label="Role" defaultValue="MEMBER">
        {roleOptions}
      </SelectField>
      <Submit>Send invitation</Submit>
    </Form>
  );
}

export function EditMember({ id, name, role }: { id: string; name: string; role: Role }) {
  const router = useRouter();
  const toast = useToast();
  return (
    <Dialog label="Edit" title={`Edit ${name}`} className="btn-link">
      {(close) => (
        <Form
          schema={memberUpdateSchema}
          method="PATCH"
          path={`/api/team/${id}`}
          onDone={() => {
            close();
            toast("Member updated");
            router.refresh();
          }}
        >
          <Field name="name" label="Name" defaultValue={name} />
          {role !== "ORG_ADMIN" && (
            <SelectField name="role" label="Role" defaultValue={role}>
              {roleOptions}
            </SelectField>
          )}
          <Submit>Save changes</Submit>
        </Form>
      )}
    </Dialog>
  );
}
