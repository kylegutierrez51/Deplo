import type { Metadata } from "next";
import styles from "@/components/ui/resource-list.module.css";
import layoutStyles from "@/app/secrets/secrets.module.css";
import Subheader from "@/components/layout/subheader/Subheader";
import AddButton from '@/components/layout/subheader/AddButton';
import Sidebar from "@/components/layout/sidebar/Sidebar";
import QueryFilterListbox from "@/components/ui/filters/QueryFilterListbox";
import SearchInput from "@/components/ui/filters/SearchInput";
import SecretRow from '@/components/secrets/SecretRow';
import Pagination from "@/components/ui/pagination/Pagination";
import EmptyState from "@/components/ui/EmptyState";
import SecretModalController from '@/components/secrets/SecretModalController';
import { getSecretById, getSecretsPage } from '@/lib/data/secrets';
import { getEnvironments } from '@/lib/data/environments';
import { redirect } from 'next/navigation';
import { SECRET_FILTERS } from '@/lib/filters/options';
import { hasActiveFilters, parseFilters, parseQuery } from '@/lib/filters/parse';
import { parsePage } from '@/lib/utils/pagination';

type SearchParams = Promise<{ mode?: string; id?: string; environment?: string; page?: string; q?: string | string[]; }>;

export const metadata: Metadata = { title: "Secrets" };

export default async function Secrets({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const { mode, id, q } = params;
  const filters = parseFilters(params, SECRET_FILTERS);
  const query = parseQuery(q);
  const filtered = hasActiveFilters(filters, SECRET_FILTERS) || query !== "";

  const secrets = await getSecretsPage(filters, query, parsePage(params.page));

  const record = id ? await getSecretById(id) : undefined;

  // edge case where a secret (or parent environment) gets deleted in one tab while the user is editing or viewing it in another tab
  if (id && !record && mode !== "create") redirect("/secrets");

  const modal =
    mode === "create" ? { mode: "create" as const } :
      record && mode === "edit" ? { mode: "edit" as const, record } :
        record ? { mode: "view" as const, record } :
          null;

  const environments = await getEnvironments();

  return (
    <>
      <Sidebar activeItem="secrets" />

      <main className={`page-content ${styles.page}`}>

        <Subheader
          title="Secrets"
          subtitle="Encrypted environment variables injected into pipeline stages at runtime.">
          <AddButton text={"New Secret"} url={"secrets"} />
        </Subheader>
        {secrets.total > 0 || filtered ? (
          <>
            <div className={styles.filters}>
              <div className={styles['filters-bar']}>
                <SearchInput placeholder={"Search by key, environment, notes..."} styles={styles} />
                <QueryFilterListbox id={"environment"} name={"environment"} options={SECRET_FILTERS.environment} value={filters.environment} />
                <QueryFilterListbox id={"updated"} name={"updated"} options={SECRET_FILTERS.updated} value={filters.updated} />
              </div>
            </div>

            {secrets.total > 0 ? (
              <>
                <div className={styles['list-panel']}>
                  <table className={`${styles.table} ${layoutStyles['secrets-table']}`} aria-label="Secrets">
                    <thead>
                      <tr>
                        {['Key', 'Environment', 'Last updated'].map(column => (
                          <th key={column} scope="col">{column}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {secrets.rows.map((secret) => (
                        <SecretRow key={secret.id} secret={secret} />
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className={styles.pagination}>
                  <Pagination page={secrets.page} pageCount={secrets.pageCount} total={secrets.total} pageSize={secrets.pageSize} />
                </div>
              </>
            ) : (
              <EmptyState
                icon="funnel-outline"
                heading="No matching secrets"
                description="No secrets match these filters."
                action={{ label: "Clear filters", href: "/secrets" }}
              />
            )}
          </>
        ) : environments.length > 0 ? (
          <EmptyState
            icon="key-outline"
            heading="No secrets yet"
            description="Secrets are encrypted at rest and injected into stages when a run starts."
            action={{ label: "New Secret", href: "/secrets?mode=create", icon: "add-outline" }}
          />
        ) : (
          <EmptyState
            icon="key-outline"
            heading="No secrets yet"
            description="Secrets belong to an environment. Create an environment first."
            action={{ label: "New Environment", href: "/environments?mode=create", icon: "add-outline" }}
          />
        )}
      </main>

      {modal && (
        <SecretModalController
          mode={modal.mode}
          secret={modal.record}
          environments={environments}
        />
      )}
    </>
  )
}