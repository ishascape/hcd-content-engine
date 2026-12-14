import { Panel, PageHeader, SectionTitle, Tag } from "@/components/ui";
import { currentUser } from "@/lib/auth";
import { integrationModes, isSupabaseConfigured } from "@/lib/config";

const ROLES = [
  ["Admin", "Everything, including brand settings and publishing"],
  ["Marketer", "Generate, edit and schedule content; edit the product library"],
  ["Reviewer", "Approve, request changes, reject; confirm products; schedule"],
  ["Viewer", "Read only"],
];

export default async function Settings() {
  const user = await currentUser();
  const modes = integrationModes();
  return (
    <div className="mx-auto max-w-[900px] px-10 py-8">
      <PageHeader title="Settings" subtitle="Integrations are configured with server-side environment variables. Secrets are never sent to the browser." />
      <SectionTitle>Integrations</SectionTitle>
      <Panel className="mb-8 divide-y divide-line">
        {modes.map((m) => (
          <div key={m.name} className="flex items-start justify-between gap-6 px-5 py-4">
            <div><p className="text-[14px] font-medium">{m.name}</p><p className="mt-0.5 text-[13px] text-ink-2">{m.detail}</p></div>
            <Tag tone={m.live ? "ok" : "warn"}>{m.label}</Tag>
          </div>
        ))}
      </Panel>
      <SectionTitle>Signed in</SectionTitle>
      <Panel className="mb-8 px-5 py-4 text-[14px]">
        {user?.demo ? <p>Demo administrator. Supabase Auth is not configured, so everyone using this instance acts as one local admin. Set the Supabase variables to turn on accounts and roles.</p> : <p>{user?.name} · {user?.email} · <Tag>{user?.role}</Tag></p>}
      </Panel>
      <SectionTitle>Roles</SectionTitle>
      <Panel className="divide-y divide-line">
        {ROLES.map(([r, d]) => <div key={r} className="flex justify-between px-5 py-3 text-[13px]"><span className="font-medium">{r}</span><span className="text-ink-2">{d}</span></div>)}
      </Panel>
      <p className="mt-3 text-[12px] text-ink-3">{isSupabaseConfigured() ? "Assign roles in the Supabase profiles table (see docs/deployment.md)." : "Roles take effect once Supabase Auth is configured."}</p>
    </div>
  );
}
