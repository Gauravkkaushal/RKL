"use client";
import { useRouter } from "next/navigation";
import { Dialog } from "@/components/dialog";
import { Field, Form, SelectField, Submit } from "@/components/form";
import { useToast } from "@/components/toast";
import { FEATURES } from "@/lib/permissions";
import { planSchema } from "@/lib/schemas";

type Plan = {
  id: string;
  name: string;
  description: string;
  tier: number;
  currency: string;
  monthlyPrice: number;
  yearlyPrice: number;
  features: string[];
  maxMembers: number;
};

// People type rupees; the API takes whole paise.
const toMinor = (v: FormDataEntryValue | null) => (v ? Math.round(Number(v) * 100) : NaN);

const prepare = (fd: FormData) => ({
  ...Object.fromEntries(fd),
  monthlyPrice: toMinor(fd.get("monthlyPrice")),
  yearlyPrice: toMinor(fd.get("yearlyPrice")),
  features: fd.getAll("features"),
});

/** Creates a plan, or edits the one given. */
export function PlanDialog({ plan }: { plan?: Plan }) {
  const router = useRouter();
  const toast = useToast();
  return (
    <Dialog
      label={plan ? "Edit" : "Create plan"}
      title={plan ? `Edit ${plan.name}` : "Create a plan"}
      className={plan ? "btn-link" : undefined}
    >
      {(close) => (
        <Form
          schema={planSchema}
          method={plan ? "PUT" : "POST"}
          path={plan ? `/api/admin/plans/${plan.id}` : "/api/admin/plans"}
          prepare={prepare}
          onDone={() => {
            close();
            toast(plan ? "Plan updated" : "Plan created");
            router.refresh();
          }}
        >
          <Field name="name" label="Name" defaultValue={plan?.name} />
          <Field name="description" label="Description" defaultValue={plan?.description} />
          <div className="grid grid-cols-2 gap-4">
            <Field
              name="monthlyPrice"
              label="Monthly price"
              type="number"
              min="0"
              step="0.01"
              defaultValue={plan && plan.monthlyPrice / 100}
            />
            <Field
              name="yearlyPrice"
              label="Yearly price"
              type="number"
              min="0"
              step="0.01"
              defaultValue={plan && plan.yearlyPrice / 100}
            />
            <SelectField name="currency" label="Currency" defaultValue={plan?.currency ?? "INR"}>
              <option>INR</option>
              <option>USD</option>
            </SelectField>
            <Field name="maxMembers" label="Member limit" type="number" min="1" defaultValue={plan?.maxMembers ?? 5} />
          </div>
          <Field
            name="tier"
            label="Tier"
            type="number"
            min="0"
            defaultValue={plan?.tier ?? 1}
            hint="Moving to a higher tier counts as an upgrade"
          />
          <fieldset className="space-y-2">
            <legend className="mb-2 font-medium">Features</legend>
            {Object.entries(FEATURES).map(([value, label]) => (
              <label key={value} className="flex items-center gap-2">
                <input type="checkbox" name="features" value={value} defaultChecked={plan?.features.includes(value)} />
                {label}
              </label>
            ))}
          </fieldset>
          <Submit>{plan ? "Save changes" : "Create plan"}</Submit>
        </Form>
      )}
    </Dialog>
  );
}
