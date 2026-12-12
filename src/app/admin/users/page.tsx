import Link from "next/link";
import { ConfirmButton } from "@/components/dialog";
import { Badge, PageHeader, Pager, Section, Table } from "@/components/ui";
import { date } from "@/lib/format";
import { ROLE_LABELS } from "@/lib/permissions";
import { userFilterSchema } from "@/lib/schemas";
import { listUsers } from "@/server/services/admin";
import { adminPage } from "@/server/session";

export default async function Users({ searchParams }: PageProps<"/admin/users">) {
  await adminPage();
  const filter = userFilterSchema.parse(await searchParams);
  const { items, total } = await listUsers(filter);
  return (
    <>
      <PageHeader title="Users" />
      <form className="mb-6 flex flex-wrap items-end gap-4">
        <label className="min-w-48 flex-1 font-medium">
          Search
          <input
            className="input mt-1.5 font-normal"
            type="search"
            name="q"
            placeholder="Name or email"
            defaultValue={filter.q}
          />
        </label>
        <button className="btn btn-secondary">Apply</button>
      </form>
      <Section title={`${total} ${total === 1 ? "user" : "users"}`}>
        <Table
          head={["Name", "Organization", "Role", "Joined", "Status", ""]}
          empty={
            <>
              No users match this search.{" "}
              <Link className="btn btn-secondary" href="/admin/users">
                Clear search
              </Link>
            </>
          }
        >
          {items.map((u) => {
            const membership = u.memberships[0];
            const org = membership?.organization;
            const isActive = u.status === "ACTIVE";
            return (
              <tr key={u.id}>
                <td>
                  {u.name}
                  <br />
                  <span className="text-ink-3">{u.email}</span>
                </td>
                <td>
                  {org ? (
                    <Link className="btn-link" href={`/admin/organizations/${org.id}`}>
                      {org.name}
                    </Link>
                  ) : (
                    <span className="text-ink-3">None</span>
                  )}
                </td>
                <td className="whitespace-nowrap">
                  {u.isPlatformAdmin ? "Master Admin" : membership ? ROLE_LABELS[membership.role] : "None"}
                </td>
                <td className="whitespace-nowrap">{date(u.createdAt)}</td>
                <td>
                  <Badge status={u.status} />
                </td>
                <td className="text-right">
                  {!u.isPlatformAdmin && (
                    <ConfirmButton
                      label={isActive ? "Disable" : "Enable"}
                      className={isActive ? "btn-link-danger" : "btn-link"}
                      danger={isActive}
                      method="PATCH"
                      path={`/api/admin/users/${u.id}`}
                      body={{ status: isActive ? "DISABLED" : "ACTIVE" }}
                      title={`${isActive ? "Disable" : "Enable"} ${u.name}`}
                      success={`${u.name} was ${isActive ? "disabled" : "enabled"}`}
                      message={
                        isActive
                          ? "They will be signed out now and can't sign in again until you enable them."
                          : "They will be able to sign in again."
                      }
                    />
                  )}
                </td>
              </tr>
            );
          })}
        </Table>
        <Pager page={filter.page} total={total} size={filter.pageSize} query={filter} />
      </Section>
    </>
  );
}
